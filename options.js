const api = globalThis.browser ?? globalThis.chrome;

const form = document.getElementById("settings-form");
const apiKeyInput = document.getElementById("api-key");
const targetLangSelect = document.getElementById("target-lang");
const toggleKeyBtn = document.getElementById("toggle-key");
const clearCacheBtn = document.getElementById("clear-cache");
const statusEl = document.getElementById("status");

function setStatus(message, isError = false) {
  statusEl.textContent = message;
  statusEl.className = isError ? "err" : "ok";
}

async function loadSettings() {
  const { deeplApiKey = "", targetLang = "ES" } = await api.storage.local.get([
    "deeplApiKey",
    "targetLang"
  ]);
  apiKeyInput.value = deeplApiKey;
  targetLangSelect.value = targetLang;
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

  await api.storage.local.set({ deeplApiKey, targetLang });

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
  const shortcutEl = document.getElementById("current-shortcut");
  if (!shortcutEl || !browser.commands) return;
  try {
    const commands = await browser.commands.getAll();
    const cmd = commands.find(
      (c) => c.name !== "_execute_action" && c.name !== "_execute_browser_action"
    ) || commands[0];
    shortcutEl.textContent = (cmd && cmd.shortcut)
      ? cmd.shortcut
      : "Sin asignar (configúralo en about:addons)";
  } catch (e) {
    // Si falla la consulta, mantiene el texto por defecto
  }
})();