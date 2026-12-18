# Halo Deck — Guía del SDK de Widgets (`.halowidget` y `.halolayout`)

El SDK de **Halo Deck** permite crear, empaquetar y compartir widgets de terceros en formato **`.halowidget`**, así como exportar e importar configuraciones completas de tablero en formato **`.halolayout`** sin exponer credenciales privadas.

---

## 1. Estructura de un paquete `.halowidget`

Un archivo `.halowidget` es un archivo ZIP estándar que contiene un `manifest.json` en la raíz junto con la página HTML de entrada (`entry`) y sus recursos locales (`.css`, `.js`, `.svg`, imágenes o fuentes):

```text
mi-widget/
├── manifest.json       # Metadatos, permisos y esquema de ajustes
├── index.html          # Archivo de entrada HTML (declarado en "entry")
├── style.css           # Estilos del widget (se inyectan en srcDoc)
└── main.js             # Lógica del widget usando el puente window.halo
```

> **Seguridad de empaquetado:** El instalador valida que no existan rutas con *path traversal* (`..`), rutas absolutas ni archivos `entry` faltantes.

---

## 2. Referencia de `manifest.json`

Ejemplo completo (`examples/widgets/hello-halo/manifest.json`):

```json
{
  "id": "hello-halo",
  "name": "Hola Halo",
  "version": "1.0.0",
  "author": "Halo Deck",
  "description": "Widget de ejemplo .halowidget con tema en vivo, CPU y clima desde Open-Meteo.",
  "icon": "Sparkles",
  "category": "externos",
  "entry": "index.html",
  "defaultSize": { "w": 6, "h": 4 },
  "minSize": { "w": 4, "h": 3 },
  "maxSize": { "w": 12, "h": 8 },
  "permissions": {
    "network": ["api.open-meteo.com"],
    "system": ["metrics"]
  },
  "settingsSchema": [
    {
      "key": "greeting",
      "label": "Saludo personalizado",
      "type": "text",
      "defaultValue": "¡Hola desde Halo SDK!"
    },
    {
      "key": "showCpu",
      "label": "Mostrar barra de CPU en vivo",
      "type": "boolean",
      "defaultValue": true
    }
  ]
}
```

### Campos principales

| Campo | Obligatorio | Descripción |
| --- | --- | --- |
| `id` | Sí | Identificador único (`a-z`, `0-9`, `-`, `_`). |
| `name` | Sí | Nombre visible en Widget Studio y el Dashboard. |
| `version` | Sí | Versión semántica del widget (ej. `"1.0.0"`). |
| `description` | Sí | Descripción breve mostrada en el selector de widgets. |
| `author` | No | Autor o mantenedor del paquete. |
| `entry` | Sí | Ruta relativa al archivo HTML principal (ej. `"index.html"`). |
| `defaultSize` | No | Tamaño inicial en la cuadrícula de 24 columnas (`{ "w": 6, "h": 4 }`). |
| `minSize` / `maxSize` | No | Límites de redimensionamiento en la cuadrícula. |
| `permissions.network` | No | Lista blanca estricta de *hostnames* permitidos para `halo.fetch`. |
| `permissions.system` | No | Permisos del sistema: `"metrics"` y/o `"media"`. |
| `settingsSchema` | No | Campos configurables en **Widget Studio** (`text`, `number`, `boolean`, `select`, `color`, `url`). |

### Permisos en `permissions`

- **`permissions.network`**:
  - Acepta *hostnames* exactos (`"api.github.com"`, `"localhost:3000"`) o comodines de subdominio (`"*.open-meteo.com"`).
  - No se permiten URLs con ruta, protocolos ni comodines globales como `"*"`.
  - Dentro del *sandbox* del widget (`<iframe sandbox="allow-scripts">` con CSP `connect-src 'none'`), las peticiones directas `window.fetch` están bloqueadas; toda petición externa debe pasar por `halo.fetch(...)`, que valida el host contra `permissions.network` y utiliza `platform.httpFetch` manteniendo la verificación TLS/SSL activa.
- **`permissions.system`**:
  - `"metrics"`: habilita `halo.system.onMetrics(cb)`.
  - `"media"`: habilita `halo.media.getSession()` y `halo.media.control(action)`.

---

## 3. API del puente `window.halo`

Los widgets externos se ejecutan aislados dentro de `<iframe sandbox="allow-scripts">` sin `allow-same-origin`. El host `ExternalWidgetHost` inyecta `window.halo` antes de ejecutar los scripts del widget.

### Ajustes de instancia

- **`halo.getSettings(): Promise<Record<string, unknown>>`**  
  Devuelve los ajustes actuales de la instancia (con cualquier campo `secret: true` filtrado).
- **`halo.onSettingsChange(callback): () => void`**  
  Se ejecuta cada vez que el usuario modifica un ajuste en Widget Studio. Devuelve una función para cancelar la suscripción.

```js
const settings = await halo.getSettings();
const stop = halo.onSettingsChange((nextSettings) => {
  renderGreeting(nextSettings.greeting);
});
```

### Tema y variables CSS en vivo

- **`halo.theme`**  
  Objeto actualizado con los tokens activos del tema (`backgroundColor`, `accentColor`, `textColor`, `mutedColor`, `fontFamily`, `fontSizeScale`, `borderRadius`, `compactMode`, `opacity`, `blur`, etc.).
- **`halo.onThemeChange(callback): () => void`**  
  Notifica cambios de tema en tiempo real.

Además, el host sincroniza automáticamente variables CSS en `:root` y el atributo `data-halo-compact`:

- `--halo-accent`, `--halo-text`, `--halo-muted`, `--halo-bg`, `--halo-radius`, `--halo-scale`, `--halo-font`
- `:root[data-halo-compact="true"]` cuando `compactMode` está activo.

### Red segura (`permissions.network`)

- **`halo.fetch(url, init?): Promise<HaloFetchResponse>`**  
  Realiza una petición HTTP/HTTPS validando estrictamente el host contra `manifest.permissions.network`. Si el host no está autorizado, la promesa se rechaza con un error explícito.

```js
const res = await halo.fetch('https://api.open-meteo.com/v1/forecast?latitude=40.4168&longitude=-3.7038&current=temperature_2m');
const data = await res.json();
```

### Métricas y multimedia (`permissions.system`)

- **`halo.system.onMetrics(callback): () => void`** *(requiere `"metrics"`)*  
  Recibe objetos `SystemMetrics` (`cpuUsage`, `cpuCores`, `memoryPercent`, `disks`, `network`, etc.) periódicamente. Devuelve función de cancelación.
- **`halo.media.getSession(): Promise<MediaSession>`** *(requiere `"media"`)*  
  Obtiene el estado de reproducción actual (`title`, `artist`, `album`, `appName`, `isPlaying`, `hasSession`).
- **`halo.media.control(action: 'play_pause' | 'next' | 'previous'): Promise<{ ok: boolean }>`** *(requiere `"media"`)*  
  Envía comandos multimedia al sistema.

### Almacenamiento local aislado

- **`halo.storage.get(key: string): Promise<unknown>`**
- **`halo.storage.set(key: string, value: unknown): Promise<{ ok: boolean }>`**

Los datos se guardan con ámbito estricto por instancia bajo la clave `ext:<instanceId>:<key>` sin acceso al almacenamiento de otros widgets ni a `secrets.json`.

---

## 4. Empaquetar e instalar un widget

### Empaquetar desde CLI

Usa el script `scripts/pack-widget.mjs` (o el comando configurado `npm run pack:widget`):

```bash
npm run pack:widget -- examples/widgets/hello-halo
# o directamente:
node scripts/pack-widget.mjs examples/widgets/hello-halo
```

Opcionalmente indica una ruta de salida con `--out`:

```bash
node scripts/pack-widget.mjs examples/widgets/hello-halo --out dist-packs/hello-halo.halowidget
```

El script valida `manifest.json`, verifica la existencia del archivo `entry` y genera `<id>.halowidget`.

### Instalar en Halo Deck

1. Abre **Widget Studio** en Halo Deck.
2. En el pie lateral izquierdo (**Importar / Exportar**), pulsa **`.halowidget`**.
3. Selecciona tu archivo `.halowidget`:
   - En **Tauri**, se extrae en `appDataDir/widgets/<id>/` y se persiste en el registro local.
   - En **navegador**, se guarda en `localStorage` (`halo-deck-ext-widgets`).
4. El widget queda registrado automáticamente en la categoría **Externos (`.halowidget`)** y listo para usarse en el Dashboard.

---

## 5. Compartir diseños con `.halolayout` de forma segura

Los archivos **`.halolayout`** permiten compartir perfiles completos (páginas, disposición en cuadrícula, tema global, presets personalizados, overrides y CSS propio de cada widget) sin exponer secretos.

### Exportar (`exportLayout`)

- El formato generado es `halo-layout-v1` e incluye `profile`, `themePresets`, `widgets`, `externalWidgetIds` y `requiredSecrets`.
- **Seguridad garantizada:** Cualquier campo marcado con `secret: true` en `settingsSchema` (por ejemplo `apiToken` o `apiKey`) **se elimina por completo** de `widget.settings` antes de exportar.
- En su lugar, `requiredSecrets` registra únicamente metadatos descriptivos (`instanceId`, `widgetId`, `widgetName`, `fields`) sin valores.

### Importar (`importLayout`)

1. Al importar un archivo `.halolayout`, el SDK valida el esquema, resuelve colisiones de IDs en perfiles, páginas e instancias, y aplica el diseño y tema en el estado de Zustand.
2. A continuación inspecciona cada widget importado en busca de campos `secret: true`: si el almacén local (`secretsCache` / `secrets.json`) no tiene un valor guardado para `<instanceId>:<fieldKey>`, llena `missingSecretsQueue`.
3. Halo Deck muestra automáticamente el modal **Credenciales locales requeridas** (`SecretPromptModal`) para que el usuario destinatario introduzca sus propias claves de forma privada en su equipo.
