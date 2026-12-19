# Context Translator (for DeepL API)

[English](#english) · [Español](#español)

![Context Translator screenshot](capture.png)

---

<a id="english"></a>
## English

A lightweight, open-source **Manifest V3** extension for Firefox that translates highlighted words or phrases using the **surrounding paragraph as context**, paired with smart dictionary links for deeper verification.

Built for readers and language learners who want accurate disambiguation of idioms, phrasal verbs, and polysemous words without cluttering webpages or granting broad browser permissions.

### Features

* **Paragraph-level context:** Automatically captures the enclosing paragraph and sends it via DeepL's official `context` parameter—improving translation accuracy without counting toward your monthly character quota.
* **26 target languages (v1.1.0):** Supports Spanish, English (UK/US), French, German, Italian, Portuguese (PT/BR), Arabic, Czech, Danish, Greek, Finnish, Hungarian, Norwegian, Dutch, Polish, Romanian, Russian, Swedish, Turkish, Ukrainian, Chinese (Simplified), Korean, Indonesian, and Japanese.
* **Smart dictionary verification (v1.1.0):** Automatically adapts reference links to your language pair:
  * **WordReference** for supported English, Spanish, and French pairs.
  * **Linguee** for real-world bilingual examples across European and Asian language pairs.
  * **Wiktionary** as a universal fallback for additional languages.
  * **DLE (RAE)** whenever Spanish is either the source or target language.
* **Minimal permissions:** Uses `activeTab` and `scripting` strictly on demand when you trigger the shortcut. No `<all_urls>` access, no background scraping, and no intrusive floating icons on text selection.
* **Clean Shadow DOM popup:** Isolated from page styles, automatic light/dark mode support, one-click copy, and local caching (up to 100 entries) for instant repeat lookups.

### Installation

* **Mozilla Add-ons (Recommended):** [Install from Firefox Add-ons](https://addons.mozilla.org/es-ES/firefox/addon/contextual-language-translator/)
* **Manual / Development setup:**
  1. Download or clone this repository.
  2. Open `about:debugging#/runtime/this-firefox` in Firefox.
  3. Click **Load Temporary Add-on…** and select `manifest.json`.

### Setup: Getting a Free DeepL API Key (BYOK)

This extension is completely free and operates under a **Bring Your Own Key (BYOK)** model using your own **DeepL API Free** account (500,000 free characters/month):

1. Go to [DeepL API](https://www.deepl.com/pro-api) and sign up for the **DeepL API Free** plan.
   * *Note:* DeepL requires a credit/debit card during signup solely for identity verification and abuse prevention. The Free tier does not charge automatically unless you manually upgrade.
2. Open your DeepL **Account → API Keys** section and copy your authentication key (Free keys always end in `:fx`).
3. Click the extension icon in Firefox, paste your key, choose your target language, and click **Save & verify** (*Guardar y verificar clave*).

### Usage

1. Highlight any word or phrase on a webpage.
2. Press **`Alt + Shift + T`** on **macOS** or **`Ctrl + Shift + Y`** on **Windows**.
3. Press `Esc` or click outside the popup to close it.

The settings page automatically displays your active OS shortcut. To customize it in Firefox, open `about:addons`, click the gear icon in the top right, and select **Manage Extension Shortcuts**.

> **Troubleshooting `NetworkError` on first setup:** In Firefox Manifest V3, host permissions may start disabled. Open `about:addons` → **Context Translator** → **Permissions** and enable access for `api-free.deepl.com` and `api.deepl.com`.
>
> ### What's included (v1.3.0)
- **3-paragraph contextual window:** Sends the previous, current, and next paragraphs (up to 2,000 chars) as unbilled DeepL context to improve disambiguation in long-form reading.
- **Quality & formality controls:** Choose between DeepL's quality-optimized or classic models (`prefer_quality_optimized` / `latency_optimized`) and set your preferred formality register (`default`, `prefer_more`, `prefer_less`) directly in Settings.
- **Full-sentence expansion (`F`):** When translating a single word or expression, click **Traducir frase completa** or press `F` while the popup is open to translate the entire sentence in context without re-selecting text.

### Setup & Highlights (v1.4.0)
- **Guided 4-step onboarding:** Automatically opens on first install with direct links to DeepL API Free, real-time `:fx` key validation, and a live contextual test sandbox for all 26 target languages.
- **1-click DeepL permissions:** Grants `api-free.deepl.com` / `api.deepl.com` access directly from the Connect/Save button—no manual configuration in `about:addons` required.
- **Optional Firefox Sync:** Sync your API key and preferences across macOS and Windows via `browser.storage.sync` while keeping your translation cache strictly local.
  
### Privacy & Permissions

* **Zero telemetry:** This extension does not collect, store, or transmit analytics or personal data to the developer.
* **Direct API calls:** Only when you press the shortcut are the selected text and its surrounding paragraph sent directly to DeepL's API (`api-free.deepl.com` or `api.deepl.com`) using your personal key.
* **Local storage only:** Your API key, preferred language, and translation cache remain strictly inside your browser's `storage.local`.

### Disclaimer & License

Independent open-source project. Not affiliated with or endorsed by DeepL, WordReference, Linguee, Wiktionary, or the Real Academia Española (RAE).

Released under the [MIT License](LICENSE).

---

<a id="español"></a>
## Español

Extensión ligera y de código abierto (**Manifest V3**) para Firefox que traduce palabras o frases subrayadas teniendo en cuenta el **contexto del párrafo completo**, acompañada de enlaces directos e inteligentes a diccionarios de referencia.

Pensada para lectores y estudiantes de idiomas que necesitan desambiguar *phrasal verbs*, modismos y palabras polisémicas sin llenar la página de botones flotantes ni conceder permisos invasivos al navegador.

### Funcionalidades principales

* **Traducción contextual por párrafo:** Captura automáticamente el bloque de texto que rodea tu selección y lo envía mediante el parámetro oficial `context` de DeepL, mejorando la precisión sin consumir caracteres adicionales de tu cuota mensual.
* **26 idiomas de destino (v1.1.0):** Español, inglés (británico y estadounidense), francés, alemán, italiano, portugués (europeo y brasileño), árabe, checo, danés, griego, finés, húngaro, noruego, neerlandés, polaco, rumano, ruso, sueco, turco, ucraniano, chino simplificado, coreano, indonesio y japonés.
* **Diccionarios de contraste inteligentes (v1.1.0):** Adapta automáticamente los enlaces de verificación al par de idiomas:
  * **WordReference** para combinaciones con inglés, español y francés.
  * **Linguee** con ejemplos reales en contexto para pares entre lenguas europeas y asiáticas.
  * **Wiktionary** como respaldo universal para el resto de combinaciones.
  * **DLE (RAE)** siempre que el español intervenga como idioma de origen o destino.
* **Permisos mínimos:** Utiliza `activeTab` y `scripting` únicamente bajo demanda al pulsar el atajo de teclado. Sin permiso permanente sobre todas las webs (`<all_urls>`) y sin iconos molestos al seleccionar texto.
* **Ventana flotante aislada (Shadow DOM):** Compatible con modo claro y oscuro, copia en un clic y caché local (hasta 100 consultas recientes) para respuestas instantáneas.

### Instalación

* **Tienda oficial de Mozilla (Recomendado):** [Instalar desde Complementos de Firefox](https://addons.mozilla.org/es-ES/firefox/addon/contextual-language-translator/)
* **Instalación manual para pruebas:**
  1. Descarga o clona este repositorio.
  2. Abre `about:debugging#/runtime/this-firefox` en Firefox.
  3. Pulsa **Cargar complemento temporal…** y selecciona `manifest.json`.

### Configuración: cómo conseguir tu clave gratuita de DeepL API

La extensión es totalmente gratuita y funciona con tu propia clave personal de **DeepL API Free** (500.000 caracteres gratuitos al mes):

1. Entra en [DeepL API](https://www.deepl.com/pro-api) y regístrate en el plan **DeepL API Free**.
   * *Aviso:* DeepL solicita una tarjeta bancaria durante el registro únicamente para verificar tu identidad y evitar cuentas automatizadas. El plan gratuito no realiza cobros salvo que cambies manualmente a un plan de pago.
2. Accede a tu perfil de DeepL en **Cuenta → Claves API** y copia tu clave (las claves gratuitas terminan siempre en `:fx`).
3. Haz clic en el icono de la extensión en Firefox, pega tu clave, elige tu idioma de destino y pulsa **Guardar y verificar clave**.

### Uso

1. Subraya cualquier palabra o frase en una página web.
2. Pulsa **`Alt + Shift + T`** en **macOS** o **`Ctrl + Shift + Y`** en **Windows**.
3. Pulsa `Esc` o haz clic fuera de la ventana emergente para cerrarla.

La página de configuración detecta automáticamente tu sistema operativo y muestra el atajo activo. Puedes cambiarlo en cualquier momento desde `about:addons` (icono del engranaje arriba a la derecha → *Administrar atajos de extensiones*).

> **Solución rápida si aparece `NetworkError`:** En Firefox Manifest V3 los permisos de dominio pueden venir desactivados inicialmente. Abre `about:addons` → **Context Translator** → **Permisos** y activa el acceso para `api-free.deepl.com` y `api.deepl.com`.
>
> ### Funcionalidades destacadas (v1.3.0)
- **Ventana de contexto de 3 párrafos:** Envía automáticamente el párrafo anterior, el actual y el posterior (hasta 2.000 caracteres) como contexto sin coste de cuota en DeepL para mejorar la precisión en artículos largos.
- **Control de modelo y formalidad:** Permite elegir entre máxima calidad lingüística o modo clásico (`prefer_quality_optimized` / `latency_optimized`) y ajustar el trato formal o informal directamente desde la configuración.
- **Traducción de frase completa (`F`):** Al traducir una palabra o expresión aislada, pulsa **Traducir frase completa** o la tecla `F` con el pop-up abierto para ver la oración entera traducida sin volver a subrayar.

### Instalación guiada y novedades (v1.4.0)
- **Asistente de bienvenida en 4 pasos:** Se abre automáticamente al instalar por primera vez con enlaces directos a DeepL API Free, validación en vivo de la clave `:fx` y una caja de prueba contextual adaptada a los 26 idiomas.
- **Permisos de DeepL en 1 clic:** Solicita el acceso a `api-free.deepl.com` / `api.deepl.com` directamente desde el botón de conectar o guardar, evitando el error `NetworkError` inicial.
- **Sincronización opcional con Firefox Sync:** Comparte tu clave y preferencias entre macOS y Windows mediante `browser.storage.sync`, manteniendo la caché de traducciones siempre en local.
  
### Privacidad y permisos

* **Cero telemetría:** Esta extensión no recopila, almacena ni vende datos personales ni estadísticas de uso.
* **Conexión directa:** El texto subrayado y el párrafo que lo contiene se envían únicamente a los servidores oficiales de DeepL (`api-free.deepl.com` o `api.deepl.com`) mediante tu clave personal al pulsar el atajo.
* **Almacenamiento local:** Tu clave API, tus preferencias y la caché temporal se guardan exclusivamente en el almacenamiento local (`storage.local`) de tu navegador.

### Aviso y licencia

Proyecto independiente de código abierto sin afiliación oficial con DeepL, WordReference, Linguee, Wiktionary ni la Real Academia Española (RAE).

Distribuido bajo licencia [MIT](LICENSE).
