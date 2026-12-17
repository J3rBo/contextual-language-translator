const api = globalThis.browser ?? globalThis.chrome;

const form = document.getElementById("settings-form");
const apiKeyInput = document.getElementById("api-key");
const targetLangSelect = document.getElementById("target-lang");
const modelTypeSelect = document.getElementById("model-type");
const formalitySelect = document.getElementById("formality");
const toggleKeyBtn = document.getElementById("toggle-key");
const clearCacheBtn = document.getElementById("clear-cache");
const statusEl = document.getElementById("status");

function setStatus(message, isError = false) {
  statusEl.textContent = message;
  statusEl.className = isError ? "err" : "ok";
}

async function loadSettings() {
  const {
    deeplApiKey = "",
    targetLang = "ES",
    modelType = "prefer_quality_optimized",
    formality = "default"
  } = await api.storage.local.get([
    "deeplApiKey",
    "targetLang",
    "modelType",
    "formality"
  ]);

  apiKeyInput.value = deeplApiKey;
  targetLangSelect.value = targetLang;
  if (modelTypeSelect) modelTypeSelect.value = modelType;
  if (formalitySelect) formalitySelect.value = formality;
}

toggleKeyBtn.addEventListener("click", () => {
  const isHidden = apiKeyInput.type === "password";
  apiKeyInput.type = isHidden ? "text" : "password";
  toggleKeyBtn.textContent = isHidden ? "Ocultar" : "Mostrar";
});

form.addEventListener("submit", async (event) => {
  event.preventDefault();

  const deeplApiKey = apiKeyInput.value.trim();
  const targetLang = targetLangSelect.value;
  const modelType = modelTypeSelect ? modelTypeSelect.value : "prefer_quality_optimized";
  const formality = formalitySelect ? formalitySelect.value : "default";

  await api.storage.local.set({ deeplApiKey, targetLang, modelType, formality });

  if (!deeplApiKey) {
    setStatus("Configuración guardada (sin clave API).", true);
    return;
  }

  setStatus("Guardado. Verificando conexión y cuota con DeepL…");

  const usage = await api.runtime.sendMessage({
    type: "CHECK_USAGE",
    apiKey: deeplApiKey
  });

  if (usage?.ok) {
    const used = usage.characterCount.toLocaleString("es-ES");
    const limit = usage.characterLimit.toLocaleString("es-ES");
    setStatus(`Conexión correcta (Plan ${usage.plan}). Consumo mensual: ${used} / ${limit} caracteres.`);
  } else {
    setStatus(usage?.error || "No se pudo verificar la clave.", true);
  }
});

clearCacheBtn.addEventListener("click", async () => {
  await api.storage.local.remove("translationCache");
  setStatus("Caché local de traducciones vaciada.");
});

loadSettings();

(async function showCurrentShortcut() {
  const labelEl = document.getElementById("shortcut-label");
  const shortcutEl = document.getElementById("current-shortcut");
  if (!shortcutEl) return;

  const osNames = {
    mac: "macOS",
    win: "Windows",
    linux: "Linux",
    cros: "ChromeOS",
    android: "Android",
    openbsd: "OpenBSD"
  };

  let osKey = "";
  try {
    if (api && api.runtime && api.runtime.getPlatformInfo) {
      const info = await api.runtime.getPlatformInfo();
      osKey = (info && info.os) ? info.os : "";
    }
  } catch (e) {
    // Continúa sin etiqueta de sistema operativo
  }

  if (labelEl && osNames[osKey]) {
    labelEl.textContent = `Atajo de teclado actual (${osNames[osKey]}):`;
  }

  try {
    if (api && api.commands && api.commands.getAll) {
      const commands = await api.commands.getAll();
      const cmd = commands.find(
        (c) => c.name !== "_execute_action" && c.name !== "_execute_browser_action"
      ) || commands[0];

      if (cmd) {
        shortcutEl.textContent = cmd.shortcut
          ? cmd.shortcut.replace(/\+/g, " + ")
          : "Sin asignar (configúralo en about:addons)";
        return;
      }
    }
  } catch (e) {
    // Pasa al respaldo por sistema operativo
  }

  if (osKey === "win") {
    shortcutEl.textContent = "Ctrl + Shift + Y";
  } else if (osKey === "mac") {
    shortcutEl.textContent = "Alt + Shift + T";
  } else {
    shortcutEl.textContent = "macOS: Alt + Shift + T · Windows: Ctrl + Shift + Y";
  }
})();