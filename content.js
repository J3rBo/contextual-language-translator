(() => {
  if (window.__contextTranslatorLoaded) return;
  window.__contextTranslatorLoaded = true;

  const api = globalThis.browser ?? globalThis.chrome;
  const HOST_ID = "context-translator-shadow-host";
  const MAX_CONTEXT_CHARS = 2000;
  const MAX_SENTENCE_CHARS = 600;

  const BLOCK_TAGS = new Set([
    "P", "LI", "BLOCKQUOTE", "TD", "TH", "DD", "DT",
    "FIGCAPTION", "H1", "H2", "H3", "H4", "H5", "H6"
  ]);
  const BLOCK_SELECTOR = Array.from(BLOCK_TAGS).join(",").toLowerCase();

  const WR_PAIRS = {
    "en-es": "enes", "es-en": "esen",
    "en-fr": "enfr", "fr-en": "fren",
    "en-it": "enit", "it-en": "iten",
    "en-de": "ende", "de-en": "deen",
    "en-pt": "enpt", "pt-en": "pten",
    "en-nl": "ennl", "nl-en": "nlen",
    "en-sv": "ensv", "sv-en": "sven",
    "en-ru": "enru", "ru-en": "ruen",
    "en-pl": "enpl", "pl-en": "plen",
    "en-ro": "enro", "ro-en": "roen",
    "en-cs": "encz", "cs-en": "czen",
    "en-el": "engr", "el-en": "gren",
    "en-tr": "entr", "tr-en": "tren",
    "en-zh": "enzh", "zh-en": "zhen",
    "en-ja": "enja", "ja-en": "jaen",
    "en-ko": "enko", "ko-en": "koen",
    "en-ar": "enar", "ar-en": "aren",
    "es-fr": "esfr", "fr-es": "fres",
    "es-pt": "espt", "pt-es": "ptes",
    "es-it": "esit", "it-es": "ites",
    "es-de": "esde", "de-es": "dees",
    "fr-it": "frit", "it-fr": "itfr",
    "fr-de": "frde", "de-fr": "defr"
  };

  const LINGUEE_SLUGS = {
    en: "english", es: "spanish", fr: "french", de: "german",
    it: "italian", pt: "portuguese", nl: "dutch", pl: "polish",
    ru: "russian", ja: "japanese", zh: "chinese", sv: "swedish",
    da: "danish", fi: "finnish", el: "greek", cs: "czech",
    ro: "romanian", hu: "hungarian"
  };

  let activeHost = null;
  let activeRequestId = 0;
  let activeSentenceTrigger = null;

  function normalizeLang(code) {
    return (code || "").toLowerCase().split("-")[0];
  }

  function normalizeSpaces(text) {
    return (text || "").replace(/\s+/g, " ").trim();
  }

  function cleanLookupTerm(text) {
    return (text || "")
      .trim()
      .replace(/^[.,;:!?¿¡"'«»()[\]{}—–-]+|[.,;:!?¿¡"'«»()[\]{}—–-]+$/g, "")
      .trim();
  }

  function findBestBlock(range, selectedText) {
    let node = range.commonAncestorContainer;
    if (node.nodeType === Node.TEXT_NODE) {
      node = node.parentElement;
    }

    let bestBlock = null;
    let current = node;

    while (current && current !== document.body && current !== document.documentElement) {
      if (BLOCK_TAGS.has(current.tagName)) {
        bestBlock = current;
        break;
      }
      if (!bestBlock && current.innerText && current.innerText.trim().length > selectedText.length) {
        bestBlock = current;
      }
      current = current.parentElement;
    }

    return bestBlock || node || null;
  }

  function findAdjacentBlockText(bestBlock, direction) {
    if (!bestBlock || bestBlock === document.body) return "";
    const scope = bestBlock.closest("article, main") || document.body;
    if (!scope || !scope.contains(bestBlock)) return "";

    const walker = document.createTreeWalker(scope, NodeFilter.SHOW_ELEMENT, {
      acceptNode(node) {
        if (node === bestBlock) return NodeFilter.FILTER_SKIP;
        if (node.id === HOST_ID) return NodeFilter.FILTER_REJECT;

        const tag = node.tagName;
        if (
          tag === "SCRIPT" ||
          tag === "STYLE" ||
          tag === "NOSCRIPT" ||
          tag === "SVG" ||
          tag === "NAV" ||
          tag === "FOOTER"
        ) {
          return NodeFilter.FILTER_REJECT;
        }
        if (node.getAttribute("aria-hidden") === "true") {
          return NodeFilter.FILTER_REJECT;
        }
        if (!BLOCK_TAGS.has(tag)) return NodeFilter.FILTER_SKIP;
        if (node.contains(bestBlock) || bestBlock.contains(node)) {
          return NodeFilter.FILTER_SKIP;
        }
        if (node.querySelector(BLOCK_SELECTOR)) {
          return NodeFilter.FILTER_SKIP;
        }
        return NodeFilter.FILTER_ACCEPT;
      }
    });

    walker.currentNode = bestBlock;
    const maxSteps = 20;
    for (let i = 0; i < maxSteps; i++) {
      const candidate = direction === "prev" ? walker.previousNode() : walker.nextNode();
      if (!candidate) break;
      const text = normalizeSpaces(candidate.innerText);
      if (text.length >= 2) {
        return text;
      }
    }
    return "";
  }

  function getSelectionOffsetInBlock(block, range) {
    if (!block) return -1;
    try {
      const preRange = document.createRange();
      preRange.selectNodeContents(block);
      preRange.setEnd(range.startContainer, range.startOffset);
      return normalizeSpaces(preRange.toString()).length;
    } catch {
      return -1;
    }
  }

  function findClosestMatchIndex(haystack, needle, approxOffset) {
    if (!haystack || !needle) return -1;

    let bestIndex = -1;
    let bestDist = Infinity;
    let searchFrom = 0;

    while (true) {
      const idx = haystack.indexOf(needle, searchFrom);
      if (idx === -1) break;
      const dist = approxOffset >= 0 ? Math.abs(idx - approxOffset) : idx;
      if (dist < bestDist) {
        bestDist = dist;
        bestIndex = idx;
      }
      searchFrom = idx + 1;
    }

    if (bestIndex !== -1) return bestIndex;
    return haystack.toLowerCase().indexOf(needle.toLowerCase());
  }

  function cropAroundSelection(text, selectedText, approxOffset, maxChars) {
    if (text.length <= maxChars) return text;

    const idx = findClosestMatchIndex(text, selectedText, approxOffset);
    if (idx === -1) {
      return text.slice(0, maxChars).replace(/\s+\S*$/, "").trim();
    }

    const sideBudget = Math.max(80, Math.floor((maxChars - selectedText.length) / 2));
    const start = Math.max(0, idx - sideBudget);
    const end = Math.min(text.length, idx + selectedText.length + sideBudget);

    let slice = text.slice(start, end);
    if (start > 0) slice = slice.replace(/^\S*\s+/, "");
    if (end < text.length) slice = slice.replace(/\s+\S*$/, "");
    return slice.trim();
  }

  function sliceTailAtWord(text, maxChars) {
    if (!text || maxChars <= 0) return "";
    if (text.length <= maxChars) return text;
    return text.slice(-maxChars).replace(/^\S*\s+/, "").trim();
  }

  function sliceHeadAtWord(text, maxChars) {
    if (!text || maxChars <= 0) return "";
    if (text.length <= maxChars) return text;
    return text.slice(0, maxChars).replace(/\s+\S*$/, "").trim();
  }

  function extractContainingSentence(paragraphText, selectedText, approxOffset) {
    const normPara = normalizeSpaces(paragraphText);
    const normSel = normalizeSpaces(selectedText);
    if (!normPara || !normSel || normPara.length <= normSel.length) return "";

    const matchStart = findClosestMatchIndex(normPara, normSel, approxOffset);
    if (matchStart === -1) return "";
    const matchEnd = matchStart + normSel.length;

    const segments = [];
    if (typeof Intl !== "undefined" && typeof Intl.Segmenter === "function") {
      const docLang = (document.documentElement.lang || "en").trim() || "en";
      try {
        const segmenter = new Intl.Segmenter(docLang, { granularity: "sentence" });
        for (const seg of segmenter.segment(normPara)) {
          segments.push({
            text: seg.segment,
            start: seg.index,
            end: seg.index + seg.segment.length
          });
        }
      } catch {
        // Respaldo con expresión regular
      }
    }

    if (segments.length === 0) {
      const regex = /[^.!?¿¡…\n]+(?:[.!?…]+["'»”)]*|\s*$)/g;
      let match;
      while ((match = regex.exec(normPara)) !== null) {
        segments.push({
          text: match[0],
          start: match.index,
          end: match.index + match[0].length
        });
      }
    }

    const overlapping = segments.filter((s) => s.end > matchStart && s.start < matchEnd);
    const rawSentence = overlapping.length > 0
      ? overlapping.map((s) => s.text).join("")
      : normPara;

    const sentence = normalizeSpaces(rawSentence);
    const isLonger = sentence.length > normSel.length + 2;
    const isDifferent = cleanLookupTerm(sentence).toLowerCase() !== cleanLookupTerm(normSel).toLowerCase();

    if (!isLonger || !isDifferent || sentence.length > MAX_SENTENCE_CHARS) {
      return "";
    }
    return sentence;
  }

  function extractContextData(range, selectedText) {
    const bestBlock = findBestBlock(range, selectedText);
    const normSel = normalizeSpaces(selectedText);
    const currentRaw = normalizeSpaces(bestBlock?.innerText || normSel);
    const approxOffset = getSelectionOffsetInBlock(bestBlock, range);

    const prevRaw = findAdjacentBlockText(bestBlock, "prev");
    const nextRaw = findAdjacentBlockText(bestBlock, "next");

    const hasNeighbors = Boolean(prevRaw || nextRaw);
    const currentBudget = hasNeighbors ? 1200 : MAX_CONTEXT_CHARS;
    const currentChunk = cropAroundSelection(currentRaw, normSel, approxOffset, currentBudget);

    let prevChunk = "";
    let nextChunk = "";

    if (hasNeighbors) {
      const separatorOverhead = (prevRaw ? 2 : 0) + (nextRaw ? 2 : 0);
      const remaining = Math.max(0, MAX_CONTEXT_CHARS - currentChunk.length - separatorOverhead);

      if (prevRaw && nextRaw) {
        const half = Math.floor(remaining / 2);
        let prevBudget = Math.min(prevRaw.length, half);
        let nextBudget = Math.min(nextRaw.length, remaining - prevBudget);
        if (nextBudget < remaining - prevBudget) {
          prevBudget = Math.min(prevRaw.length, remaining - nextBudget);
        }
        prevChunk = sliceTailAtWord(prevRaw, prevBudget);
        nextChunk = sliceHeadAtWord(nextRaw, nextBudget);
      } else if (prevRaw) {
        prevChunk = sliceTailAtWord(prevRaw, remaining);
      } else if (nextRaw) {
        nextChunk = sliceHeadAtWord(nextRaw, remaining);
      }
    }

    const parts = [prevChunk, currentChunk, nextChunk].filter(Boolean);
    const context = parts.join("\n\n");
    const sentence = extractContainingSentence(currentRaw, normSel, approxOffset);

    return {
      context,
      paragraphCount: parts.length,
      sentence
    };
  }

  function buildReferenceLinks(originalText, translatedText, sourceLang, targetLang) {
    const links = [];
    const src = normalizeLang(sourceLang);
    const tgt = normalizeLang(targetLang);

    const cleanOriginal = cleanLookupTerm(originalText);
    const cleanTranslated = cleanLookupTerm(translatedText);
    const pairKey = `${src}-${tgt}`;

    // 1. WordReference (cubre combinaciones con inglés, español y francés)
    if (WR_PAIRS[pairKey] && cleanOriginal) {
      links.push({
        label: "WordReference",
        url: `https://www.wordreference.com/${WR_PAIRS[pairKey]}/${encodeURIComponent(cleanOriginal)}`
      });
    } else if (LINGUEE_SLUGS[src] && LINGUEE_SLUGS[tgt] && src !== tgt && cleanOriginal) {
      // 2. Linguee (cubre pares directos entre lenguas europeas y asiáticas con ejemplos reales)
      links.push({
        label: "Linguee",
        url: `https://www.linguee.com/${LINGUEE_SLUGS[src]}-${LINGUEE_SLUGS[tgt]}/search?source=auto&query=${encodeURIComponent(cleanOriginal)}`
      });
    } else if (tgt && cleanTranslated) {
      // 3. Wiktionary como respaldo universal para cualquier otro par (p. ej. coreano o árabe)
      links.push({
        label: "Wiktionary",
        url: `https://${tgt}.wiktionary.org/wiki/${encodeURIComponent(cleanTranslated)}`
      });
    }

    // 4. DLE (RAE) siempre que el español sea origen o destino
    const spanishTerm = src === "es" ? cleanOriginal : (tgt === "es" ? cleanTranslated : "");
    if (spanishTerm) {
      const wordCount = spanishTerm.split(/\s+/).length;
      const dleQuery = wordCount <= 3 ? spanishTerm : spanishTerm.split(/\s+/)[0];
      links.push({
        label: "DLE (RAE)",
        url: `https://dle.rae.es/${encodeURIComponent(dleQuery)}`
      });
    }

    return links;
  }

  function removePopup() {
    activeRequestId += 1;
    activeSentenceTrigger = null;
    if (activeHost) {
      activeHost.remove();
      activeHost = null;
    }
    const orphan = document.getElementById(HOST_ID);
    if (orphan) orphan.remove();
  }

  function getPopupStyles() {
    return `
      :host {
        all: initial;
        font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
      }
      .card {
        width: 356px;
        max-width: calc(100vw - 24px);
        background: #ffffff;
        color: #18181b;
        border: 1px solid #d4d4d8;
        border-radius: 10px;
        box-shadow: 0 12px 32px rgba(0, 0, 0, 0.18);
        padding: 12px 14px;
        box-sizing: border-box;
        font-size: 14px;
        line-height: 1.45;
      }
      .header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        margin-bottom: 8px;
      }
      .badges {
        display: flex;
        align-items: center;
        gap: 6px;
        flex-wrap: wrap;
      }
      .badge {
        font-size: 11px;
        font-weight: 600;
        padding: 2px 7px;
        border-radius: 999px;
        background: #f4f4f5;
        color: #3f3f46;
        letter-spacing: 0.02em;
      }
      .badge-context {
        background: #e0f2fe;
        color: #0369a1;
      }
      .badge-cache {
        background: #ecfdf5;
        color: #047857;
      }
      .badge-formality {
        background: #fef3c7;
        color: #92400e;
      }
      .actions {
        display: flex;
        align-items: center;
        gap: 4px;
      }
      .icon-btn {
        border: none;
        background: transparent;
        color: #71717a;
        cursor: pointer;
        padding: 3px 6px;
        border-radius: 6px;
        font-size: 13px;
        line-height: 1;
      }
      .icon-btn:hover {
        background: #f4f4f5;
        color: #18181b;
      }
      .translation {
        font-size: 15px;
        font-weight: 500;
        color: #09090b;
        margin: 4px 0 10px 0;
        word-break: break-word;
        user-select: text;
      }
      .sentence-btn {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        margin: 0 0 10px 0;
        padding: 5px 9px;
        border-radius: 6px;
        border: 1px solid #d4d4d8;
        background: #fafafa;
        color: #27272a;
        font-size: 12px;
        font-weight: 600;
        cursor: pointer;
      }
      .sentence-btn:hover {
        background: #f4f4f5;
        border-color: #a1a1aa;
      }
      .sentence-btn:disabled {
        opacity: 0.65;
        cursor: default;
      }
      .kbd {
        display: inline-block;
        padding: 0 5px;
        border-radius: 4px;
        border: 1px solid #d4d4d8;
        background: #ffffff;
        color: #52525b;
        font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
        font-size: 11px;
        line-height: 1.4;
      }
      .sentence-box {
        margin: 0 0 10px 0;
        padding: 8px 10px;
        border-radius: 8px;
        background: #f4f4f5;
        border: 1px solid #e4e4e7;
      }
      .sentence-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 6px;
        margin-bottom: 4px;
        font-size: 11px;
        font-weight: 600;
        color: #52525b;
      }
      .sentence-text {
        font-size: 13px;
        color: #18181b;
        line-height: 1.45;
        word-break: break-word;
        user-select: text;
      }
      .status {
        color: #52525b;
        font-size: 13px;
        margin: 6px 0;
      }
      .error {
        color: #b91c1c;
        font-size: 13px;
        margin: 6px 0 10px 0;
      }
      .primary-btn {
        background: #18181b;
        color: #ffffff;
        border: none;
        border-radius: 6px;
        padding: 6px 10px;
        font-size: 12px;
        font-weight: 600;
        cursor: pointer;
      }
      .primary-btn:hover {
        opacity: 0.9;
      }
      .footer {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        padding-top: 8px;
        border-top: 1px solid #e4e4e7;
        font-size: 11px;
        color: #71717a;
        flex-wrap: wrap;
      }
      .links {
        display: flex;
        gap: 8px;
      }
      .ref-link {
        color: #0369a1;
        text-decoration: none;
        font-weight: 600;
      }
      .ref-link:hover {
        text-decoration: underline;
      }
      @media (prefers-color-scheme: dark) {
        .card {
          background: #18181b;
          color: #f4f4f5;
          border-color: #3f3f46;
          box-shadow: 0 12px 32px rgba(0, 0, 0, 0.5);
        }
        .badge {
          background: #27272a;
          color: #d4d4d8;
        }
        .badge-context {
          background: #0c4a6e;
          color: #bae6fd;
        }
        .badge-cache {
          background: #064e3b;
          color: #a7f3d0;
        }
        .badge-formality {
          background: #451a03;
          color: #fde68a;
        }
        .icon-btn {
          color: #a1a1aa;
        }
        .icon-btn:hover {
          background: #27272a;
          color: #ffffff;
        }
        .translation {
          color: #fafafa;
        }
        .sentence-btn {
          background: #27272a;
          border-color: #3f3f46;
          color: #f4f4f5;
        }
        .sentence-btn:hover {
          background: #3f3f46;
          border-color: #52525b;
        }
        .kbd {
          background: #18181b;
          border-color: #52525b;
          color: #d4d4d8;
        }
        .sentence-box {
          background: #27272a;
          border-color: #3f3f46;
        }
        .sentence-header {
          color: #a1a1aa;
        }
        .sentence-text {
          color: #f4f4f5;
        }
        .status {
          color: #a1a1aa;
        }
        .error {
          color: #fca5a5;
        }
        .primary-btn {
          background: #f4f4f5;
          color: #18181b;
        }
        .footer {
          border-top-color: #27272a;
          color: #a1a1aa;
        }
        .ref-link {
          color: #38bdf8;
        }
      }
    `;
  }

  function createPopupContainer(rect) {
    removePopup();

    const host = document.createElement("div");
    host.id = HOST_ID;
    host.style.position = "fixed";
    host.style.zIndex = "2147483647";
    host.style.top = "0px";
    host.style.left = "0px";

    const shadow = host.attachShadow({ mode: "open" });

    const style = document.createElement("style");
    style.textContent = getPopupStyles();

    const card = document.createElement("div");
    card.className = "card";
    card.setAttribute("role", "dialog");
    card.setAttribute("aria-label", "Traducción contextual");

    shadow.appendChild(style);
    shadow.appendChild(card);
    document.documentElement.appendChild(host);
    activeHost = host;

    positionHost(host, rect);
    return { host, card };
  }

  function positionHost(host, rect) {
    const margin = 12;
    const estimatedWidth = 356;
    const cardRect = host.getBoundingClientRect();
    const popupWidth = cardRect.width || estimatedWidth;
    const popupHeight = cardRect.height || 130;

    let left = rect.left;
    if (left + popupWidth > window.innerWidth - margin) {
      left = window.innerWidth - popupWidth - margin;
    }
    left = Math.max(margin, left);

    let top = rect.bottom + 8;
    if (top + popupHeight > window.innerHeight - margin) {
      top = rect.top - popupHeight - 8;
    }
    top = Math.max(margin, top);

    host.style.left = `${Math.round(left)}px`;
    host.style.top = `${Math.round(top)}px`;
  }

  function renderLoading(card, paragraphCount) {
    card.textContent = "";

    const header = document.createElement("div");
    header.className = "header";

    const badge = document.createElement("span");
    badge.className = "badge";
    badge.textContent = "DeepL";

    const closeBtn = document.createElement("button");
    closeBtn.className = "icon-btn";
    closeBtn.type = "button";
    closeBtn.title = "Cerrar (Esc)";
    closeBtn.textContent = "✕";
    closeBtn.addEventListener("click", removePopup);

    header.append(badge, closeBtn);

    const status = document.createElement("div");
    status.className = "status";
    status.textContent = paragraphCount > 1
      ? `Traduciendo con contexto ampliado (${paragraphCount} párrafos)…`
      : "Traduciendo según el contexto del párrafo…";

    card.append(header, status);
  }

  function renderError(card, response) {
    card.textContent = "";
    activeSentenceTrigger = null;

    const header = document.createElement("div");
    header.className = "header";

    const badge = document.createElement("span");
    badge.className = "badge";
    badge.textContent = "Aviso";

    const closeBtn = document.createElement("button");
    closeBtn.className = "icon-btn";
    closeBtn.type = "button";
    closeBtn.textContent = "✕";
    closeBtn.addEventListener("click", removePopup);

    header.append(badge, closeBtn);

    const errBox = document.createElement("div");
    errBox.className = "error";
    errBox.textContent = response.error || "No se pudo completar la traducción.";

    card.append(header, errBox);

    if (response.code === "NO_API_KEY" || response.code === "HTTP_403") {
      const btn = document.createElement("button");
      btn.className = "primary-btn";
      btn.type = "button";
      btn.textContent = "Abrir configuración";
      btn.addEventListener("click", () => {
        api.runtime.sendMessage({ type: "OPEN_OPTIONS" });
        removePopup();
      });
      card.appendChild(btn);
    }
  }

  function renderResult(card, host, rect, requestId, originalText, contextData, response) {
    card.textContent = "";
    activeSentenceTrigger = null;

    const header = document.createElement("div");
    header.className = "header";

    const badges = document.createElement("div");
    badges.className = "badges";

    const langBadge = document.createElement("span");
    langBadge.className = "badge";
    langBadge.textContent = `${response.detectedSourceLang} → ${response.targetLang}`;
    badges.appendChild(langBadge);

    if (response.usedContext) {
      const ctxBadge = document.createElement("span");
      ctxBadge.className = "badge badge-context";
      ctxBadge.textContent = contextData.paragraphCount > 1
        ? `Contexto · ${contextData.paragraphCount} párr.`
        : "Contexto";
      ctxBadge.title = contextData.paragraphCount > 1
        ? `Traducción desambiguada con ${contextData.paragraphCount} párrafos adyacentes`
        : "Traducción desambiguada con el párrafo completo";
      badges.appendChild(ctxBadge);
    }

    if (response.formality === "prefer_more" || response.formality === "prefer_less") {
      const formBadge = document.createElement("span");
      formBadge.className = "badge badge-formality";
      formBadge.textContent = response.formality === "prefer_more" ? "Formal" : "Informal";
      badges.appendChild(formBadge);
    }

    if (response.cached) {
      const cacheBadge = document.createElement("span");
      cacheBadge.className = "badge badge-cache";
      cacheBadge.textContent = "Caché";
      badges.appendChild(cacheBadge);
    }

    const actions = document.createElement("div");
    actions.className = "actions";

    const copyBtn = document.createElement("button");
    copyBtn.className = "icon-btn";
    copyBtn.type = "button";
    copyBtn.title = "Copiar traducción";
    copyBtn.textContent = "Copiar";
    copyBtn.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(response.translatedText);
        copyBtn.textContent = "Copiado";
        setTimeout(() => { copyBtn.textContent = "Copiar"; }, 1200);
      } catch {
        copyBtn.textContent = "Error";
      }
    });

    const closeBtn = document.createElement("button");
    closeBtn.className = "icon-btn";
    closeBtn.type = "button";
    closeBtn.title = "Cerrar (Esc)";
    closeBtn.textContent = "✕";
    closeBtn.addEventListener("click", removePopup);

    actions.append(copyBtn, closeBtn);
    header.append(badges, actions);

    const translationEl = document.createElement("div");
    translationEl.className = "translation";
    translationEl.textContent = response.translatedText;

    const sentenceSlot = document.createElement("div");

    if (contextData.sentence) {
      const sentenceBtn = document.createElement("button");
      sentenceBtn.className = "sentence-btn";
      sentenceBtn.type = "button";
      sentenceBtn.title = "Traducir la frase completa que contiene tu selección (tecla F)";

      const btnLabel = document.createElement("span");
      btnLabel.textContent = "Traducir frase completa";

      const kbd = document.createElement("span");
      kbd.className = "kbd";
      kbd.textContent = "F";

      sentenceBtn.append(btnLabel, kbd);

      let isTranslatingSentence = false;

      const translateFullSentence = async () => {
        if (isTranslatingSentence || requestId !== activeRequestId) return;
        isTranslatingSentence = true;
        activeSentenceTrigger = null;

        sentenceBtn.disabled = true;
        btnLabel.textContent = "Traduciendo frase…";

        try {
          const sentRes = await api.runtime.sendMessage({
            type: "TRANSLATE_REQUEST",
            text: contextData.sentence,
            context: contextData.context
          });

          if (!activeHost || requestId !== activeRequestId) return;

          sentenceSlot.textContent = "";

          if (sentRes?.ok) {
            const box = document.createElement("div");
            box.className = "sentence-box";

            const sHeader = document.createElement("div");
            sHeader.className = "sentence-header";

            const sTitle = document.createElement("span");
            sTitle.textContent = sentRes.cached ? "Frase completa · Caché" : "Frase completa";

            const sCopyBtn = document.createElement("button");
            sCopyBtn.className = "icon-btn";
            sCopyBtn.type = "button";
            sCopyBtn.title = "Copiar frase traducida";
            sCopyBtn.textContent = "Copiar";
            sCopyBtn.addEventListener("click", async () => {
              try {
                await navigator.clipboard.writeText(sentRes.translatedText);
                sCopyBtn.textContent = "Copiado";
                setTimeout(() => { sCopyBtn.textContent = "Copiar"; }, 1200);
              } catch {
                sCopyBtn.textContent = "Error";
              }
            });

            sHeader.append(sTitle, sCopyBtn);

            const sText = document.createElement("div");
            sText.className = "sentence-text";
            sText.textContent = sentRes.translatedText;

            box.append(sHeader, sText);
            sentenceSlot.appendChild(box);
          } else {
            const sErr = document.createElement("div");
            sErr.className = "error";
            sErr.textContent = sentRes?.error || "No se pudo traducir la frase completa.";
            sentenceSlot.appendChild(sErr);
          }

          positionHost(host, rect);
        } catch (err) {
          if (!activeHost || requestId !== activeRequestId) return;
          sentenceSlot.textContent = "";
          const sErr = document.createElement("div");
          sErr.className = "error";
          sErr.textContent = `Error al traducir la frase: ${err.message}`;
          sentenceSlot.appendChild(sErr);
          positionHost(host, rect);
        }
      };

      sentenceBtn.addEventListener("click", translateFullSentence);
      activeSentenceTrigger = translateFullSentence;
      sentenceSlot.appendChild(sentenceBtn);
    }

    const footer = document.createElement("div");
    footer.className = "footer";

    const sourceEl = document.createElement("span");
    sourceEl.textContent = `Fuente: ${response.sourceName || "DeepL API"}`;
    if (response.modelTypeUsed) {
      sourceEl.title = `Modelo aplicado por DeepL: ${response.modelTypeUsed}`;
    }

    const linksWrap = document.createElement("div");
    linksWrap.className = "links";

    const refLinks = buildReferenceLinks(
      originalText,
      response.translatedText,
      response.detectedSourceLang,
      response.targetLang
    );

    refLinks.forEach(({ label, url }) => {
      const a = document.createElement("a");
      a.className = "ref-link";
      a.href = url;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      a.textContent = `${label} ↗`;
      linksWrap.appendChild(a);
    });

    footer.append(sourceEl, linksWrap);
    card.append(header, translationEl, sentenceSlot, footer);
  }

  async function handleTrigger() {
    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0) return;

    const selectedText = selection.toString().trim();
    if (!selectedText) return;

    const range = selection.getRangeAt(0);
    const rect = range.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) return;

    const contextData = extractContextData(range, selectedText);
    const { host, card } = createPopupContainer(rect);
    const requestId = activeRequestId;

    renderLoading(card, contextData.paragraphCount);
    positionHost(host, rect);

    try {
      const response = await api.runtime.sendMessage({
        type: "TRANSLATE_REQUEST",
        text: selectedText,
        context: contextData.context
      });

      if (!activeHost || requestId !== activeRequestId) return;

      if (response?.ok) {
        renderResult(card, host, rect, requestId, selectedText, contextData, response);
      } else {
        renderError(card, response || { error: "Respuesta inesperada de la extensión." });
      }
      positionHost(host, rect);
    } catch (err) {
      if (!activeHost || requestId !== activeRequestId) return;
      renderError(card, { error: `Error interno: ${err.message}` });
      positionHost(host, rect);
    }
  }

  document.addEventListener("mousedown", (event) => {
    if (!activeHost) return;
    const path = event.composedPath();
    if (!path.includes(activeHost)) {
      removePopup();
    }
  });

  document.addEventListener("keydown", (event) => {
    if (!activeHost) return;

    if (event.key === "Escape") {
      removePopup();
      return;
    }

    if (
      activeSentenceTrigger &&
      (event.key === "f" || event.key === "F") &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.altKey
    ) {
      const target = event.target;
      const isEditable =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable);
      if (isEditable) return;

      event.preventDefault();
      activeSentenceTrigger();
    }
  });

  api.runtime.onMessage.addListener((message) => {
    if (message?.type === "TRIGGER_TRANSLATION") {
      handleTrigger();
    }
  });
})();