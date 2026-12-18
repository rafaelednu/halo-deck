# Halo Deck

**Halo Deck** es una suite moderna de widgets de escritorio y dashboard táctil para **Windows 10/11**, construida con **Tauri v2 + Rust + React + TypeScript**. Nace como reemplazo ligero de Rainmeter y emula la experiencia del panel **Corsair Xeneon Edge** (cuadrícula ultrawide `2560×720` con páginas deslizables y edición en vivo), adaptándose también a monitores estándar `1920×1080` y permitiendo desprender widgets individuales al escritorio.

---

## Características Principales

### Arquitectura de 3 Piezas
1. **Ventana independiente Widget Studio (`#/studio`):** accesible desde el System Tray para activar/desactivar widgets, asignarlos a un monitor específico, duplicarlos, crearlos desde plantillas, importar/exportar configuraciones y editar el diseño global o por widget con **vista previa en tiempo real** (`2560×720`, `1920×1080` y widget suelto).
2. **Widgets y Layouts declarativos en JSON:** paquetes `.halowidget` y perfiles `.halolayout` diseñados para compartirse fácilmente.
3. **Secretos aislados en `tauri-plugin-store` (`secrets.json`):** los tokens y credenciales nunca se guardan en `state.json` ni se exportan dentro de archivos `.halolayout`.

### Experiencia en Escritorio y Personalización Total
- **Modo Edge Dashboard:** ventana sin bordes en el monitor elegido, cuadrícula responsiva (24 columnas en `2560×720` y 12 columnas en `1920×1080`), páginas deslizables, perfiles guardables y modo edición (arrastrar, redimensionar, añadir y eliminar).
- **Widgets sueltos resistentes a `Win+D`:** cualquier widget puede desprenderse en una ventana transparente sin bordes (`skipTaskbar`), anclada al nivel del escritorio de Windows (`Progman`/`SHELLDLL_DefView` + `HWND_BOTTOM`) para **no minimizarse ni desaparecer al pulsar `Win+D`**, recordando su posición y tamaño.
- **Bandeja del sistema (System Tray):** acceso rápido al Dashboard, Widget Studio, modo edición, selección de monitor, inicio automático con Windows y salida.
- **Personalización visual sin tocar código:**
  - Tema global y sobrescritura por instancia: colores (fondo, texto, secundario, acento, borde), opacidad (`0.1–1.0`), desenfoque/blur (`0–32px`), `border-radius` (`0–32px`), grosor de borde (`0–3px`), tipografía, escala de fuente (`0.75–1.5`), padding (`6–28px`) y visibilidad de sub-elementos (header, borde, sombra, footer, modo compacto).
  - Presets incluidos (`Halo Dark`, `Xeneon Cyan`, `Obsidian Minimal`, `Nord Glass`, `AMOLED Pure`) y presets propios.
  - **CSS personalizado por widget**, aislado por instancia (`[data-widget-instance="<id>"]`).

### Widgets Incluidos
- **Reloj y Calendario:** hora/fecha en español configurable y vista mensual interactiva.
- **Clima (Open-Meteo):** pronóstico y geocodificación por ciudad (Caracas por defecto, °C) sin necesidad de API key.
- **Monitor del Sistema y Red:** CPU, RAM, disco, red y uptime en tiempo real desde Rust (`sysinfo`) con sparklines e interfaces de red.
- **Multimedia (Windows SMTC + Core Audio):** canción en reproducción y controles `play/pausa`, `siguiente` y `anterior` vía SMTC, junto con barra de volumen, botón mute, saltos `-10%` / `+10%` y selector de dispositivo de salida de audio (por ejemplo, **Fifine SC3**, Realtek o NVIDIA).
- **Notas Memos:** compatible con **Memos v26.11.3** y **v0.22–v0.25** (autodetección entre `/api/memos` y `/api/v1/memos`, `PATCH ...?updateMask=content` y Bearer token aislado), checklists interactivas (`- [ ]` / `- [x]`), creación rápida con `Enter`, filtrado por `#tags`, caché offline, indicador de estado y refresco cada 45 s + botón manual.
- **Homelab:** monitoreo en vivo de Proxmox, VMs y Docker desde `https://servidores.rafaelednu.duckdns.org/api/status`.
- **Accesos rápidos, Web embebida, Marco de fotos y Temporizador.**

---

## Instalación (Usuarios y Compañeros)

1. Ve a la sección [**Releases**](../../releases) de este repositorio en GitHub.
2. Descarga el instalador para Windows de la última versión:
   - **`Halo Deck_<versión>_x64-setup.exe`** (instalador NSIS recomendado), o
   - **`Halo Deck_<versión>_x64_en-US.msi`** (paquete MSI).
3. Ejecuta el instalador y sigue el asistente. Una vez abierto, encontrarás el icono de **Halo Deck** en la bandeja del sistema (System Tray) para abrir el Dashboard o **Widget Studio**.

### Aviso de Windows SmartScreen
Al no contar todavía con un certificado de firma de código comercial, **Windows Defender SmartScreen** puede mostrar una pantalla azul de advertencia (*"Windows protegió su PC"*) al ejecutar el instalador por primera vez:

1. Haz clic en **Más información**.
2. Pulsa **Ejecutar de todas formas**.

> Todas las peticiones HTTPS del cliente mantienen la verificación SSL/TLS estricta activa; nunca se deshabilita la validación de certificados.

---

## Compartir e Importar Widgets (`.halowidget`) y Layouts (`.halolayout`)

### Exportar e importar Layouts (`.halolayout`)
- Desde **Widget Studio** puedes exportar tu disposición completa, temas y ajustes no sensibles en un archivo `.halolayout` para compartirlo con compañeros.
- **Seguridad de credenciales:** los campos marcados como secretos (`secret: true`, como tokens de Memos o API keys) **nunca se incluyen** en el `.halolayout`.
- Al importar un `.halolayout` en otro equipo, **Widget Studio** detecta los secretos requeridos y los solicita localmente para guardarlos en `secrets.json`.

### Instalar Widgets Externos (`.halowidget`)
- Importa paquetes `.halowidget` directamente desde **Widget Studio**.
- Cada widget externo se ejecuta dentro de un `<iframe>` aislado (`sandbox="allow-scripts"`) con un puente `halo.*` restringido estrictamente a los hosts declarados en su `manifest.json` (`allowedHosts`).

---

## Desarrollo Local

### Requisitos previos
- **Windows 10/11** con **Microsoft Edge WebView2** (incluido por defecto en Windows 11).
- **Node.js 22+** y **npm**.
- **Rust estable (`rustup` / `cargo`)** y **Visual Studio Build Tools** (C++ desktop workload para compilar Tauri en Windows).

### Comandos principales

```powershell
# Instalar dependencias
npm install

# Ejecutar solo el frontend en navegador (con mocks de plataforma)
npm run dev

# Ejecutar la app de escritorio Tauri en modo desarrollo
npm run tauri dev

# Empaquetar un widget externo (.halowidget) cuando el script de empaquetado esté configurado
npm run pack:widget
```

> **Nota:** Si `npm run tauri dev` no está definido como script en `package.json`, puedes lanzar el CLI de Tauri directamente con `npx tauri dev`. Para verificar compilación frontend y Rust antes de abrir un PR:
> ```powershell
> npm run build
> cargo check --manifest-path src-tauri/Cargo.toml
> ```

### Nota sobre Windows 11 Smart App Control
Si tienes **Smart App Control (SAC)** activo en modo estricto en Windows 11, los binarios compilados localmente sin firma digital (o descargados sin firma comercial) pueden ser bloqueados por el sistema operativo al ejecutarse fuera de carpetas de desarrollo o tras empaquetarse.
- Para desarrollo local, ejecuta la app mediante `npm run tauri dev` / `npx tauri dev` o desde una ubicación de confianza.
- Si Smart App Control bloquea un instalador no firmado, consulta la configuración de **Seguridad de Windows → Control de aplicaciones y navegador → Smart App Control** (ten en cuenta que desactivarlo en Windows 11 es una decisión del equipo que requiere reinstalación para volver a activarlo).

---

## Contribuir y Licencia

- Consulta [CONTRIBUTING.md](./CONTRIBUTING.md) para conocer la estructura del código, cómo crear nuevos widgets integrados en `src/widgets/` o cómo empaquetar un `.halowidget`.
- Distribuido bajo la licencia [MIT](./LICENSE).
