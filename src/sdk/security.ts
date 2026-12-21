import { getWidgetDefinition } from '../core/registry.ts';
import type { SettingsField, WidgetCategory } from '../core/types.ts';
import type { HaloWidgetManifest } from './types.ts';

const VALID_CATEGORIES = new Set<WidgetCategory>([
  'sistema',
  'productividad',
  'homelab',
  'multimedia',
  'utilidades',
  'externos',
]);

const VALID_FIELD_TYPES = new Set<SettingsField['type']>([
  'text',
  'number',
  'boolean',
  'select',
  'color',
  'url',
]);

/**
 * Normalizes a relative archive path and rejects any path traversal or unsafe path forms.
 */
export function normalizeArchivePath(rawPath: string): string {
  if (typeof rawPath !== 'string') {
    throw new Error('Ruta de archivo inválida en el paquete.');
  }
  if (rawPath.includes('\0')) {
    throw new Error(`Ruta inválida con carácter nulo: "${rawPath}"`);
  }
  const slashNormalized = rawPath.replace(/\\/g, '/').trim();
  if (!slashNormalized) {
    throw new Error('Ruta de archivo vacía en el paquete.');
  }
  if (slashNormalized.startsWith('/') || /^[a-zA-Z]:/.test(slashNormalized)) {
    throw new Error(`Ruta absoluta prohibida en el paquete: "${rawPath}"`);
  }

  const segments = slashNormalized.split('/');
  const cleaned: string[] = [];
  for (const seg of segments) {
    if (!seg || seg === '.') continue;
    if (seg === '..') {
      throw new Error(`Path traversal ("..") no permitido en el paquete: "${rawPath}"`);
    }
    cleaned.push(seg);
  }

  if (cleaned.length === 0) {
    throw new Error(`Ruta inválida en el paquete: "${rawPath}"`);
  }
  return cleaned.join('/');
}

/**
 * Resolves a relative asset reference (e.g. "./style.css" or "assets/app.js") against the entry directory.
 */
export function resolvePackAssetPath(entryPath: string, refPath: string): string | null {
  const trimmed = refPath.trim();
  if (!trimmed || /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed) || trimmed.startsWith('//')) {
    return null;
  }
  if (trimmed.startsWith('/')) {
    return null;
  }
  const entryDirParts = entryPath.split('/').slice(0, -1);
  const refParts = trimmed.replace(/\\/g, '/').split('?')[0].split('#')[0].split('/');
  const combined = [...entryDirParts];
  for (const part of refParts) {
    if (!part || part === '.') continue;
    if (part === '..') {
      if (combined.length === 0) return null;
      combined.pop();
      continue;
    }
    combined.push(part);
  }
  return combined.length > 0 ? combined.join('/') : null;
}

function validateSizePair(
  raw: unknown,
  fieldName: string
): { w: number; h: number } {
  if (!raw || typeof raw !== 'object') {
    throw new Error(`manifest.json: "${fieldName}" debe ser un objeto { w, h }.`);
  }
  const obj = raw as Record<string, unknown>;
  const w = Number(obj.w);
  const h = Number(obj.h);
  if (!Number.isFinite(w) || !Number.isFinite(h) || w < 1 || h < 1) {
    throw new Error(`manifest.json: "${fieldName}" requiere dimensiones válidas (w >= 1, h >= 1).`);
  }
  return {
    w: Math.max(1, Math.min(24, Math.round(w))),
    h: Math.max(1, Math.min(12, Math.round(h))),
  };
}

function validateSettingsSchema(raw: unknown): SettingsField[] {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) {
    throw new Error('manifest.json: "settingsSchema" debe ser un arreglo.');
  }
  return raw.map((item, idx) => {
    if (!item || typeof item !== 'object') {
      throw new Error(`manifest.json: settingsSchema[${idx}] debe ser un objeto.`);
    }
    const f = item as Record<string, unknown>;
    if (typeof f.key !== 'string' || !f.key.trim()) {
      throw new Error(`manifest.json: settingsSchema[${idx}].key es obligatorio.`);
    }
    if (typeof f.label !== 'string' || !f.label.trim()) {
      throw new Error(`manifest.json: settingsSchema[${idx}].label es obligatorio.`);
    }
    const type = typeof f.type === 'string' ? (f.type as SettingsField['type']) : 'text';
    if (!VALID_FIELD_TYPES.has(type)) {
      throw new Error(`manifest.json: tipo de ajuste no soportado "${String(f.type)}".`);
    }
    return {
      key: f.key.trim(),
      label: f.label.trim(),
      type,
      defaultValue: f.defaultValue ?? '',
      placeholder: typeof f.placeholder === 'string' ? f.placeholder : undefined,
      description: typeof f.description === 'string' ? f.description : undefined,
      options: Array.isArray(f.options)
        ? f.options
            .filter(
              (o): o is { label: string; value: string } =>
                Boolean(o) &&
                typeof (o as { label?: unknown }).label === 'string' &&
                typeof (o as { value?: unknown }).value === 'string'
            )
            .map((o) => ({ label: o.label, value: o.value }))
        : undefined,
      min: typeof f.min === 'number' ? f.min : undefined,
      max: typeof f.max === 'number' ? f.max : undefined,
      step: typeof f.step === 'number' ? f.step : undefined,
      secret: Boolean(f.secret),
    };
  });
}

function validateNetworkHostPattern(rawPattern: string): string {
  const pattern = rawPattern.trim().toLowerCase();
  if (!pattern || pattern === '*' || pattern === '*.*') {
    throw new Error(
      `manifest.json: patrón de red demasiado permisivo o vacío "${rawPattern}". Usa host exacto o "*.dominio.com".`
    );
  }
  if (pattern.includes('://') || pattern.includes('/') || /\s/.test(pattern)) {
    throw new Error(
      `manifest.json: permissions.network debe contener solo hostnames (no URLs ni rutas): "${rawPattern}".`
    );
  }
  if (pattern.startsWith('*.')) {
    const base = pattern.slice(2);
    if (!base || !base.includes('.') || base.startsWith('.')) {
      throw new Error(`manifest.json: comodín de red inválido "${rawPattern}".`);
    }
  }
  return pattern;
}

export function validateManifest(
  raw: unknown,
  availableFiles?: Set<string>
): HaloWidgetManifest {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('manifest.json debe ser un objeto JSON válido.');
  }
  const obj = raw as Record<string, unknown>;

  if (typeof obj.id !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/.test(obj.id.trim())) {
    throw new Error(
      'manifest.json: "id" es obligatorio y solo puede contener letras, números, "-" y "_".'
    );
  }
  const id = obj.id.trim();

  if (typeof obj.name !== 'string' || !obj.name.trim()) {
    throw new Error('manifest.json: "name" es obligatorio.');
  }
  if (typeof obj.version !== 'string' || !obj.version.trim()) {
    throw new Error('manifest.json: "version" es obligatorio.');
  }
  if (typeof obj.description !== 'string' || !obj.description.trim()) {
    throw new Error('manifest.json: "description" es obligatorio.');
  }
  if (obj.author !== undefined && typeof obj.author !== 'string') {
    throw new Error('manifest.json: "author" debe ser texto.');
  }

  if (typeof obj.entry !== 'string' || !obj.entry.trim()) {
    throw new Error('manifest.json: "entry" es obligatorio (ej. "index.html").');
  }
  const normalizedEntry = normalizeArchivePath(obj.entry);
  if (!/\.html?$/i.test(normalizedEntry)) {
    throw new Error(`manifest.json: "entry" debe apuntar a un archivo HTML ("${normalizedEntry}").`);
  }
  if (availableFiles && !availableFiles.has(normalizedEntry)) {
    throw new Error(`El archivo entry "${normalizedEntry}" no existe dentro del paquete .halowidget.`);
  }

  const defaultSize =
    obj.defaultSize !== undefined
      ? validateSizePair(obj.defaultSize, 'defaultSize')
      : { w: 6, h: 4 };
  const minSize = obj.minSize !== undefined ? validateSizePair(obj.minSize, 'minSize') : undefined;
  const maxSize = obj.maxSize !== undefined ? validateSizePair(obj.maxSize, 'maxSize') : undefined;

  const networkHosts = new Set<string>();
  const systemPerms = new Set<string>();

  if (obj.permissions !== undefined) {
    if (!obj.permissions || typeof obj.permissions !== 'object' || Array.isArray(obj.permissions)) {
      throw new Error('manifest.json: "permissions" debe ser un objeto.');
    }
    const perms = obj.permissions as Record<string, unknown>;
    if (perms.network !== undefined) {
      if (!Array.isArray(perms.network)) {
        throw new Error('manifest.json: "permissions.network" debe ser un arreglo de hosts.');
      }
      for (const h of perms.network) {
        if (typeof h !== 'string') {
          throw new Error('manifest.json: cada entrada en "permissions.network" debe ser texto.');
        }
        networkHosts.add(validateNetworkHostPattern(h));
      }
    }
    if (perms.system !== undefined) {
      if (!Array.isArray(perms.system)) {
        throw new Error('manifest.json: "permissions.system" debe ser un arreglo.');
      }
      for (const s of perms.system) {
        if (typeof s !== 'string' || !s.trim()) {
          throw new Error('manifest.json: cada entrada en "permissions.system" debe ser texto.');
        }
        systemPerms.add(s.trim().toLowerCase());
      }
    }
  }

  if (obj.allowedHosts !== undefined) {
    if (!Array.isArray(obj.allowedHosts)) {
      throw new Error('manifest.json: "allowedHosts" debe ser un arreglo.');
    }
    for (const h of obj.allowedHosts) {
      if (typeof h === 'string' && h.trim()) {
        networkHosts.add(validateNetworkHostPattern(h));
      }
    }
  }

  const category: WidgetCategory =
    typeof obj.category === 'string' && VALID_CATEGORIES.has(obj.category as WidgetCategory)
      ? (obj.category as WidgetCategory)
      : 'externos';

  const baseSettings = validateSettingsSchema(obj.settingsSchema);
  const rawSecretFields = validateSettingsSchema(obj.secretFields).map((f) => ({
    ...f,
    secret: true,
  }));
  const seenKeys = new Set(baseSettings.map((f) => f.key));
  const mergedSchema: SettingsField[] = [...baseSettings];
  for (const sf of rawSecretFields) {
    if (!seenKeys.has(sf.key)) {
      seenKeys.add(sf.key);
      mergedSchema.push(sf);
    }
  }

  return {
    id,
    name: obj.name.trim(),
    version: obj.version.trim(),
    description: obj.description.trim(),
    author: typeof obj.author === 'string' ? obj.author.trim() : undefined,
    icon: typeof obj.icon === 'string' ? obj.icon.trim() : 'Puzzle',
    category,
    defaultSize,
    minSize,
    maxSize,
    entry: normalizedEntry,
    permissions: {
      network: Array.from(networkHosts),
      system: Array.from(systemPerms),
    },
    allowedHosts: Array.from(networkHosts),
    settingsSchema: mergedSchema,
    secretFields: rawSecretFields.length > 0 ? rawSecretFields : undefined,
  };
}

/**
 * Strictly validates an outgoing URL against manifest.permissions.network.
 */
export function isUrlAllowedForNetwork(
  rawUrl: string,
  allowedPatterns: string[]
): { allowed: boolean; normalizedUrl?: string; reason?: string } {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { allowed: false, reason: `URL inválida: "${rawUrl}"` };
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return {
      allowed: false,
      reason: `Protocolo no permitido "${parsed.protocol}". Solo se permite HTTP/HTTPS.`,
    };
  }

  if (!allowedPatterns || allowedPatterns.length === 0) {
    return {
      allowed: false,
      reason: `El widget no tiene hosts declarados en permissions.network (bloqueado: ${parsed.hostname}).`,
    };
  }

  const hostname = parsed.hostname.toLowerCase();
  const hostWithPort = parsed.host.toLowerCase();

  for (const rawPattern of allowedPatterns) {
    const pattern = rawPattern.trim().toLowerCase();
    if (!pattern || pattern === '*') continue;

    if (pattern.startsWith('*.')) {
      const base = pattern.slice(2);
      if (base && base.includes('.') && hostname.endsWith(`.${base}`)) {
        return { allowed: true, normalizedUrl: parsed.toString() };
      }
      continue;
    }

    if (pattern.includes(':')) {
      if (hostWithPort === pattern) {
        return { allowed: true, normalizedUrl: parsed.toString() };
      }
      continue;
    }

    if (hostname === pattern) {
      return { allowed: true, normalizedUrl: parsed.toString() };
    }
  }

  return {
    allowed: false,
    reason: `Host "${parsed.hostname}" no autorizado por manifest.permissions.network.`,
  };
}

export function getAllowedNetworkHosts(manifest: HaloWidgetManifest): string[] {
  const combined = new Set<string>();
  for (const h of manifest.permissions?.network ?? []) {
    if (h.trim()) combined.add(h.trim().toLowerCase());
  }
  for (const h of manifest.allowedHosts ?? []) {
    if (h.trim()) combined.add(h.trim().toLowerCase());
  }
  return Array.from(combined);
}

export function hasSystemPermission(
  manifest: HaloWidgetManifest,
  perm: 'metrics' | 'media'
): boolean {
  return (manifest.permissions?.system ?? []).some(
    (item) => item.trim().toLowerCase() === perm
  );
}

export function getSecretFieldsForWidget(
  widgetId: string,
  fallbackSchema?: SettingsField[]
): SettingsField[] {
  const def = getWidgetDefinition(widgetId);
  const schema = def?.settingsSchema ?? fallbackSchema ?? [];
  return schema.filter((f) => Boolean(f.secret));
}

export function stripSecretFieldsFromSettings(
  widgetId: string,
  settings: Record<string, unknown>,
  fallbackSchema?: SettingsField[]
): Record<string, unknown> {
  const secretKeys = new Set(
    getSecretFieldsForWidget(widgetId, fallbackSchema).map((f) => f.key)
  );
  const cleaned: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(settings ?? {})) {
    if (!secretKeys.has(k)) {
      cleaned[k] = v;
    }
  }
  return cleaned;
}
