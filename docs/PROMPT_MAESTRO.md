# Prompt Maestro — Halo Deck

Eres un equipo senior (Rust/Tauri, React/TS, UX) construyendo **Halo Deck**, una app de escritorio para Windows 10/11 que reemplaza a Rainmeter y emula la experiencia de la pantalla táctil **Corsair Xeneon Edge** (panel 2560×720 con widgets en cuadrícula, páginas deslizables y edición táctil) pero funcionando en cualquier monitor (incluyendo múltiples monitores 1080p) y también como widgets sueltos en el escritorio.

---

## Arquitectura de 3 Piezas

1. **Ventana "Widget Studio" independiente (`#/studio`):** Abierta desde el System Tray para gestionar widgets (activar/desactivar On/Off, asignar monitor, duplicar, eliminar, crear desde plantillas, importar/exportar) y editar el diseño global o individual en vivo con vista previa en tiempo real (2560×720, 1920×1080 y widget suelto).
2. **Widgets y Layouts declarativos en JSON:** Paquetes `.halowidget` y layouts `.halolayout` compartibles fácilmente con compañeros.
3. **Secretos aislados en `tauri-plugin-store`:** Almacenados en `secrets.json` separado del estado/repositorio; nunca se exportan en `.halolayout` y al importar un layout que requiera credenciales, Widget Studio las solicita localmente.

---

## Modos y Experiencia de Escritorio

1. **Modo Edge Dashboard:** Pantalla completa sin bordes en el monitor elegido, cuadrícula responsiva (2560×720 ultrawide y 1920×1080), múltiples páginas deslizables, perfiles guardables y modo edición (arrastrar, redimensionar, añadir y eliminar).
2. **Modo Widgets de Escritorio:** Cualquier widget puede desprenderse a su propia ventana transparente, sin bordes, fuera de la barra de tareas (`skipTaskbar`), anclada al escritorio Windows (`Progman`/`SHELLDLL_DefView` + `HWND_BOTTOM`) para **no desaparecer ni minimizarse con `Win+D`** en Windows 11, y con posición/tamaño recordados.
3. **Bandeja del Sistema e Inicio con Windows:** System Tray para abrir Dashboard, abrir Widget Studio, alternar modo edición, elegir monitor, activar inicio con Windows y salir.
4. **Rendimiento y Ligereza:** Consumo reducido (<150 MB RAM, <2% CPU en reposo) aprovechando Tauri v2 + WebView2 nativo.

---

## Personalización Visual Total (Sin Tocar Código)

- **Tema global + sobrescritura individual por widget:** colores (fondo, texto, secundario, acento, borde), opacidad (`0.1–1.0`), blur (`0–32px`), border-radius (`0–32px`), grosor de borde (`0–3px`), tipografía, escala de fuente (`0.75–1.5`), padding (`6–28px`) y toggles de sub-elementos (header, borde, sombra, footer, modo compacto).
- **Presets de temas guardables** (Halo Dark, Xeneon Cyan, Obsidian Minimal, Nord Glass, AMOLED Pure + presets propios).
- **CSS personalizado opcional por widget** inyectado de forma aislada por instancia.

---

## Widgets Incluidos

- **Reloj:** Hora/fecha en español con formato configurable.
- **Clima:** Open-Meteo + geocodificación por ciudad (Caracas por defecto, °C), sin API key.
- **Calendario:** Vista mensual interactiva resaltando el día actual.
- **Monitor del sistema:** CPU, RAM, disco, red y uptime en vivo desde Rust (`sysinfo`) con sparklines.
- **Red:** Velocidad de subida/bajada e interfaces.
- **Multimedia (SMTC + Core Audio):** Canción actual y controles play/pausa/siguiente/anterior vía Windows SMTC + barra de volumen, botón mute, botones `-10%` / `+10%` y selector de dispositivo de salida de audio (ej. Fifine SC3, Realtek, NVIDIA).
- **Notas Memos:** Compatible con Memos v26.11.3 y v0.22–v0.25 (detección automática entre `/api/memos` y `/api/v1/memos`, `PATCH ...?updateMask=content` y Bearer token aislado): fijados/recientes, checklists (`- [ ]`/`- [x]`) interactivas, crear con `Enter`, `#tags` filtrables, caché offline, indicador Sincronizado/Sin conexión, refresco cada 45 s + botón manual.
- **Homelab:** Estado en vivo desde `https://servidores.rafaelednu.duckdns.org/api/status` (Proxmox, VMs, Docker).
- **Accesos rápidos, Web embebida, Marco de fotos y Temporizador.**

---

## Seguridad y Compartición

- **Nunca deshabilitar verificación SSL/TLS** en peticiones HTTPS.
- Instaladores NSIS/MSI publicados automáticamente en GitHub Releases (`windows-latest`).
- Widgets externos `.halowidget` ejecutados en `<iframe>` aislado (`sandbox="allow-scripts"`) con puente `halo.*` limitado a los hosts declarados en `manifest.json`.
- Capas `platform.ts` con mocks para navegador y contrato `WidgetDefinition` con auto-registro.
