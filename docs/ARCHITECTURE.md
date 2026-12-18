# Halo Deck — Arquitectura y Contratos para Widgets y SDK

Este documento describe los contratos públicos del núcleo de **Halo Deck** para el desarrollo paralelo de widgets integrados (`src/widgets/*`) y el SDK de compartición (`.halowidget` / `.halolayout` en `src/sdk/index.ts`).

---

## 1. Estructura de Archivos del Núcleo

- `src/core/types.ts`: Interfaces TypeScript estrictas (`WidgetDefinition`, `WidgetComponentProps`, `WidgetInstance`, `ThemeTokens`, `SettingsField`, `SystemMetrics`, `MediaSession`, `AudioState`, `MonitorInfo`).
- `src/core/theme.ts`: Presets integrados (`halo-dark`, `xeneon-cyan`, `obsidian-minimal`, `nord-glass`, `amoled-pure`), `resolveWidgetTheme`, `hexToRgba`, `buildScopedCss`.
- `src/core/registry.ts`: Auto-descubrimiento mediante `import.meta.glob('../widgets/*/index.tsx', { eager: true })` y registro dinámico para packs externos (`registerExternalWidget`, `unregisterExternalWidget`).
- `src/core/platform.ts`: Abstracción única Tauri v2 vs navegador (`isTauri`, `platform.store`, `platform.secrets`, `platform.httpFetch`, `platform.systemMetrics`, `platform.mediaSession`, `platform.mediaControl`, `platform.audio`, `platform.launchTarget`, `platform.windows`, `platform.events`, `platform.dialog`).
- `src/core/store.ts`: Estado global Zustand v5 (`useHaloStore`) persistido en `state.json` (sin secretos) y sincronizado entre ventanas (`main`, `studio`, `widget-*`) vía eventos.
- `src/app/WidgetCard.tsx`: Contenedor visual que aplica `ThemeTokens`, inyecta CSS aislado por `[data-widget-instance="<instanceId>"]` y respeta `visibility` (`showHeader`, `showBorder`, `showShadow`, `showFooter`, `compactMode`).
- `src/studio/WidgetStudio.tsx`: Ventana independiente (`#/studio`) para gestionar widgets, vista previa en vivo (`widget`, `2560x720`, `1920x1080`), diseño, ajustes y CSS propio.

---

## 2. Cómo Crear un Widget Integrado (`src/widgets/<nombre>/index.tsx`)

Cada widget debe ubicarse en `src/widgets/<id>/index.tsx` y exportar por defecto (`export default`) un objeto `WidgetDefinition`. El registro es automático.

```tsx
import type { WidgetComponentProps, WidgetDefinition } from '../../core/types.ts';

function MiWidget({
  instance,
  resolvedTheme,
  isEditMode,
  isPoppedOut,
  updateSettings,
  getSecret,
  setSecret,
  openStudio,
}: WidgetComponentProps) {
  // ...
}

const definition: WidgetDefinition = {
  id: 'mi-widget', // debe coincidir con los IDs sembrados si aplica
  name: 'Mi Widget',
  description: 'Descripción breve',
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
      defaultValue: 'https://...',
    },
    {
      key: 'apiToken',
      label: 'Token Bearer',
      type: 'text',
      defaultValue: '',
      secret: true, // Se almacena en secrets.json, nunca en state.json ni .halolayout
    },
  ],
  component: MiWidget,
};

export default definition;
```

### IDs pre-sembrados en el Dashboard inicial

Para aparecer automáticamente en las ranuras iniciales del dashboard:
- `clock` (ya implementado en `src/widgets/clock/index.tsx`)
- `weather`
- `media`
- `system-monitor`
- `memos`
- `calendar`
- `shortcuts`
- `homelab`
- `network`
- `timer`

---

## 3. Reglas de Tema, Estilo y Responsividad

- **Usa `resolvedTheme`**: Respeta `resolvedTheme.textColor`, `resolvedTheme.mutedColor`, `resolvedTheme.accentColor` y `resolvedTheme.visibility.compactMode`.
- **Variables CSS disponibles en el contenedor**:
  - `--halo-accent`, `--halo-text`, `--halo-muted`, `--halo-bg`, `--halo-radius`, `--halo-scale`
- **Escala tipográfica**: `WidgetCard` establece `fontSize` base en el contenedor según `resolvedTheme.fontSizeScale`. Usa unidades `em` (`text-[0.85em]`, `text-[1.4em]`, etc.) para escalar suavemente con el deslizador de Widget Studio.
- **No uses `100vh` ni tamaños fijos grandes**: Los widgets viven dentro de tarjetas en cuadrícula de 24 columnas (`2560×720`) o 12 columnas (`1920×1080`) y también como ventanas sueltas. Usa `h-full w-full min-h-0 flex flex-col` y `overflow-y-auto` en listas internas.
- **Botones interactivos dentro del widget**: Si un elemento es interactivo en modo edición, usa la clase `.halo-no-drag` para evitar activar el arrastre de `react-grid-layout`.

---

## 4. Acceso a Red, Sistema y Secretos (`platform.ts`)

1. **Peticiones HTTP**: Usa siempre `platform.httpFetch(url, options)`. En Tauri usa `@tauri-apps/plugin-http` manteniendo la verificación TLS/SSL activa. **Nunca deshabilitar SSL.**
2. **Secretos (`secret: true`)**:
   - Lee con `getSecret(fieldKey)` y escribe con `await setSecret(fieldKey, value)`.
   - Los secretos viven aislados en `secrets.json` (Tauri) o `halo-deck-secrets` (`localStorage` en navegador) bajo la clave `<instanceId>:<fieldKey>`.
   - Nunca guardes tokens ni contraseñas mediante `updateSettings(...)`.
3. **Métricas del sistema**: `await platform.systemMetrics()` (`SystemMetrics`).
4. **Multimedia y Audio Windows**:
   - `await platform.mediaSession()`
   - `await platform.mediaControl('play_pause' | 'next' | 'previous')`
   - `await platform.audio.getState()`, `setVolume(0..1)`, `stepVolume(delta)`, `toggleMute()`, `setDefaultDevice(deviceId)`
5. **Lanzar apps/URLs**: `await platform.launchTarget(target)`

---

## 5. Contrato del SDK (`src/sdk/index.ts`)

El módulo `src/sdk/index.ts` define:
- Tipos: `HaloWidgetManifest`, `ExternalWidgetPack`, `HaloLayoutExport`
- Funciones consumidas por `WidgetStudio.tsx`:
  - `listExternalWidgets(): Promise<ExternalWidgetPack[]>`
  - `installWidgetPack(file?: File | Uint8Array): Promise<ExternalWidgetPack | null>`
  - `removeExternalWidget(widgetId: string): Promise<void>`
  - `ExternalWidgetHost` (renderiza packs en `<iframe sandbox="allow-scripts">` con puente `halo.*` restringido a `manifest.allowedHosts`)
  - `exportLayout(profile, widgets): Promise<HaloLayoutExport>` (debe excluir cualquier campo con `secret: true`)
  - `importLayout(file?: File | string): Promise<{ profile, widgets } | null>`

Al implementar `installWidgetPack`, registra cada pack en el registro central con `registerExternalWidget(...)` de `src/core/registry.ts` para que aparezca inmediatamente en el selector de Widget Studio y se renderice en el Dashboard.
