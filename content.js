(() => {
  if (window.__contextTranslatorLoaded) return;
  window.__contextTranslatorLoaded = true;

  const api = globalThis.browser ?? globalThis.chrome;
  const HOST_ID = "context-translator-shadow-host";

  const BLOCK_TAGS = new Set([
    "P", "LI", "BLOCKQUOTE", "TD", "TH", "DD", "DT",
    "FIGCAPTION", "H1", "H2", "H3", "H4", "H5", "H6"
  ]);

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

  function normalizeLang(code) {
    return (code || "").toLowerCase().split("-")[0];
  }

  function cleanLookupTerm(text) {
    return (text || "")
      .trim()
      .replace(/^[.,;:!?¿¡"'«»()[\]{}—–-]+|[.,;:!?¿¡"'«»()[\]{}—–-]+$/g, "")
      .trim();
  }

  function extractParagraphContext(range, selectedText) {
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

    const rawText = (bestBlock?.innerText || node?.innerText || selectedText)
      .replace(/\s+/g, " ")
      .trim();

    if (rawText.length <= 1400) {
      return rawText;
    }

    const idx = rawText.indexOf(selectedText);
    if (idx === -1) {
      return rawText.slice(0, 1000);
    }

    const start = Math.max(0, idx - 450);
    const end = Math.min(rawText.length, idx + selectedText.length + 450);
    return rawText.slice(start, end).trim();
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
        width: 340px;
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
    const estimatedWidth = 340;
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

  function renderLoading(card) {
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
    status.textContent = "Traduciendo según el contexto del párrafo…";

    card.append(header, status);
  }

  function renderError(card, response) {
    card.textContent = "";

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

  function renderResult(card, originalText, response) {
    card.textContent = "";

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
      ctxBadge.textContent = "Contexto";
      ctxBadge.title = "Traducción desambiguada con el párrafo completo";
      badges.appendChild(ctxBadge);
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

    const footer = document.createElement("div");
    footer.className = "footer";

    const sourceEl = document.createElement("span");
    sourceEl.textContent = `Fuente: ${response.sourceName || "DeepL API"}`;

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
    card.append(header, translationEl, footer);
  }

  async function handleTrigger() {
    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0) return;

    const selectedText = selection.toString().trim();
    if (!selectedText) return;

    const range = selection.getRangeAt(0);
    const rect = range.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) return;

    const context = extractParagraphContext(range, selectedText);
    const { host, card } = createPopupContainer(rect);
    renderLoading(card);
    positionHost(host, rect);

    try {
      const response = await api.runtime.sendMessage({
        type: "TRANSLATE_REQUEST",
        text: selectedText,
        context
      });

      if (!activeHost) return;

      if (response?.ok) {
        renderResult(card, selectedText, response);
      } else {
        renderError(card, response || { error: "Respuesta inesperada de la extensión." });
      }
      positionHost(host, rect);
    } catch (err) {
      if (!activeHost) return;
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
    if (event.key === "Escape" && activeHost) {
      removePopup();
    }
  });

  api.runtime.onMessage.addListener((message) => {
    if (message?.type === "TRIGGER_TRANSLATION") {
      handleTrigger();
    }
  });
})();