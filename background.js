const api = globalThis.browser ?? globalThis.chrome;

const CACHE_KEY = "translationCache";
const MAX_CACHE_ENTRIES = 100;

function getDeepLBaseUrl(apiKey) {
  return apiKey.trim().endsWith(":fx")
    ? "https://api-free.deepl.com"
    : "https://api.deepl.com";
}

function buildCacheKey(targetLang, text, context) {
  const normalizedContext = (context || "").trim().slice(0, 300);
  return `${targetLang}::${text.trim()}::${normalizedContext}`;
}

async function getFromCache(cacheKey) {
  const data = await api.storage.local.get(CACHE_KEY);
  const cache = data[CACHE_KEY] || {};
  return cache[cacheKey] || null;
}

async function saveToCache(cacheKey, entry) {
  const data = await api.storage.local.get(CACHE_KEY);
  const cache = data[CACHE_KEY] || {};

  cache[cacheKey] = {
    ...entry,
    timestamp: Date.now()
  };

  const keys = Object.keys(cache);
  if (keys.length > MAX_CACHE_ENTRIES) {
    keys
      .sort((a, b) => cache[a].timestamp - cache[b].timestamp)
      .slice(0, keys.length - MAX_CACHE_ENTRIES)
      .forEach((oldestKey) => delete cache[oldestKey]);
  }

  await api.storage.local.set({ [CACHE_KEY]: cache });
}

async function translateWithDeepL(text, context) {
  const { deeplApiKey = "", targetLang = "ES" } = await api.storage.local.get([
    "deeplApiKey",
    "targetLang"
  ]);

  const cleanKey = deeplApiKey.trim();
  if (!cleanKey) {
    return {
      ok: false,
      code: "NO_API_KEY",
      error: "No has configurado tu clave de DeepL API Free."
    };
  }

  const cleanText = text.trim();
  const cleanContext = (context || "").trim();
  const cacheKey = buildCacheKey(targetLang, cleanText, cleanContext);

  const cachedResult = await getFromCache(cacheKey);
  if (cachedResult) {
    return {
      ok: true,
      ...cachedResult,
      cached: true
    };
  }

  const baseUrl = getDeepLBaseUrl(cleanKey);
  const payload = {
    text: [cleanText],
    target_lang: targetLang,
    show_billed_characters: true
  };

  if (cleanContext && cleanContext !== cleanText) {
    payload.context = cleanContext.slice(0, 2000);
  }

  let response;
  try {
    response = await fetch(`${baseUrl}/v2/translate`, {
      method: "POST",
      headers: {
        "Authorization": `DeepL-Auth-Key ${cleanKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify(payload)
    });
  } catch (networkErr) {
    return {
      ok: false,
      code: "NETWORK_ERROR",
      error: `Error de red al conectar con DeepL: ${networkErr.message}`
    };
  }

  if (!response.ok) {
    const errorMessages = {
      403: "Clave API rechazada (403). Verifica que sea correcta y que las claves gratuitas terminen en :fx.",
      429: "Demasiadas peticiones a DeepL (429). Espera unos segundos e inténtalo de nuevo.",
      456: "Has agotado tu cuota mensual de DeepL API (456)."
    };
    return {
      ok: false,
      code: `HTTP_${response.status}`,
      error: errorMessages[response.status] || `Error de DeepL API (HTTP ${response.status}).`
    };
  }

  const data = await response.json();
  const translation = data.translations?.[0];

  if (!translation) {
    return {
      ok: false,
      code: "EMPTY_RESPONSE",
      error: "DeepL devolvió una respuesta sin traducción."
    };
  }

  const result = {
    translatedText: translation.text,
    detectedSourceLang: translation.detected_source_language || "AUTO",
    targetLang,
    usedContext: Boolean(payload.context),
    billedCharacters: translation.billed_characters ?? cleanText.length,
    sourceName: cleanKey.endsWith(":fx") ? "DeepL API Free" : "DeepL API Pro"
  };

  await saveToCache(cacheKey, result);

  return {
    ok: true,
    ...result,
    cached: false
  };
}

async function checkDeepLUsage(apiKey) {
  const cleanKey = (apiKey || "").trim();
  if (!cleanKey) {
    return { ok: false, error: "Introduce una clave API antes de comprobarla." };
  }

  const baseUrl = getDeepLBaseUrl(cleanKey);
  try {
    const response = await fetch(`${baseUrl}/v2/usage`, {
      method: "GET",
      headers: {
        "Authorization": `DeepL-Auth-Key ${cleanKey}`
      }
    });

    if (!response.ok) {
      return {
        ok: false,
        error: response.status === 403
          ? "Clave inválida (HTTP 403). Comprueba que la copiaste completa."
          : `Error HTTP ${response.status} al validar la clave.`
      };
    }

    const usage = await response.json();
    return {
      ok: true,
      characterCount: usage.character_count,
      characterLimit: usage.character_limit,
      plan: cleanKey.endsWith(":fx") ? "Free" : "Pro"
    };
  } catch (err) {
    return { ok: false, error: `No se pudo conectar con DeepL: ${err.message}` };
  }
}

api.action.onClicked.addListener(() => {
  api.runtime.openOptionsPage();
});

api.commands.onCommand.addListener(async (command) => {
  if (command !== "translate-selection") return;

  const [tab] = await api.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id || !tab.url) return;

  const isRestricted = /^(about:|moz-extension:|chrome:|edge:|view-source:)/i.test(tab.url);
  if (isRestricted) return;

  try {
    await api.scripting.executeScript({
      target: { tabId: tab.id },
      files: ["content.js"]
    });
    await api.tabs.sendMessage(tab.id, { type: "TRIGGER_TRANSLATION" });
  } catch (err) {
    console.error("[Context Translator] No se pudo inyectar el script:", err);
  }
});

api.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type === "TRANSLATE_REQUEST") {
    translateWithDeepL(message.text, message.context)
      .then(sendResponse)
      .catch((err) => sendResponse({ ok: false, error: err.message }));
    return true;
  }

  if (message?.type === "CHECK_USAGE") {
    checkDeepLUsage(message.apiKey)
      .then(sendResponse)
      .catch((err) => sendResponse({ ok: false, error: err.message }));
    return true;
  }

  if (message?.type === "OPEN_OPTIONS") {
    api.runtime.openOptionsPage();
    sendResponse({ ok: true });
    return false;
  }
});