# Guía de Contribución — Halo Deck

¡Gracias por contribuir a **Halo Deck**! Antes de enviar cambios, revisa las convenciones de arquitectura, seguridad y diseño descritas en [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md).

---

## Flujo de Trabajo y Verificación

1. Crea una rama descriptiva desde `main` (por ejemplo, `feat/widget-spotify` o `fix/smtc-title`).
2. Mantén los cambios acotados y respeta las fronteras entre capas:
   - Usa siempre `platform.*` (`src/core/platform.ts`) para almacenamiento, secretos, red, métricas y ventanas.
   - **Nunca deshabilites la verificación SSL/TLS** en peticiones HTTPS.
   - **Nunca guardes tokens o contraseñas en `state.json` ni en `updateSettings(...)`**; usa `secret: true` + `getSecret` / `setSecret`.
3. Antes de abrir un Pull Request, verifica que el proyecto compile sin errores (igual que en CI):

```powershell
npm run build
npm run lint
cargo check --manifest-path src-tauri/Cargo.toml
```

---

## Cómo Añadir un Widget Integrado (`src/widgets/<id>/index.tsx`)

El registro de widgets integrados es **automático** mediante `import.meta.glob('../widgets/*/index.tsx', { eager: true })` en `src/core/registry.ts`.

1. Crea la carpeta `src/widgets/<mi-widget>/` y el archivo `src/widgets/<mi-widget>/index.tsx`.
2. Implementa el componente React usando las props `WidgetComponentProps` y exporta por defecto (`export default`) un objeto `WidgetDefinition`:

```tsx
import type { WidgetComponentProps, WidgetDefinition } from '../../core/types.ts';

function MiWidget({
  resolvedTheme,
  updateSettings,
  getSecret,
  setSecret,
}: WidgetComponentProps) {
  return (
    <div
      className="h-full w-full min-h-0 flex flex-col gap-2 overflow-y-auto"
      style={{ color: resolvedTheme.textColor }}
    >
      <span className="text-[1.1em] font-semibold">Mi Widget</span>
      <span className="text-[0.85em]" style={{ color: resolvedTheme.mutedColor }}>
        Contenido adaptable
      </span>
    </div>
  );
}

const definition: WidgetDefinition = {
  id: 'mi-widget',
  name: 'Mi Widget',
  description: 'Descripción breve del widget',
  icon: 'Activity',
  category: 'utilidades', // 'sistema' | 'productividad' | 'homelab' | 'multimedia' | 'utilidades' | 'externos'
  defaultSize: { w: 6, h: 4 }, // Escala 24 columnas (Edge 2560x720)
  minSize: { w: 4, h: 3 },
  maxSize: { w: 24, h: 8 },
  settingsSchema: [
    {
      key: 'endpoint',
      label: 'URL del servicio',
      type: 'url',
      defaultValue: 'https://ejemplo.local/api',
    },
    {
      key: 'apiToken',
      label: 'Token Bearer',
      type: 'text',
      defaultValue: '',
      secret: true, // Se almacena aislado en secrets.json
    },
  ],
  component: MiWidget,
};

export default definition;
```

### Reglas de UI y Responsividad para Widgets
- **Escalado tipográfico:** `WidgetCard` aplica `fontSize` según `resolvedTheme.fontSizeScale`. Usa unidades relativas `em` (`text-[0.85em]`, `text-[1.4em]`) para responder al deslizador de **Widget Studio**.
- **Tema:** respeta `resolvedTheme.textColor`, `resolvedTheme.mutedColor`, `resolvedTheme.accentColor` y `resolvedTheme.visibility.compactMode` (además de las variables CSS `--halo-accent`, `--halo-text`, `--halo-muted`, `--halo-bg`, `--halo-radius`, `--halo-scale`).
- **Sin alturas fijas ni `100vh`:** usa `h-full w-full min-h-0 flex flex-col` y `overflow-y-auto` en listas para funcionar tanto en cuadrículas `2560×720` / `1920×1080` como en ventanas sueltas.
- **Botones interactivos en modo edición:** añade la clase `.halo-no-drag` a controles clicables para que no disparen el arrastre de `react-grid-layout`.
- **Peticiones HTTP:** usa `await platform.httpFetch(url, options)` en lugar de `fetch` directo para evitar restricciones CORS en WebView2 y mantener la validación TLS.

---

## Cómo Crear un Widget Externo (`.halowidget`)

Si deseas distribuir un widget independiente sin modificar el código fuente de Halo Deck, puedes empaquetarlo como `.halowidget` (archivo ZIP con `manifest.json` y su punto de entrada HTML).

### 1. Estructura mínima del paquete
```text
mi-widget.halowidget (ZIP)
├── manifest.json
└── index.html
```

### 2. Ejemplo de `manifest.json`
```json
{
  "id": "mi-widget-externo",
  "name": "Mi Widget Externo",
  "version": "1.0.0",
  "description": "Widget personalizado para Halo Deck",
  "author": "tu-usuario",
  "icon": "Sparkles",
  "category": "externos",
  "defaultSize": { "w": 6, "h": 4 },
  "minSize": { "w": 4, "h": 3 },
  "maxSize": { "w": 12, "h": 8 },
  "entry": "index.html",
  "allowedHosts": ["https://api.ejemplo.com"],
  "settingsSchema": [
    {
      "key": "city",
      "label": "Ciudad",
      "type": "text",
      "defaultValue": "Caracas"
    }
  ]
}
```

### 3. Seguridad y Sandbox
- El contenido de `entry` se ejecuta en un `<iframe>` aislado con `sandbox="allow-scripts"`.
- Las comunicaciones con el host utilizan el puente `halo.*` y las peticiones externas se limitan únicamente a los orígenes listados en `allowedHosts`.
- Importa el paquete `.halowidget` desde **Widget Studio** para probarlo en vivo sobre cualquiera de los modos de vista previa.
