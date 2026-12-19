const api = globalThis.browser ?? globalThis.chrome;

const SETTING_KEYS = [
  "deeplApiKey",
  "targetLang",
  "modelType",
  "formality"
];

const SANDBOX_SAMPLES = {
  default: {
    beforeParagraph: "The port terminal scheduled maintenance for its container equipment early Monday morning.",
    sentenceBefore: "Operators inspected the giant ",
    word: "crane",
    sentenceAfter: " before the vessel arrived at the berth.",
    sentence: "Operators inspected the giant crane before the vessel arrived at the berth."
  },
  toEnglish: {
    beforeParagraph: "La entidad financiera publicó sus resultados trimestrales tras el cierre de la bolsa europea.",
    sentenceBefore: "Los clientes acudieron al ",
    word: "banco",
    sentenceAfter: " para renegociar las condiciones de su hipoteca.",
    sentence: "Los clientes acudieron al banco para renegociar las condiciones de su hipoteca."
  }
};

// Controles principales
const form = document.getElementById("settings-form");
const apiKeyInput = document.getElementById("api-key");
const targetLangSelect = document.getElementById("target-lang");
const modelTypeSelect = document.getElementById("model-type");
const formalitySelect = document.getElementById("formality");
const syncCheckbox = document.getElementById("sync-enabled");
const toggleKeyBtn = document.getElementById("toggle-key");
const saveBtn = document.getElementById("save-btn");
const clearCacheBtn = document.getElementById("clear-cache");
const statusEl = document.getElementById("status");
const openWizardBtn = document.getElementById("open-wizard-btn");

// Caja de prueba principal
const sandboxPassageEl = document.getElementById("sandbox-passage");
const sandboxTestBtn = document.getElementById("sandbox-test-btn");
const sandboxSentenceBtn = document.getElementById("sandbox-sentence-btn");
const sandboxResultEl = document.getElementById("sandbox-result");

// Asistente modal (4 pasos)
const wizardOverlay = document.getElementById("wizard-overlay");
const wizardStepCounter = document.getElementById("wizard-step-counter");
const wizardProgressBar = document.getElementById("wizard-progress-bar");
const wizardCloseBtn = document.getElementById("wizard-close");
const wizardSteps = Array.from(document.querySelectorAll(".wizard-step"));

const wizHasKeyBtn = document.getElementById("wiz-has-key-btn");
const wizStartBtn = document.getElementById("wiz-start-btn");
const wizBack2Btn = document.getElementById("wiz-back-2");
const wizNext2Btn = document.getElementById("wiz-next-2");
const wizBack3Btn = document.getElementById("wiz-back-3");
const wizConnectBtn = document.getElementById("wiz-connect-btn");
const wizBack4Btn = document.getElementById("wiz-back-4");
const wizFinishBtn = document.getElementById("wiz-finish-btn");

const wizApiKeyInput = document.getElementById("wiz-api-key");
const wizToggleKeyBtn = document.getElementById("wiz-toggle-key");
const wizKeyHintEl = document.getElementById("wiz-key-hint");
const wizSyncCheckbox = document.getElementById("wiz-sync-enabled");
const wizStatusEl = document.getElementById("wiz-status");

const wizTargetLangSelect = document.getElementById("wiz-target-lang");
const wizSamplePassageEl = document.getElementById("wiz-sample-passage");
const wizTestBtn = document.getElementById("wiz-test-btn");
const wizSentenceBtn = document.getElementById("wiz-sentence-btn");
const wizTestResultEl = document.getElementById("wiz-test-result");

let currentWizardStep = 1;
const sandboxState = {
  main: { wordResult: null, sentenceResult: null, busy: false },
  wizard: { wordResult: null, sentenceResult: null, busy: false }
};

function setStatus(element, message, isError = false) {
  if (!element) return;
  element.textContent = message;
  element.className = isError ? "err" : "ok";
}

function getRequiredOrigin(apiKey) {
  return apiKey.trim().endsWith(":fx")
    ? "https://api-free.deepl.com/*"
    : "https://api.deepl.com/*";
}

function requestHostPermissionSync(apiKey) {
  const cleanKey = (apiKey || "").trim();
  if (!cleanKey || !api.permissions || !api.permissions.request) {
    return Promise.resolve(true);
  }
  const origin = getRequiredOrigin(cleanKey);
  try {
    return Promise.resolve(api.permissions.request({ origins: [origin] })).catch(() => false);
  } catch {
    return Promise.resolve(false);
  }
}

function getSampleForTargetLang(targetLang) {
  const isEnglishTarget = /^EN(?:-|$)/i.test(targetLang || "");
  const sample = isEnglishTarget ? SANDBOX_SAMPLES.toEnglish : SANDBOX_SAMPLES.default;
  return {
    ...sample,
    context: `${sample.beforeParagraph}\n\n${sample.sentence}`
  };
}

function renderSamplePassage(container, sample) {
  if (!container) return;
  container.textContent = "";

  const p1 = document.createElement("p");
  p1.textContent = sample.beforeParagraph;

  const p2 = document.createElement("p");
  p2.append(document.createTextNode(sample.sentenceBefore));

  const mark = document.createElement("mark");
  mark.className = "sample-highlight";
  mark.textContent = sample.word;
  p2.append(mark);

  p2.append(document.createTextNode(sample.sentenceAfter));
  container.append(p1, p2);
}

function updateSamplePassages(targetLang) {
  const sample = getSampleForTargetLang(targetLang);
  renderSamplePassage(sandboxPassageEl, sample);
  renderSamplePassage(wizSamplePassageEl, sample);

  sandboxState.main.wordResult = null;
  sandboxState.main.sentenceResult = null;
  if (sandboxResultEl) {
    sandboxResultEl.hidden = true;
    sandboxResultEl.textContent = "";
  }

  sandboxState.wizard.wordResult = null;
  sandboxState.wizard.sentenceResult = null;
  if (wizTestResultEl) {
    wizTestResultEl.hidden = true;
    wizTestResultEl.textContent = "";
  }
}

function cloneLanguageOptionsToWizard() {
  if (!targetLangSelect || !wizTargetLangSelect) return;
  wizTargetLangSelect.textContent = "";
  Array.from(targetLangSelect.children).forEach((child) => {
    wizTargetLangSelect.appendChild(child.cloneNode(true));
  });
}

async function readStoredSettings() {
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
    syncEnabled: useSync,
    syncConfigured: localData.syncEnabled !== undefined
  };
}

async function persistSettings({ deeplApiKey, targetLang, modelType, formality, syncEnabled }) {
  const payload = { deeplApiKey, targetLang, modelType, formality };
  let syncWarning = false;

  if (syncEnabled && api.storage.sync) {
    try {
      await api.storage.sync.set(payload);
      await api.storage.local.set({ syncEnabled: true, ...payload });
      return { syncWarning: false };
    } catch {
      syncWarning = true;
    }
  }

  await api.storage.local.set({ syncEnabled: false, ...payload });

  if (api.storage.sync) {
    try {
      await api.storage.sync.remove(SETTING_KEYS);
    } catch {
      // Ignora si Firefox Sync no está disponible
    }
  }

  return { syncWarning };
}

function updateWizardKeyHint() {
  if (!wizApiKeyInput || !wizKeyHintEl) return;
  const raw = wizApiKeyInput.value;
  const trimmed = raw.trim();

  if (!trimmed) {
    wizKeyHintEl.textContent = "Pega la clave completa sin espacios. Las claves gratuitas terminan en :fx.";
    wizKeyHintEl.className = "hint";
    return;
  }

  if (raw !== trimmed) {
    wizKeyHintEl.textContent = "Detectados espacios al inicio o al final: se limpiarán automáticamente al conectar.";
    wizKeyHintEl.className = "hint";
    return;
  }

  if (trimmed.endsWith(":fx") && trimmed.length >= 20) {
    wizKeyHintEl.textContent = "Formato reconocido: clave de DeepL API Free (:fx).";
    wizKeyHintEl.className = "hint ok";
    return;
  }

  if (/^[0-9a-f-]{20,}$/i.test(trimmed)) {
    wizKeyHintEl.textContent = "Formato reconocido sin :fx: se conectará como DeepL API Pro.";
    wizKeyHintEl.className = "hint";
    return;
  }

  wizKeyHintEl.textContent = "La clave parece incompleta. Comprueba haberla copiado entera desde Cuenta → Claves API.";
  wizKeyHintEl.className = "hint err";
}

function showWizardStep(stepNumber) {
  currentWizardStep = Math.min(4, Math.max(1, stepNumber));

  wizardSteps.forEach((stepEl) => {
    const step = Number(stepEl.dataset.wizardStep);
    stepEl.hidden = step !== currentWizardStep;
  });

  if (wizardStepCounter) {
    wizardStepCounter.textContent = `Paso ${currentWizardStep} de 4`;
  }
  if (wizardProgressBar) {
    wizardProgressBar.style.width = `${currentWizardStep * 25}%`;
  }

  if (currentWizardStep === 3 && wizApiKeyInput) {
    updateWizardKeyHint();
    wizApiKeyInput.focus();
  }
}

function openWizard(step = 1) {
  if (!wizardOverlay) return;
  if (wizApiKeyInput) wizApiKeyInput.value = apiKeyInput.value.trim();
  if (wizTargetLangSelect) wizTargetLangSelect.value = targetLangSelect.value;
  if (wizStatusEl) wizStatusEl.textContent = "";
  updateWizardKeyHint();

  wizardOverlay.hidden = false;
  showWizardStep(step);
}

function closeWizard() {
  if (!wizardOverlay) return;
  wizardOverlay.hidden = true;
}

function renderSandboxOutput(container, state, errorMessage = "") {
  if (!container) return;
  container.hidden = false;
  container.textContent = "";

  if (errorMessage) {
    const errDiv = document.createElement("div");
    errDiv.className = "err";
    errDiv.textContent = errorMessage;
    container.appendChild(errDiv);
    return;
  }

  if (state.wordResult) {
    const res = state.wordResult;

    const badges = document.createElement("div");
    badges.className = "sandbox-badges";

    const langPill = document.createElement("span");
    langPill.className = "pill";
    langPill.textContent = `${res.detectedSourceLang} → ${res.targetLang}`;
    badges.appendChild(langPill);

    if (res.usedContext) {
      const ctxPill = document.createElement("span");
      ctxPill.className = "pill pill-accent";
      ctxPill.textContent = "Contexto · 2 párr.";
      badges.appendChild(ctxPill);
    }

    if (res.cached) {
      const cachePill = document.createElement("span");
      cachePill.className = "pill";
      cachePill.textContent = "Caché";
      badges.appendChild(cachePill);
    }

    const transEl = document.createElement("div");
    transEl.className = "sandbox-translation";
    transEl.textContent = res.translatedText;

    container.append(badges, transEl);
  }

  if (state.sentenceResult) {
    const box = document.createElement("div");
    box.className = "sandbox-sentence";

    const label = document.createElement("div");
    label.className = "sandbox-sentence-label";
    label.textContent = state.sentenceResult.cached
      ? "Frase completa · Caché"
      : "Frase completa";

    const text = document.createElement("div");
    text.textContent = state.sentenceResult.translatedText;

    box.append(label, text);
    container.appendChild(box);
  }
}

async function runSandboxTest(scope, mode, permissionPromise = Promise.resolve(true)) {
  const isWizard = scope === "wizard";
  const state = isWizard ? sandboxState.wizard : sandboxState.main;
  const container = isWizard ? wizTestResultEl : sandboxResultEl;
  const targetLang = (isWizard ? wizTargetLangSelect?.value : targetLangSelect?.value) || "ES";
  const key = apiKeyInput.value.trim();

  if (state.busy) return;

  if (!key) {
    renderSandboxOutput(
      container,
      state,
      "Configura y verifica primero tu clave de DeepL API para ejecutar la prueba en vivo."
    );
    return;
  }

  state.busy = true;
  if (container) {
    container.hidden = false;
    container.textContent = mode === "sentence"
      ? "Traduciendo frase completa con contexto…"
      : "Traduciendo palabra en contexto…";
  }

  try {
    const granted = await permissionPromise;
    if (!granted) {
      renderSandboxOutput(
        container,
        state,
        "Firefox necesita permiso para conectar con DeepL. Pulsa «Guardar y verificar clave» y acepta el aviso del navegador."
      );
      return;
    }

    const sample = getSampleForTargetLang(targetLang);
    const textToTranslate = mode === "sentence" ? sample.sentence : sample.word;

    const response = await api.runtime.sendMessage({
      type: "TRANSLATE_REQUEST",
      text: textToTranslate,
      context: sample.context,
      targetLang
    });

    if (response?.ok) {
      if (mode === "sentence") {
        state.sentenceResult = response;
      } else {
        state.wordResult = response;
      }
      renderSandboxOutput(container, state);
    } else {
      renderSandboxOutput(
        container,
        state,
        response?.error || "No se pudo completar la traducción de prueba."
      );
    }
  } catch (err) {
    renderSandboxOutput(container, state, `Error al ejecutar la prueba: ${err.message}`);
  } finally {
    state.busy = false;
  }
}

async function loadSettingsIntoUI() {
  cloneLanguageOptionsToWizard();

  const settings = await readStoredSettings();

  apiKeyInput.value = settings.deeplApiKey;
  targetLangSelect.value = settings.targetLang;
  if (modelTypeSelect) modelTypeSelect.value = settings.modelType;
  if (formalitySelect) formalitySelect.value = settings.formality;
  if (syncCheckbox) syncCheckbox.checked = settings.syncEnabled;

  if (wizApiKeyInput) wizApiKeyInput.value = settings.deeplApiKey;
  if (wizTargetLangSelect) wizTargetLangSelect.value = settings.targetLang;
  if (wizSyncCheckbox) {
    wizSyncCheckbox.checked = settings.syncConfigured ? settings.syncEnabled : true;
  }

  updateSamplePassages(settings.targetLang);

  if (!settings.deeplApiKey) {
    openWizard(1);
  }
}

// Mostrar / ocultar clave (principal y asistente)
toggleKeyBtn.addEventListener("click", () => {
  const isHidden = apiKeyInput.type === "password";
  apiKeyInput.type = isHidden ? "text" : "password";
  toggleKeyBtn.textContent = isHidden ? "Ocultar" : "Mostrar";
});

wizToggleKeyBtn?.addEventListener("click", () => {
  const isHidden = wizApiKeyInput.type === "password";
  wizApiKeyInput.type = isHidden ? "text" : "password";
  wizToggleKeyBtn.textContent = isHidden ? "Ocultar" : "Mostrar";
});

wizApiKeyInput?.addEventListener("input", updateWizardKeyHint);

wizApiKeyInput?.addEventListener("keydown", (event) => {
  if (event.key === "Enter") {
    event.preventDefault();
    wizConnectBtn?.click();
  }
});

// Sincronización de selectores de idioma y ejemplos
targetLangSelect.addEventListener("change", () => {
  if (wizTargetLangSelect) wizTargetLangSelect.value = targetLangSelect.value;
  updateSamplePassages(targetLangSelect.value);
});

wizTargetLangSelect?.addEventListener("change", async () => {
  targetLangSelect.value = wizTargetLangSelect.value;
  updateSamplePassages(wizTargetLangSelect.value);

  await persistSettings({
    deeplApiKey: apiKeyInput.value.trim(),
    targetLang: targetLangSelect.value,
    modelType: modelTypeSelect ? modelTypeSelect.value : "prefer_quality_optimized",
    formality: formalitySelect ? formalitySelect.value : "default",
    syncEnabled: Boolean(syncCheckbox?.checked)
  });
});

// Guardado principal con permiso en 1 clic
form.addEventListener("submit", async (event) => {
  event.preventDefault();

  const deeplApiKey = apiKeyInput.value.trim();
  const targetLang = targetLangSelect.value;
  const modelType = modelTypeSelect ? modelTypeSelect.value : "prefer_quality_optimized";
  const formality = formalitySelect ? formalitySelect.value : "default";
  const syncEnabled = Boolean(syncCheckbox?.checked);

  // Importante: solicitar permiso antes de cualquier await para conservar el gesto de usuario
  const permissionPromise = deeplApiKey
    ? requestHostPermissionSync(deeplApiKey)
    : Promise.resolve(true);

  if (saveBtn) saveBtn.disabled = true;

  try {
    if (!deeplApiKey) {
      await persistSettings({ deeplApiKey, targetLang, modelType, formality, syncEnabled });
      setStatus(statusEl, "Configuración guardada (sin clave API).", true);
      return;
    }

    const granted = await permissionPromise;
    if (!granted) {
      await persistSettings({ deeplApiKey, targetLang, modelType, formality, syncEnabled });
      setStatus(
        statusEl,
        "Clave guardada, pero faltan permisos de Firefox para conectar con DeepL. Pulsa de nuevo y elige «Permitir».",
        true
      );
      return;
    }

    const { syncWarning } = await persistSettings({
      deeplApiKey,
      targetLang,
      modelType,
      formality,
      syncEnabled
    });

    if (syncWarning && syncCheckbox) {
      syncCheckbox.checked = false;
    }

    setStatus(statusEl, "Guardado. Verificando conexión y cuota con DeepL…");

    const usage = await api.runtime.sendMessage({
      type: "CHECK_USAGE",
      apiKey: deeplApiKey
    });

    if (usage?.ok) {
      const used = usage.characterCount.toLocaleString("es-ES");
      const limit = usage.characterLimit.toLocaleString("es-ES");
      const syncNote = syncWarning
        ? " (Firefox Sync no disponible; guardado solo en local)."
        : (syncEnabled ? " Sincronizado con Firefox Sync." : "");
      setStatus(
        statusEl,
        `Conexión correcta (Plan ${usage.plan}). Consumo mensual: ${used} / ${limit} caracteres.${syncNote}`
      );
    } else {
      setStatus(statusEl, usage?.error || "No se pudo verificar la clave.", true);
    }
  } finally {
    if (saveBtn) saveBtn.disabled = false;
  }
});

// Conexión desde el Paso 3 del asistente con permiso en 1 clic
wizConnectBtn?.addEventListener("click", async () => {
  const deeplApiKey = (wizApiKeyInput?.value || "").trim();
  const syncEnabled = Boolean(wizSyncCheckbox?.checked);

  if (!deeplApiKey) {
    setStatus(wizStatusEl, "Pega primero tu clave de DeepL API antes de conectar.", true);
    wizApiKeyInput?.focus();
    return;
  }

  // Importante: primera llamada síncrona antes de cualquier await
  const permissionPromise = requestHostPermissionSync(deeplApiKey);

  wizConnectBtn.disabled = true;
  setStatus(wizStatusEl, "Solicitando permiso a Firefox y verificando tu clave con DeepL…");

  try {
    const granted = await permissionPromise;
    if (!granted) {
      setStatus(
        wizStatusEl,
        "Permiso cancelado en Firefox. Vuelve a pulsar «Conectar con DeepL» y acepta el aviso para activar la conexión.",
        true
      );
      return;
    }

    const targetLang = targetLangSelect.value;
    const modelType = modelTypeSelect ? modelTypeSelect.value : "prefer_quality_optimized";
    const formality = formalitySelect ? formalitySelect.value : "default";

    const usage = await api.runtime.sendMessage({
      type: "CHECK_USAGE",
      apiKey: deeplApiKey
    });

    if (!usage?.ok) {
      setStatus(wizStatusEl, usage?.error || "No se pudo validar la clave con DeepL.", true);
      return;
    }

    const { syncWarning } = await persistSettings({
      deeplApiKey,
      targetLang,
      modelType,
      formality,
      syncEnabled
    });

    apiKeyInput.value = deeplApiKey;
    if (syncCheckbox) syncCheckbox.checked = syncEnabled && !syncWarning;

    const used = usage.characterCount.toLocaleString("es-ES");
    const limit = usage.characterLimit.toLocaleString("es-ES");
    const syncNote = syncWarning
      ? " (Guardado en local porque Firefox Sync no estaba disponible)."
      : (syncEnabled ? " Sincronizado con Firefox Sync." : "");

    setStatus(
      statusEl,
      `Conexión correcta (Plan ${usage.plan}). Consumo mensual: ${used} / ${limit} caracteres.${syncNote}`
    );
    setStatus(wizStatusEl, "¡Clave verificada correctamente!");

    showWizardStep(4);
  } finally {
    wizConnectBtn.disabled = false;
  }
});

// Navegación del asistente
openWizardBtn?.addEventListener("click", () => openWizard(1));
wizardCloseBtn?.addEventListener("click", closeWizard);
wizardOverlay?.addEventListener("click", (event) => {
  if (event.target === wizardOverlay) {
    closeWizard();
  }
});

wizStartBtn?.addEventListener("click", () => showWizardStep(2));
wizHasKeyBtn?.addEventListener("click", () => showWizardStep(3));
wizBack2Btn?.addEventListener("click", () => showWizardStep(1));
wizNext2Btn?.addEventListener("click", () => showWizardStep(3));
wizBack3Btn?.addEventListener("click", () => showWizardStep(2));
wizBack4Btn?.addEventListener("click", () => showWizardStep(3));

wizFinishBtn?.addEventListener("click", async () => {
  const targetLang = wizTargetLangSelect?.value || targetLangSelect.value;
  targetLangSelect.value = targetLang;
  updateSamplePassages(targetLang);

  await persistSettings({
    deeplApiKey: apiKeyInput.value.trim(),
    targetLang,
    modelType: modelTypeSelect ? modelTypeSelect.value : "prefer_quality_optimized",
    formality: formalitySelect ? formalitySelect.value : "default",
    syncEnabled: Boolean(syncCheckbox?.checked)
  });

  closeWizard();
});

// Botones de la caja de prueba (página principal y Paso 4 del asistente)
sandboxTestBtn?.addEventListener("click", () => {
  const key = apiKeyInput.value.trim();
  const perm = key ? requestHostPermissionSync(key) : Promise.resolve(true);
  runSandboxTest("main", "word", perm);
});

sandboxSentenceBtn?.addEventListener("click", () => {
  const key = apiKeyInput.value.trim();
  const perm = key ? requestHostPermissionSync(key) : Promise.resolve(true);
  runSandboxTest("main", "sentence", perm);
});

wizTestBtn?.addEventListener("click", () => {
  const key = apiKeyInput.value.trim();
  const perm = key ? requestHostPermissionSync(key) : Promise.resolve(true);
  runSandboxTest("wizard", "word", perm);
});

wizSentenceBtn?.addEventListener("click", () => {
  const key = apiKeyInput.value.trim();
  const perm = key ? requestHostPermissionSync(key) : Promise.resolve(true);
  runSandboxTest("wizard", "sentence", perm);
});

// Limpiar caché local
clearCacheBtn.addEventListener("click", async () => {
  await api.storage.local.remove("translationCache");
  setStatus(statusEl, "Caché local de traducciones vaciada.");
});

// Atajos de teclado dentro de la pestaña de opciones (Esc y F)
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && wizardOverlay && !wizardOverlay.hidden) {
    closeWizard();
    return;
  }

  if (
    (event.key === "f" || event.key === "F") &&
    !event.ctrlKey &&
    !event.metaKey &&
    !event.altKey
  ) {
    const tag = event.target?.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;

    event.preventDefault();
    if (wizardOverlay && !wizardOverlay.hidden) {
      if (currentWizardStep === 4) {
        wizSentenceBtn?.click();
      }
    } else {
      sandboxSentenceBtn?.click();
    }
  }
});

// Puente para el atajo global (Alt+Shift+T / Ctrl+Shift+Y) cuando esta pestaña está activa
api.runtime.onMessage.addListener((message) => {
  if (message?.type !== "TRIGGER_SANDBOX_TRANSLATION") return;

  if (wizardOverlay && !wizardOverlay.hidden) {
    if (currentWizardStep === 4) {
      runSandboxTest("wizard", "word");
    }
  } else {
    sandboxResultEl?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    runSandboxTest("main", "word");
  }
});

// Detección dinámica de sistema operativo y atajo real asignado
async function showCurrentShortcut() {
  const labelEl = document.getElementById("shortcut-label");
  const shortcutEl = document.getElementById("current-shortcut");
  const wizLabelEl = document.getElementById("wiz-shortcut-label");
  const wizShortcutEl = document.getElementById("wiz-current-shortcut");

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
    if (api?.runtime?.getPlatformInfo) {
      const info = await api.runtime.getPlatformInfo();
      osKey = info?.os || "";
    }
  } catch {
    // Continúa sin etiqueta de sistema operativo
  }

  if (osNames[osKey]) {
    if (labelEl) labelEl.textContent = `Atajo de teclado actual (${osNames[osKey]}):`;
    if (wizLabelEl) wizLabelEl.textContent = `Tu atajo en ${osNames[osKey]}:`;
  }

  let resolvedShortcut = "";
  try {
    if (api?.commands?.getAll) {
      const commands = await api.commands.getAll();
      const cmd =
        commands.find((c) => c.name !== "_execute_action" && c.name !== "_execute_browser_action") ||
        commands[0];

      if (cmd) {
        resolvedShortcut = cmd.shortcut
          ? cmd.shortcut.replace(/\+/g, " + ")
          : "Sin asignar (configúralo en about:addons)";
      }
    }
  } catch {
    // Pasa al respaldo por sistema operativo
  }

  if (!resolvedShortcut) {
    if (osKey === "win") {
      resolvedShortcut = "Ctrl + Shift + Y";
    } else if (osKey === "mac") {
      resolvedShortcut = "Alt + Shift + T";
    } else {
      resolvedShortcut = "macOS: Alt + Shift + T · Windows: Ctrl + Shift + Y";
    }
  }

  if (shortcutEl) shortcutEl.textContent = resolvedShortcut;
  if (wizShortcutEl) wizShortcutEl.textContent = resolvedShortcut;
}

loadSettingsIntoUI();
showCurrentShortcut();