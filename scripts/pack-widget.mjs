#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import JSZip from 'jszip';

const IGNORED_NAMES = new Set(['.git', 'node_modules', '.DS_Store', 'Thumbs.db']);

function fail(message) {
  console.error(`[pack-widget] Error: ${message}`);
  process.exit(1);
}

function normalizeRelPath(relPath) {
  const normalized = relPath.replace(/\\/g, '/').trim();
  if (!normalized || normalized.startsWith('/') || /^[a-zA-Z]:/.test(normalized)) {
    throw new Error(`Ruta inválida en manifest o carpeta: "${relPath}"`);
  }
  const parts = normalized.split('/');
  const out = [];
  for (const part of parts) {
    if (!part || part === '.') continue;
    if (part === '..') {
      throw new Error(`Path traversal ("..") no permitido: "${relPath}"`);
    }
    out.push(part);
  }
  if (out.length === 0) {
    throw new Error(`Ruta vacía: "${relPath}"`);
  }
  return out.join('/');
}

function validateManifestData(manifest, filesSet) {
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) {
    throw new Error('manifest.json debe ser un objeto JSON.');
  }

  if (typeof manifest.id !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/.test(manifest.id.trim())) {
    throw new Error('manifest.json: "id" es obligatorio y solo admite letras, números, "-" y "_".');
  }
  if (typeof manifest.name !== 'string' || !manifest.name.trim()) {
    throw new Error('manifest.json: "name" es obligatorio.');
  }
  if (typeof manifest.version !== 'string' || !manifest.version.trim()) {
    throw new Error('manifest.json: "version" es obligatorio.');
  }
  if (typeof manifest.description !== 'string' || !manifest.description.trim()) {
    throw new Error('manifest.json: "description" es obligatorio.');
  }
  if (typeof manifest.entry !== 'string' || !manifest.entry.trim()) {
    throw new Error('manifest.json: "entry" es obligatorio (ej. "index.html").');
  }

  const normalizedEntry = normalizeRelPath(manifest.entry);
  if (!/\.html?$/i.test(normalizedEntry)) {
    throw new Error(`manifest.json: "entry" debe apuntar a un archivo HTML ("${normalizedEntry}").`);
  }
  if (!filesSet.has(normalizedEntry)) {
    throw new Error(`No existe el archivo entry "${normalizedEntry}" dentro de la carpeta del widget.`);
  }

  if (manifest.defaultSize !== undefined) {
    const w = Number(manifest.defaultSize?.w);
    const h = Number(manifest.defaultSize?.h);
    if (!Number.isFinite(w) || !Number.isFinite(h) || w < 1 || h < 1) {
      throw new Error('manifest.json: "defaultSize" debe tener { w >= 1, h >= 1 }.');
    }
  }

  if (manifest.permissions !== undefined) {
    if (!manifest.permissions || typeof manifest.permissions !== 'object' || Array.isArray(manifest.permissions)) {
      throw new Error('manifest.json: "permissions" debe ser un objeto.');
    }
    if (manifest.permissions.network !== undefined) {
      if (!Array.isArray(manifest.permissions.network)) {
        throw new Error('manifest.json: "permissions.network" debe ser un arreglo.');
      }
      for (const host of manifest.permissions.network) {
        if (typeof host !== 'string' || !host.trim() || host.trim() === '*') {
          throw new Error(`manifest.json: host inválido en permissions.network: "${String(host)}"`);
        }
        if (host.includes('://') || host.includes('/')) {
          throw new Error(`manifest.json: usa solo el hostname en permissions.network ("${host}").`);
        }
      }
    }
    if (manifest.permissions.system !== undefined && !Array.isArray(manifest.permissions.system)) {
      throw new Error('manifest.json: "permissions.system" debe ser un arreglo.');
    }
  }

  if (manifest.settingsSchema !== undefined && !Array.isArray(manifest.settingsSchema)) {
    throw new Error('manifest.json: "settingsSchema" debe ser un arreglo.');
  }

  return manifest.id.trim();
}

async function collectFiles(rootDir, currentDir = rootDir) {
  const entries = await fs.readdir(currentDir, { withFileTypes: true });
  const collected = [];

  for (const entry of entries) {
    if (IGNORED_NAMES.has(entry.name) || entry.name.endsWith('.halowidget')) {
      continue;
    }
    const fullPath = path.join(currentDir, entry.name);
    if (entry.isDirectory()) {
      const nested = await collectFiles(rootDir, fullPath);
      collected.push(...nested);
    } else if (entry.isFile()) {
      const rel = normalizeRelPath(path.relative(rootDir, fullPath));
      collected.push({ fullPath, rel });
    }
  }

  return collected;
}

function parseArgs(argv) {
  let folderArg = null;
  let outArg = null;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--out' || arg === '-o') {
      outArg = argv[++i] ?? null;
    } else if (arg === '--help' || arg === '-h') {
      console.log('Uso: node scripts/pack-widget.mjs <carpeta-widget> [--out archivo.halowidget]');
      process.exit(0);
    } else if (!folderArg) {
      folderArg = arg;
    } else if (!outArg) {
      outArg = arg;
    }
  }

  return { folderArg, outArg };
}

async function main() {
  const { folderArg, outArg } = parseArgs(process.argv.slice(2));
  if (!folderArg) {
    fail('Debes indicar la carpeta del widget. Ej: node scripts/pack-widget.mjs examples/widgets/hello-halo');
  }

  const folderPath = path.resolve(process.cwd(), folderArg);
  let stat;
  try {
    stat = await fs.stat(folderPath);
  } catch {
    fail(`La carpeta "${folderArg}" no existe.`);
  }
  if (!stat.isDirectory()) {
    fail(`"${folderArg}" no es un directorio.`);
  }

  const files = await collectFiles(folderPath);
  const filesSet = new Set(files.map((f) => f.rel));

  if (!filesSet.has('manifest.json')) {
    fail(`Falta "manifest.json" en "${folderArg}".`);
  }

  const manifestRawText = await fs.readFile(path.join(folderPath, 'manifest.json'), 'utf8');
  let manifestJson;
  try {
    manifestJson = JSON.parse(manifestRawText);
  } catch {
    fail('manifest.json no contiene JSON válido.');
  }

  let widgetId;
  try {
    widgetId = validateManifestData(manifestJson, filesSet);
  } catch (err) {
    fail(err instanceof Error ? err.message : String(err));
  }

  const zip = new JSZip();
  for (const file of files) {
    const data = await fs.readFile(file.fullPath);
    zip.file(file.rel, data);
  }

  const archiveBuffer = await zip.generateAsync({
    type: 'nodebuffer',
    compression: 'DEFLATE',
    compressionOptions: { level: 9 },
  });

  const baseName = widgetId || path.basename(folderPath);
  let outFilePath;
  if (outArg) {
    const resolvedOut = path.resolve(process.cwd(), outArg);
    if (resolvedOut.endsWith('.halowidget') || resolvedOut.endsWith('.zip')) {
      outFilePath = resolvedOut;
    } else {
      outFilePath = path.join(resolvedOut, `${baseName}.halowidget`);
    }
  } else {
    outFilePath = path.resolve(process.cwd(), `${baseName}.halowidget`);
  }

  await fs.mkdir(path.dirname(outFilePath), { recursive: true });
  await fs.writeFile(outFilePath, archiveBuffer);

  const kb = (archiveBuffer.byteLength / 1024).toFixed(2);
  console.log(
    `[pack-widget] Empaquetado "${manifestJson.name}" (${widgetId} v${manifestJson.version}) -> ${path.relative(process.cwd(), outFilePath)} (${files.length} archivos, ${kb} KB)`
  );
}

main().catch((err) => {
  fail(err instanceof Error ? err.message : String(err));
});
