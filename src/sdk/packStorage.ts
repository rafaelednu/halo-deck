import { createElement } from 'react';
import JSZip from 'jszip';
import { isTauri, platform } from '../core/platform.ts';
import { registerExternalWidget, unregisterExternalWidget } from '../core/registry.ts';
import type { WidgetComponentProps, WidgetDefinition } from '../core/types.ts';
import { ExternalWidgetHost } from './ExternalWidgetHost.tsx';
import {
  registerLoadedPackCache,
  unregisterLoadedPackCache,
} from './hostHelpers.ts';
import { normalizeArchivePath, validateManifest } from './security.ts';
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

  const assets: Record<string, string> = {};
  for (const [relPath, zipObj] of relativeFiles.entries()) {
    if (relPath === 'manifest.json' || relPath === manifest.entry) continue;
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
    installedAt: new Date().toISOString(),
  };

  await writeUnpackedFilesToTauriAppData(pack);

  const existing = await loadSavedPacks();
  const next = [...existing.filter((p) => p.manifest.id !== manifest.id), pack];
  await persistPacks(next);

  registerPackInRegistry(pack);
  return pack;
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
