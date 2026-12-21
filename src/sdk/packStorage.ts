import { createElement } from 'react';
import JSZip from 'jszip';
import { isTauri, platform } from '../core/platform.ts';
import {
  getWidgetDefinition,
  registerExternalWidget,
  unregisterExternalWidget,
} from '../core/registry.ts';
import { parseRulesDocument, type RulesDocument } from '../core/rulesEngine.ts';
import type { WidgetComponentProps, WidgetDefinition, WidgetInstance } from '../core/types.ts';
import { ExternalWidgetHost } from './ExternalWidgetHost.tsx';
import {
  getLoadedPackFromCache,
  registerLoadedPackCache,
  unregisterLoadedPackCache,
} from './hostHelpers.ts';
import {
  normalizeArchivePath,
  stripSecretFieldsFromSettings,
  validateManifest,
} from './security.ts';
import type { ExternalWidgetPack } from './types.ts';

const LOCAL_WIDGETS_KEY = 'halo-deck-ext-widgets';
const TAURI_WIDGETS_STORE_KEY = 'external_widgets_v1';

const TEXT_EXTENSIONS = new Set([
  '.html',
  '.htm',
  '.css',
  '.js',
  '.mjs',
  '.cjs',
  '.json',
  '.svg',
  '.txt',
  '.md',
  '.xml',
]);

const MIME_BY_EXT: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
};

let tauriWidgetsStorePromise: Promise<import('@tauri-apps/plugin-store').LazyStore> | null = null;

async function getTauriWidgetsStore() {
  if (!tauriWidgetsStorePromise) {
    tauriWidgetsStorePromise = import('@tauri-apps/plugin-store').then(
      ({ LazyStore }) => new LazyStore('widgets.json')
    );
  }
  return tauriWidgetsStorePromise;
}

function getFileExtension(path: string): string {
  const idx = path.lastIndexOf('.');
  return idx >= 0 ? path.slice(idx).toLowerCase() : '';
}

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

function fromDataUrlToBytes(dataUrl: string): Uint8Array | null {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx < 0) return null;
  const bin = atob(dataUrl.slice(commaIdx + 1));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

async function writeUnpackedFilesToTauriAppData(pack: ExternalWidgetPack): Promise<void> {
  if (!isTauri) return;
  try {
    const [{ BaseDirectory }, fs] = await Promise.all([
      import('@tauri-apps/api/path'),
      import('@tauri-apps/plugin-fs'),
    ]);
    const rootDir = `widgets/${pack.manifest.id}`;
    await fs.mkdir(rootDir, { baseDir: BaseDirectory.AppData, recursive: true });
    await fs.writeTextFile(
      `${rootDir}/manifest.json`,
      JSON.stringify(pack.manifest, null, 2),
      { baseDir: BaseDirectory.AppData }
    );
    await fs.writeTextFile(`${rootDir}/${pack.manifest.entry}`, pack.entryHtml, {
      baseDir: BaseDirectory.AppData,
    });

    for (const [relPath, content] of Object.entries(pack.assets)) {
      const safeRel = normalizeArchivePath(relPath);
      const targetPath = `${rootDir}/${safeRel}`;
      const parentParts = targetPath.split('/').slice(0, -1);
      if (parentParts.length > 0) {
        await fs.mkdir(parentParts.join('/'), {
          baseDir: BaseDirectory.AppData,
          recursive: true,
        });
      }
      if (content.startsWith('data:') && content.includes(';base64,')) {
        const bytes = fromDataUrlToBytes(content);
        if (bytes) {
          await fs.writeFile(targetPath, bytes, { baseDir: BaseDirectory.AppData });
        }
      } else {
        await fs.writeTextFile(targetPath, content, { baseDir: BaseDirectory.AppData });
      }
    }
  } catch {
    // Fallback to LazyStore('widgets.json') when fs capability restricts mkdir/appDataDir
  }
}

async function removeUnpackedFilesFromTauriAppData(widgetId: string): Promise<void> {
  if (!isTauri) return;
  try {
    const [{ BaseDirectory }, fs] = await Promise.all([
      import('@tauri-apps/api/path'),
      import('@tauri-apps/plugin-fs'),
    ]);
    const safeId = normalizeArchivePath(widgetId);
    await fs.remove(`widgets/${safeId}`, {
      baseDir: BaseDirectory.AppData,
      recursive: true,
    });
  } catch {
    // Ignore if directory does not exist or fs scope restricts removal
  }
}

function readBrowserPacks(): ExternalWidgetPack[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(LOCAL_WIDGETS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as ExternalWidgetPack[]) : [];
  } catch {
    return [];
  }
}

function writeBrowserPacks(packs: ExternalWidgetPack[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LOCAL_WIDGETS_KEY, JSON.stringify(packs));
  } catch {
    // Ignore localStorage quota issues
  }
}

async function loadSavedPacks(): Promise<ExternalWidgetPack[]> {
  if (isTauri) {
    try {
      const store = await getTauriWidgetsStore();
      await store.reload();
      const saved = await store.get<ExternalWidgetPack[]>(TAURI_WIDGETS_STORE_KEY);
      return Array.isArray(saved) ? saved : [];
    } catch {
      return [];
    }
  }
  return readBrowserPacks();
}

async function persistPacks(packs: ExternalWidgetPack[]): Promise<void> {
  if (isTauri) {
    const store = await getTauriWidgetsStore();
    await store.set(TAURI_WIDGETS_STORE_KEY, packs);
    await store.save();
    return;
  }
  writeBrowserPacks(packs);
}

function registerPackInRegistry(pack: ExternalWidgetPack): void {
  registerLoadedPackCache(pack);
  const { manifest } = pack;

  const HostWrapper = (props: WidgetComponentProps) =>
    createElement(ExternalWidgetHost, { ...props, pack });

  const definition: WidgetDefinition = {
    id: manifest.id,
    name: manifest.name,
    description: manifest.description,
    icon: manifest.icon || 'Puzzle',
    category: manifest.category ?? 'externos',
    defaultSize: manifest.defaultSize ?? { w: 6, h: 4 },
    minSize: manifest.minSize ?? { w: 3, h: 2 },
    maxSize: manifest.maxSize ?? { w: 24, h: 12 },
    settingsSchema: manifest.settingsSchema ?? [],
    component: HostWrapper,
  };

  registerExternalWidget(definition);
}

async function extractZipBytes(input?: File | Uint8Array): Promise<Uint8Array | null> {
  if (input instanceof Uint8Array) {
    return input;
  }
  if (input && typeof (input as File).arrayBuffer === 'function') {
    const buf = await (input as File).arrayBuffer();
    return new Uint8Array(buf);
  }
  const opened = await platform.dialog.openFile({
    title: 'Instalar paquete .halowidget',
    filters: [{ name: 'Halo Widget Pack', extensions: ['halowidget', 'zip'] }],
  });
  return opened ? opened.bytes : null;
}

/**
 * Installs a `.halowidget` (ZIP) pack, validates `manifest.json` and entry HTML,
 * persists assets locally, and registers the widget in the central registry.
 */
export async function installWidgetPack(
  file?: File | Uint8Array
): Promise<ExternalWidgetPack | null> {
  const bytes = await extractZipBytes(file);
  if (!bytes) return null;

  const zip = await JSZip.loadAsync(bytes);
  const normalizedEntries = new Map<string, JSZip.JSZipObject>();

  for (const [rawName, zipObj] of Object.entries(zip.files)) {
    if (zipObj.dir) continue;
    const cleanPath = normalizeArchivePath(rawName);
    normalizedEntries.set(cleanPath, zipObj);
  }

  if (normalizedEntries.size === 0) {
    throw new Error('El archivo .halowidget está vacío.');
  }

  // Support either root manifest.json or single top-level folder/<manifest.json>
  let rootPrefix = '';
  if (!normalizedEntries.has('manifest.json')) {
    const topFolders = new Set(
      Array.from(normalizedEntries.keys())
        .map((p) => (p.includes('/') ? p.split('/')[0] : ''))
        .filter(Boolean)
    );
    if (topFolders.size === 1) {
      const candidate = Array.from(topFolders)[0];
      if (normalizedEntries.has(`${candidate}/manifest.json`)) {
        rootPrefix = `${candidate}/`;
      }
    }
  }

  const relativeFiles = new Map<string, JSZip.JSZipObject>();
  for (const [pathKey, zipObj] of normalizedEntries.entries()) {
    const rel = rootPrefix && pathKey.startsWith(rootPrefix)
      ? pathKey.slice(rootPrefix.length)
      : pathKey;
    if (!rel) continue;
    relativeFiles.set(rel, zipObj);
  }

  const manifestEntry = relativeFiles.get('manifest.json');
  if (!manifestEntry) {
    throw new Error('El paquete .halowidget no contiene manifest.json.');
  }

  let parsedManifestRaw: unknown;
  try {
    parsedManifestRaw = JSON.parse(await manifestEntry.async('string'));
  } catch {
    throw new Error('manifest.json no contiene JSON válido.');
  }

  const availableFileSet = new Set(relativeFiles.keys());
  const manifest = validateManifest(parsedManifestRaw, availableFileSet);

  const entryObj = relativeFiles.get(manifest.entry);
  if (!entryObj) {
    throw new Error(`No se encontró el archivo entry "${manifest.entry}" en el paquete.`);
  }
  const entryHtml = await entryObj.async('string');

  let rules: RulesDocument | undefined;
  const rulesEntry = relativeFiles.get('rules.json');
  if (rulesEntry) {
    try {
      const parsedRules = parseRulesDocument(await rulesEntry.async('string'));
      if (!parsedRules.error) {
        rules = parsedRules.doc;
      }
    } catch {
      // Ignore optional malformed rules.json
    }
  }

  const assets: Record<string, string> = {};
  for (const [relPath, zipObj] of relativeFiles.entries()) {
    if (relPath === 'manifest.json' || relPath === manifest.entry || relPath === 'rules.json') {
      continue;
    }
    const ext = getFileExtension(relPath);
    if (TEXT_EXTENSIONS.has(ext)) {
      assets[relPath] = await zipObj.async('string');
    } else {
      const bin = await zipObj.async('uint8array');
      const mime = MIME_BY_EXT[ext] ?? 'application/octet-stream';
      assets[relPath] = `data:${mime};base64,${toBase64(bin)}`;
    }
  }

  const pack: ExternalWidgetPack = {
    manifest,
    entryHtml,
    assets,
    rules,
    installedAt: new Date().toISOString(),
  };

  await writeUnpackedFilesToTauriAppData(pack);

  const existing = await loadSavedPacks();
  const next = [...existing.filter((p) => p.manifest.id !== manifest.id), pack];
  await persistPacks(next);

  registerPackInRegistry(pack);
  void platform.events.emitStateUpdated();
  return pack;
}

/**
 * Persists a user-created widget pack (built from scratch in Widget Studio) into local storage
 * and registers it immediately in the widget registry.
 */
export async function saveCustomWidgetPack(
  pack: ExternalWidgetPack
): Promise<ExternalWidgetPack> {
  const validated = validateManifest(pack.manifest);
  const normalized: ExternalWidgetPack = {
    ...pack,
    manifest: validated,
    isUserCreated: true,
    installedAt: new Date().toISOString(),
  };

  await writeUnpackedFilesToTauriAppData(normalized);
  const existing = await loadSavedPacks();
  const next = [...existing.filter((p) => p.manifest.id !== validated.id), normalized];
  await persistPacks(next);
  registerPackInRegistry(normalized);
  void platform.events.emitStateUpdated();
  return normalized;
}

/**
 * Exports any widget (user-created, external, or built-in instance) as a `.halowidget` ZIP package,
 * stripping all secret field values automatically.
 */
export async function exportWidgetPack(
  widgetId: string,
  instance?: WidgetInstance
): Promise<boolean> {
  const cachedPack = getLoadedPackFromCache(widgetId);
  const def = getWidgetDefinition(widgetId);
  const zip = new JSZip();

  if (cachedPack) {
    const manifestOut = {
      ...cachedPack.manifest,
      settingsSchema: cachedPack.manifest.settingsSchema.map((f) =>
        f.secret ? { ...f, defaultValue: '' } : f
      ),
    };
    zip.file('manifest.json', JSON.stringify(manifestOut, null, 2));
    zip.file(cachedPack.manifest.entry || 'index.html', cachedPack.entryHtml);
    if (cachedPack.rules) {
      zip.file('rules.json', JSON.stringify(cachedPack.rules, null, 2));
    }
    for (const [relPath, content] of Object.entries(cachedPack.assets ?? {})) {
      const safePath = normalizeArchivePath(relPath);
      if (content.startsWith('data:') && content.includes(';base64,')) {
        const bytes = fromDataUrlToBytes(content);
        if (bytes) zip.file(safePath, bytes);
      } else {
        zip.file(safePath, content);
      }
    }
  } else {
    const cleanSettings = instance
      ? stripSecretFieldsFromSettings(widgetId, instance.settings ?? {}, def?.settingsSchema)
      : {};
    const title = instance?.title || def?.name || widgetId;
    const secretFields = (def?.settingsSchema ?? []).filter((f) => f.secret).map((f) => ({
      ...f,
      defaultValue: '',
      secret: true,
    }));
    const publicSchema = (def?.settingsSchema ?? [])
      .filter((f) => !f.secret)
      .map((f) => ({
        ...f,
        defaultValue: cleanSettings[f.key] !== undefined ? cleanSettings[f.key] : f.defaultValue,
      }));

    const hosts = new Set<string>();
    for (const val of Object.values(cleanSettings)) {
      if (typeof val === 'string' && /^https?:\/\//i.test(val)) {
        try {
          hosts.add(new URL(val).host.toLowerCase());
        } catch {
          // ignore invalid URL
        }
      }
    }

    const exportManifest = {
      id: `custom-${widgetId}`,
      name: title,
      version: '1.0.0',
      description: def?.description || `Widget exportado desde Halo Deck (${title})`,
      icon: def?.icon || 'Sparkles',
      category: 'externos' as const,
      entry: 'index.html',
      defaultSize: def?.defaultSize ?? { w: 6, h: 4 },
      permissions: {
        network: Array.from(hosts),
        system: [],
      },
      settingsSchema: publicSchema,
      secretFields: secretFields.length > 0 ? secretFields : undefined,
    };

    const htmlEntry = `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <title>${title.replace(/</g, '&lt;')}</title>
  <style>
    body { font-family: var(--halo-font, system-ui); color: var(--halo-text, #E2E8F0); display:flex; flex-direction:column; gap:8px; padding:6px; }
    .title { font-size: 1.05em; font-weight: 700; color: var(--halo-accent, #38BDF8); }
    .meta { font-size: 0.8em; color: var(--halo-muted, #94A3B8); }
    pre { margin:0; padding:8px; border-radius:10px; background:rgba(255,255,255,0.04); font-size:0.75em; overflow:auto; flex:1; }
  </style>
</head>
<body>
  <div class="title">${title.replace(/</g, '&lt;')}</div>
  <div class="meta">Exportado como paquete .halowidget (sin secretos locales).</div>
  <pre id="out">Cargando configuración...</pre>
  <script>
    halo.getConfig().then(function(cfg) {
      document.getElementById('out').textContent = JSON.stringify(cfg.settings, null, 2);
    });
    halo.onUpdate(function(snap) {
      document.getElementById('out').textContent = JSON.stringify(snap.settings, null, 2);
    });
  </script>
</body>
</html>`;

    zip.file('manifest.json', JSON.stringify(exportManifest, null, 2));
    zip.file('index.html', htmlEntry);
    if (typeof cleanSettings.rulesJson === 'string' && cleanSettings.rulesJson.trim()) {
      zip.file('rules.json', cleanSettings.rulesJson);
    }
  }

  const bytes = await zip.generateAsync({
    type: 'uint8array',
    compression: 'DEFLATE',
    compressionOptions: { level: 9 },
  });

  const safeFile = (cachedPack?.manifest.id || widgetId).replace(/[^a-zA-Z0-9_-]/g, '-');
  return platform.dialog.saveBinaryFile({
    title: 'Exportar paquete .halowidget',
    defaultName: `${safeFile}.halowidget`,
    filters: [{ name: 'Halo Widget Pack', extensions: ['halowidget', 'zip'] }],
    bytes,
  });
}

/**
 * Loads all saved external widget packs and ensures they are registered in `registry.ts`.
 */
export async function listExternalWidgets(): Promise<ExternalWidgetPack[]> {
  const packs = await loadSavedPacks();
  const validPacks: ExternalWidgetPack[] = [];
  for (const pack of packs) {
    try {
      const validatedManifest = validateManifest(pack.manifest);
        const normalizedPack: ExternalWidgetPack = {
        manifest: validatedManifest,
        entryHtml: typeof pack.entryHtml === 'string' ? pack.entryHtml : '',
        assets: pack.assets && typeof pack.assets === 'object' ? pack.assets : {},
        rules: pack.rules,
        isUserCreated: Boolean(pack.isUserCreated),
        installedAt: pack.installedAt || new Date().toISOString(),
      };
      registerPackInRegistry(normalizedPack);
      validPacks.push(normalizedPack);
    } catch {
      // Skip malformed saved entries
    }
  }
  return validPacks;
}

/**
 * Hydrates persisted external widgets into the central widget registry at startup.
 */
export async function hydrateExternalWidgets(): Promise<ExternalWidgetPack[]> {
  return listExternalWidgets();
}

/**
 * Uninstalls an external widget pack from storage and unregisters it from `registry.ts`.
 */
export async function removeExternalWidget(widgetId: string): Promise<void> {
  const existing = await loadSavedPacks();
  const next = existing.filter((p) => p.manifest.id !== widgetId);
  await persistPacks(next);
  await removeUnpackedFilesFromTauriAppData(widgetId);
  unregisterLoadedPackCache(widgetId);
  unregisterExternalWidget(widgetId);
}
