# Workflow obligatorio para cambios en Halo Deck

Cada vez que realices un cambio en **`D:\Proyectos\halo-deck`** (esta o cualquier otra IA), ejecuta el ciclo completo de una sola vez antes de responder al usuario.

---

## 1. Arquitectura, seguridad y codificación
- **Fronteras de capa** (ver [CONTRIBUTING.md](CONTRIBUTING.md) y [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)):
  - Usar siempre `platform.*` (`src/core/platform.ts`) para almacenamiento, secretos, red (`platform.httpFetch`), métricas y ventanas.
  - **Nunca deshabilitar la verificación SSL/TLS** en peticiones HTTPS.
  - **Nunca guardar tokens ni contraseñas en `state.json` ni en `updateSettings(...)`**; declarar `secret: true` y usar `getSecret` / `setSecret` (`secrets.json`).
  - Mantener comandos Tauri en Rust como `async` cuando interactúen con ventanas, audio, SMTC o métricas para evitar deadlocks en WebView2.
  - En widgets React: usar `h-full w-full min-h-0`, unidades relativas `em` (para respetar `fontSizeScale`), variables `resolvedTheme` y la clase `.halo-no-drag` en botones interactivos.
- **Codificación de archivos**:
  - `.ts`, `.tsx`, `.rs`, `.json`, `.md`, `.yml`, `.mjs` → **UTF-8 sin BOM**.
  - `.ps1` → **UTF-8 con BOM** (requerido por Windows PowerShell 5.1).

---

## 2. Validación técnica obligatoria (espejo de CI)
Antes de hacer commit, ejecutar exactamente los mismos checks de `.github/workflows/ci.yml`:

```powershell
npm run build
npm run lint
cargo check --manifest-path src-tauri/Cargo.toml
```

- Si se tocó un widget o flujo nativo en Rust/Windows, realizar además una prueba funcional real.

---

## 3. Verificación visual
- Revisar los cambios visuales en los modos afectados:
  - **Edge `2560×720`** (24 columnas).
  - **Monitor `1920×1080`** (12 columnas).
  - **Widget suelto** (escritorio, `Win+D`, redimensionado y menú contextual).
  - **Widget Studio (`#/studio`)**.
- Confirmar que no haya recortes, solapamientos, texto ilegible ni scroll roto.

---

## 4. Seguridad e higiene de Git
- Ejecutar `git status` y `git diff --staged` antes de cada commit.
- Confirmar que **nunca** se incluyan:
  - `secrets.json`, `state.json`, `.env*`, `*.local`
  - `*.halowidget`, `*.halolayout`
  - `desktop_*.png`, `*.log`, `node_modules/`, `dist/`, `src-tauri/target/`
  - Tokens Bearer, contraseñas o claves API en el código fuente.

---

## 5. Versionado (SemVer) y documentación
- Determinar la nueva versión según **Semantic Versioning (`X.Y.Z`)**:
  - `PATCH` (`0.2.3`): correcciones de bugs o ajustes menores.
  - `MINOR` (`0.3.0`): nuevos widgets o funciones compatibles.
  - `MAJOR` (`1.0.0`): cambios estructurales incompatibles.
- Mantener **sincronizada la versión** en los 3 archivos + `Cargo.lock`:
  1. `package.json` (`"version"`)
  2. `src-tauri/tauri.conf.json` (`"version"`)
  3. `src-tauri/Cargo.toml` (`version =`)
  4. `src-tauri/Cargo.lock` (se actualiza al ejecutar `cargo check --manifest-path src-tauri/Cargo.toml`).
- Actualizar **`CHANGELOG.md`** (formato *Keep a Changelog*: `Added`, `Changed`, `Fixed`, `Removed`).
- Actualizar `README.md` o `docs/` si cambió alguna característica, widget o requisito.

---

## 6. Commit y Push (`main`)
- Usar **Conventional Commits**: `feat(...)`, `fix(...)`, `refactor(...)`, `style(...)`, `docs(...)`, `chore(...)`, `ci(...)`.
- Confirmar rama `main` y subir cambios:
  ```powershell
  git push origin main
  ```
- Nunca sobrescribir ni incluir archivos en progreso (WIP) ajenos al cambio actual.

---

## 7. Release automatizado (GitHub Actions → NSIS + MSI)
Al hacer push de un tag `vX.Y.Z`, `.github/workflows/release.yml` ejecuta `tauri-apps/tauri-action@v0` para compilar los instaladores **NSIS** y **MSI** y publicar el GitHub Release automáticamente.

Usa el script automatizado [scripts/release.ps1](scripts/release.ps1):

```powershell
# Simulación sin modificar archivos ni crear tags
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\scripts\release.ps1 -Version "0.2.3" -Message "Resumen breve" -DryRun

# Release real + push de main y tag vX.Y.Z (dispara GitHub Actions)
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\scripts\release.ps1 -Version "0.2.3" -Message "Resumen breve" -Push
```

---

## 8. Reporte final al usuario
En tu respuesta final, incluir siempre:
1. Archivos modificados y resumen del cambio.
2. Resultado de `npm run build`, `npm run lint` y `cargo check`.
3. Resultado de la verificación visual/funcional.
4. Hash del commit, rama y estado de `git push`.
5. Tag `vX.Y.Z` (si aplica) y enlace a Actions / Releases en GitHub.
