# Changelog

Todos los cambios notables en **Halo Deck** se documentan en este archivo.
El formato sigue [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/) y este proyecto usa [Semantic Versioning](https://semver.org/lang/es/).

## [Unreleased]

## [0.8.4] - 2026-12-23

### Added
- **Discord (categorías y orden real de canales):** lectura de categorías de servidor (`type: 4`), `parent_id` y `position` en `src-tauri/src/discord.rs` para agrupar y ordenar los canales de texto y voz exactamente como en Discord Desktop, con encabezados de categoría colapsables en el widget y sin scrollbars horizontales en las columnas laterales.

## [0.8.3] - 2026-12-23

### Fixed
- **Discord (iconos de servidores):** `build_guild_icon_url` y `build_avatar_url` en `src-tauri/src/discord.rs` ahora respetan las URLs completas (`https://cdn.discordapp.com/...`) que devuelve Discord RPC `GET_GUILDS` en lugar de envolverlas dos veces, y el frontend incluye fallback automático a iniciales (`onError`).
- **Discord (latencia de voz y seguimiento de canal):** caché de 10 s para lista de servidores/canales + sondeo rápido adaptativo de `350 ms` cuando estás en llamada (reduciendo la latencia de los aros verdes `SPEAKING_START/STOP` de 3 s a ~0.35 s) y seguimiento automático del servidor al unirte o cambiar de canal de voz desde Discord Desktop.

### Added
- **Discord (botón de modo compacto "Solo voz"):** botón rápido en el header del widget para ocultar/mostrar la barra de servidores y canales en 1 clic y usarlo como panel de control directo de tu sesión de voz actual.

## [0.8.2] - 2026-12-23

### Added
- **Instancia única (`tauri-plugin-single-instance`):** si Halo Deck ya está en ejecución e intentas abrirlo nuevamente, el segundo proceso se bloquea automáticamente y se trae al frente la ventana activa de la instancia existente (Widget Studio o ventana principal).

## [0.8.1] - 2026-12-23

### Fixed
- **Escritura en campos secretos de Widget Studio (`Client ID`, `Client Secret`, tokens):** corregida la suscripción reactiva a `secretsCache` en `WidgetStudio.tsx` y `WidgetCard.tsx`, y actualización síncrona en memoria en `setSecretValue` (`store.ts`) con guardado en disco con *debounce* (150 ms) para evitar pérdida de caracteres al teclear o pegar.
- **Discord Widget:** añadido *debounce* (500 ms) y longitud mínima antes de intentar reconexión IPC automática mientras se escribe el `Client ID`.

## [0.8.0] - 2026-12-23

### Added
- **Autorización OAuth2 en 1 clic para el widget Discord (`discord_authorize`):** nuevo comando nativo Rust en `src-tauri/src/discord.rs` que lanza el diálogo nativo `AUTHORIZE` de Discord Desktop por IPC local (`scopes: rpc, rpc.voice.read, rpc.voice.write`), intercambia el código por `access_token` vía HTTPS TLS estricto contra `https://discord.com/api/oauth2/token`, autentica la sesión IPC y guarda el token automáticamente en `secrets.json` (nunca en `state.json` ni `.halolayout`).
- **Guía interactiva de configuración (3 pasos) en el widget Discord:** acceso directo al Discord Developer Portal, verificación visual de `Client ID` y `Client Secret` configurados en `secrets.json`, campo `Redirect URI OAuth2` (`http://127.0.0.1`) y botón **"Autorizar con Discord"** con soporte de vista previa en navegador.

## [0.7.0] - 2026-12-23

### Added
- **LoL Companion multi-modo (todos los modos de League of Legends):** detección automática de `Grieta del Invocador` (`CLASSIC` / `SWIFTPLAY` / `ULTBOOK`), `ARAM` y `ARAM Caos` (`KIWI`), `Arena` (`CHERRY`), `URF` / `ARURF`, `Uno para Todos` y `Frenesí en el Nexo`, con badge de modo en el header.
- **Panel de Equipo Enemigo en vivo (`EQUIPO ENEMIGO (5)`):** muestra los campeones rivales con retrato, KDA, mini-iconos de sus ítems y etiquetas automáticas de amenaza (`FED`, `CURA`, `ARM`, `AP`, `CC`), configurable en **Widget Studio** (`showEnemyTeam`).
- **Build y objetivos adaptados al modo:** en ARAM / ARAM Caos reemplaza ítems no disponibles (`Ángel Guardián` → `Baile de la Muerte`), usa iniciales de Guardián, adapta los consejos a 5v5 y cambia Dragón/Barón por **Reliquias de Vida** y **Oro para resetear**. En modo Demo permite cambiar tanto el modo de juego como el escenario enemigo.

## [0.6.2] - 2026-12-22

### Fixed
- **LoL Companion (Live Client Data API):** añadido comando nativo Rust `lol_live_game_data` con el certificado raíz oficial de Riot Games (`src-tauri/src/riotgames.pem`) vía `reqwest::Client::builder().add_root_certificate(...)` restringido a `https://127.0.0.1:2999` / `https://localhost:2999`, permitiendo leer partidas reales de League of Legends manteniendo la verificación TLS estricta activa.
- Alias de iconos Data Dragon para campeones con apóstrofes o nombres compuestos (`Kha'Zix`, `Kai'Sa`, `Wukong`, `Dr. Mundo`, `K'Sante`, etc.).

## [0.6.1] - 2026-12-20

### Added
- Migración automática única al iniciar para incorporar **Discord**, **LoL Companion**, **Marco de Fotos** y **Panel Web Embebido** a la lista de **Widget Studio** en instalaciones actualizadas desde versiones anteriores (desactivados por defecto hasta que los enciendas, y sin reaparecer si los eliminas).

### Changed
- El modal **`+ Añadir Widget`** abre por defecto en **Plantillas registradas** para acceder al catálogo completo de inmediato.

## [0.6.0] - 2026-12-20

### Added
- **Flujo `+ Añadir Widget` de 3 caminos en Widget Studio (`AddWidgetModal`):**
  - **Desde cero (Personalizado):** creador integrado para **Tarjeta API / JSON + Reglas** (sin código), **Widget libre (HTML / CSS / JS)** en iframe sandbox con `window.halo.*`, y **Contenedor en blanco**, con nombre, categoría, icono, tamaño inicial y permisos de hosts.
  - **Plantillas registradas:** catálogo completo con buscador y nuevas plantillas base editables (`api-rules-card` y `blank-canvas`).
  - **Importar `.halowidget`:** importación directa y gestión de paquetes locales instalados.
- **Motor declarativo genérico de reglas (`src/core/rulesEngine.ts`):** soporte para `eq`, `neq`, `gt`, `lt`, `includes`, `anyMatch`, `allMatch` sobre cualquier JSON por dot-path, con **editor dual en Widget Studio** (pestaña **Reglas**: modo **Visual Si / Entonces** + **Editor JSON** con validación en vivo).
- **SDK `.halowidget` abierto y exportación:** soporte para `secretFields` en `manifest.json` (aislados automáticamente en `secrets.json`), `rules.json` opcional dentro del paquete, puente `window.halo` ampliado (`getConfig`, `getRules`, `onUpdate`, `fetch`, `storage`) y botón **Exportar `.halowidget`** para cualquier widget sin exponer secretos.

## [0.5.0] - 2026-12-20

### Added
- **Widget LoL Companion + Motor Situacional Dinámico:** integración con la Live Client Data API (`127.0.0.1:2999/liveclientdata/allgamedata`) leyendo `allPlayers` (campeones enemigos, KDA e ítems comprados).
- Recomendaciones automáticas en vivo para **Botas** y **1–2 ítems situacionales** según 5 reglas locales (alta curación/corta-curas por rol AD/AP/Tanque, 2+ enemigos con armadura/penetración, predominio AP o mago fed/RM, alto CC enemigo y asesinos enemigos con ventaja/Ángel Guardián o Zhonya).
- Etiquetas breves de motivo y tooltips detallados debajo de cada ítem dinámico, más badge visual **`NUEVO`** cuando una recomendación cambia durante la partida.
- Reglas editables en `src/widgets/lol-companion/rules.json` y desde **Widget Studio** (`rulesJson`), además de modo simulación con escenarios interactivos en `src/core/platform.ts`.

## [0.4.0] - 2026-12-20

### Added
- **Widget Discord (IPC/RPC local):** nuevo widget glassmorphism de 2 columnas + header y footer para controlar Discord Desktop en tiempo real (`discord_connect`, `discord_get_state`, `discord_select_guild`, `discord_set_mute`, `discord_set_deafen`, `discord_select_voice_channel`, `discord_set_user_volume`, `discord_set_user_mute`).
- Tira vertical de servidores, lista de canales de texto/voz, participantes del canal de voz con anillo verde al hablar (`#34D399`), sliders de volumen individual (`0%–200%`), silencio por usuario y controles propios (mute, deafen, desconectar y acceso a ajustes).
- Credenciales locales (`clientId` y `accessToken`) aisladas en `secrets.json`, mocks interactivos en `src/core/platform.ts` para vista previa en navegador y toggles en **Widget Studio** para ocultar/mostrar servidores, canales o sliders de volumen.

### Fixed
- **Widget Studio:** la vista previa individual ahora respeta el ancho/alto disponible del panel central para evitar recortes en ventanas medianas.

## [0.3.0] - 2026-12-20

### Added
- **Widget Studio:** copiar y pegar características de estilo (colores, opacidad, blur, bordes, tipografía, escala, padding, visibilidad y CSS propio) entre widgets, al Tema Global o a todos los widgets con un clic, incluyendo botón rápido de pegado en la lista lateral.
- `AGENTS.md`: workflow obligatorio para cambios, validaciones CI, higiene de secretos y releases (compatible con cualquier IA).
- `CHANGELOG.md`: historial estructurado basado en los tags reales del repositorio.
- `scripts/release.ps1`: automatización de versionado sincronizado (`package.json`, `tauri.conf.json`, `Cargo.toml`, `Cargo.lock`), checks de CI, commit, tag anotado `vX.Y.Z` y push para disparar GitHub Actions.
- Reglas adicionales en `.gitignore` (`secrets.json`, `state.json`, `*.halolayout`, `desktop_*.png`).

### Fixed
- **Multimedia & Audio (SMTC):** resolución del nombre amigable de la app desde Windows Shell (`shell:AppsFolder`) para AUMIDs con GUID (Edge/YouTube/PWAs), filtrado de GUIDs crudos y límite de ancho en la píldora de app para no recortar el título.

## [0.2.2] - 2026-12-18

### Added
- Eliminación de widgets con clic derecho.
- Redimensionado desde los 8 bordes en ventanas de widgets sueltos.
- Carátula de álbum (album art) en vivo desde Windows SMTC (Spotify).

### Changed
- Layouts responsivos pulidos para los widgets de Reloj y Multimedia.

## [0.2.1] - 2026-12-18

### Fixed
- Deadlock en Windows WebView2 dentro de Widget Studio y ventanas de widgets sueltos al convertir comandos Tauri de ventanas, multimedia, audio y métricas a `async`.

## [0.2.0] - 2026-12-18

### Added
- Ventanas de escritorio independientes para widgets con control de orden Z (`Z-order`) y bloqueo de posición.
- Actualizador automático integrado dentro de la aplicación (in-app auto-updater).

### Fixed
- Ventana en blanco en Widget Studio (`#/studio`).

## [0.1.1] - 2026-12-18

### Fixed
- Bloqueo al iniciar la aplicación cuando no existe `secrets.json`.
- Alineación de versiones de plugins Rust de Tauri con sus paquetes npm y adición del script `tauri` en `package.json`.

## [0.1.0] - 2026-12-18

### Added
- Estructura inicial de **Halo Deck** (`Tauri v2 + Rust + React + TypeScript`).
- **Widget Studio**, motor de temas global y por instancia, CSS aislado, soporte audio/SMTC y anclaje resistente a `Win+D`.
- Widgets integrados (Reloj, Calendario, Clima Open-Meteo, Sistema y Red, Multimedia, Notas Memos, Homelab, Accesos, Web, Marco de fotos, Temporizador).
- SDK y empaquetado de widgets compartibles (`.halowidget`, `scripts/pack-widget.mjs`).
- Pipelines de GitHub Actions: `ci.yml` y `release.yml` (NSIS y MSI en Windows).
