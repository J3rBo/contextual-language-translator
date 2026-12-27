const api = globalThis.browser ?? globalThis.chrome;

const CACHE_KEY = "translationCache";
const MAX_CACHE_ENTRIES = 100;
const MAX_CONTEXT_CHARS = 2000;
const CONTEXT_MENU_ID = "translate-selection-context";

const SETTING_KEYS = [
  "deeplApiKey",
  "targetLang",
  "modelType",
  "formality"
];

const ALLOWED_MODELS = new Set([
  "prefer_quality_optimized",
  "latency_optimized"
]);

const ALLOWED_FORMALITIES = new Set([
  "default",
  "prefer_more",
  "prefer_less"
]);

function getDeepLBaseUrl(apiKey) {
  return apiKey.trim().endsWith(":fx")
    ? "https://api-free.deepl.com"
    : "https://api.deepl.com";
}

function hashString(str) {
  let hash = 5381;
  for (let i = 0; i < str.length; i++) {
    hash = ((hash << 5) + hash) ^ str.charCodeAt(i);
  }
  return (hash >>> 0).toString(36);
}

function buildCacheKey(targetLang, modelType, formality, text, context) {
  const contextHash = context ? hashString(context) : "nocontext";
  return `${targetLang}::${modelType}::${formality}::${text.trim()}::${contextHash}`;
}

async function loadSettings() {
  const localData = await api.storage.local.get([
    "syncEnabled",
    ...SETTING_KEYS
  ]);

  let syncData = {};
  if (api.storage.sync && localData.syncEnabled !== false) {
    try {
      syncData = await api.storage.sync.get(SETTING_KEYS);
    } catch {
      syncData = {};
    }
  }

  const useSync =
    localData.syncEnabled === true ||
    (localData.syncEnabled === undefined &&
      Boolean(syncData.deeplApiKey) &&
      !localData.deeplApiKey);

  const primary = useSync ? syncData : localData;

  return {
    deeplApiKey: primary.deeplApiKey ?? localData.deeplApiKey ?? "",
    targetLang: primary.targetLang ?? localData.targetLang ?? "ES",
    modelType: primary.modelType ?? localData.modelType ?? "prefer_quality_optimized",
    formality: primary.formality ?? localData.formality ?? "default",
    syncEnabled: useSync
  };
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

async function translateWithDeepL(text, context, overrideTargetLang = "") {
  const settings = await loadSettings();
  const targetLang = (overrideTargetLang || settings.targetLang || "ES").trim();

  const cleanKey = (settings.deeplApiKey || "").trim();
  if (!cleanKey) {
    return {
      ok: false,
      code: "NO_API_KEY",
      error: "No has configurado tu clave de DeepL API Free."
    };
  }

  const cleanText = (text || "").trim();
  if (!cleanText) {
    return {
      ok: false,
      code: "EMPTY_TEXT",
      error: "No hay texto seleccionado para traducir."
    };
  }

  const safeModelType = ALLOWED_MODELS.has(settings.modelType)
    ? settings.modelType
    : "prefer_quality_optimized";
  const safeFormality = ALLOWED_FORMALITIES.has(settings.formality)
    ? settings.formality
    : "default";

  const boundedContext = (context || "").trim().slice(0, MAX_CONTEXT_CHARS);
  const cacheKey = buildCacheKey(
    targetLang,
    safeModelType,
    safeFormality,
    cleanText,
    boundedContext
  );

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
    model_type: safeModelType,
    show_billed_characters: true
  };

  if (safeFormality !== "default") {
    payload.formality = safeFormality;
  }

  if (boundedContext && boundedContext !== cleanText) {
    payload.context = boundedContext;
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
      400: "Petición no válida para DeepL (400). Revisa el idioma de destino o los ajustes de traducción.",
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
    modelTypeUsed: translation.model_type_used || safeModelType,
    formality: safeFormality,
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
    return { ok: false, code: "NO_API_KEY", error: "Introduce una clave API antes de comprobarla." };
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
        code: `HTTP_${response.status}`,
        error: response.status === 403
          ? "Clave inválida (HTTP 403). Comprueba que la copiaste completa y que termina en :fx si es gratuita."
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
    return {
      ok: false,
      code: "NETWORK_ERROR",
      error: `No se pudo conectar con DeepL: ${err.message}`
    };
  }
}

async function setupContextMenu() {
  if (!api.contextMenus) return;
  try {
    await api.contextMenus.removeAll();
  } catch {
    // Continúa si no había entradas previas
  }
  try {
    api.contextMenus.create({
      id: CONTEXT_MENU_ID,
      title: "Traducir con contexto",
      contexts: ["selection"],
      documentUrlPatterns: ["http://*/*", "https://*/*", "file://*/*"]
    });
  } catch (err) {
    console.error("[Context Translator] No se pudo crear el menú contextual:", err);
  }
}

async function triggerTranslationInTab(tab, frameId = null) {
  if (!tab?.id || !tab.url) return;

  const optionsUrl = api.runtime.getURL("options.html");
  if (tab.url.startsWith(optionsUrl)) {
    try {
      await api.runtime.sendMessage({ type: "TRIGGER_SANDBOX_TRANSLATION" });
    } catch {
      // La pestaña de opciones aún no está lista para recibir mensajes
    }
    return;
  }

  const isRestricted = /^(about:|moz-extension:|chrome:|edge:|view-source:)/i.test(tab.url);
  if (isRestricted) return;

  const target = typeof frameId === "number"
    ? { tabId: tab.id, frameIds: [frameId] }
    : { tabId: tab.id };

  try {
    await api.scripting.executeScript({
      target,
      files: ["content.js"]
    });
    if (typeof frameId === "number") {
      await api.tabs.sendMessage(tab.id, { type: "TRIGGER_TRANSLATION" }, { frameId });
    } else {
      await api.tabs.sendMessage(tab.id, { type: "TRIGGER_TRANSLATION" });
    }
  } catch (err) {
    console.error("[Context Translator] No se pudo inyectar el script:", err);
  }
}

api.runtime.onInstalled.addListener((details) => {
  setupContextMenu();
  if (details?.reason === "install") {
    api.runtime.openOptionsPage();
  }
});

if (api.runtime.onStartup) {
  api.runtime.onStartup.addListener(() => {
    setupContextMenu();
  });
}

api.action.onClicked.addListener(() => {
  api.runtime.openOptionsPage();
});

api.commands.onCommand.addListener(async (command) => {
  if (command !== "translate-selection") return;
  const [tab] = await api.tabs.query({ active: true, currentWindow: true });
  await triggerTranslationInTab(tab);
});

if (api.contextMenus) {
  api.contextMenus.onClicked.addListener(async (info, tab) => {
    if (info.menuItemId !== CONTEXT_MENU_ID) return;
    const frameId = typeof info.frameId === "number" ? info.frameId : null;
    await triggerTranslationInTab(tab, frameId);
  });
}

api.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type === "TRANSLATE_REQUEST") {
    translateWithDeepL(message.text, message.context, message.targetLang)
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