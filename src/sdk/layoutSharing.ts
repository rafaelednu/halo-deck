import { platform } from '../core/platform.ts';
import { getWidgetDefinition } from '../core/registry.ts';
import { useHaloStore } from '../core/store.ts';
import { DEFAULT_THEME_TOKENS, DEFAULT_VISIBILITY } from '../core/theme.ts';
import type {
  DashboardPage,
  DashboardProfile,
  MissingSecretsEntry,
  ResolutionPreset,
  SettingsField,
  ThemePreset,
  ThemeTokens,
  WidgetInstance,
} from '../core/types.ts';
import { getLoadedPackFromCache } from './hostHelpers.ts';
import { getSecretFieldsForWidget, stripSecretFieldsFromSettings } from './security.ts';
import type {
  HaloLayoutExport,
  ImportedLayoutResult,
  RequiredSecretEntry,
} from './types.ts';

function slugifyProfileName(name: string): string {
  const slug = name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || 'halo-deck-layout';
}

function createShortId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID().slice(0, 8);
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function makeUniqueId(preferred: string, used: Set<string>, fallbackPrefix: string): string {
  const base = preferred.trim() || fallbackPrefix;
  if (!used.has(base)) {
    used.add(base);
    return base;
  }
  let candidate = `${base}-${createShortId()}`;
  while (used.has(candidate)) {
    candidate = `${base}-${createShortId()}`;
  }
  used.add(candidate);
  return candidate;
}

function cloneThemeTokens(raw: Partial<ThemeTokens> | undefined): ThemeTokens {
  const base = DEFAULT_THEME_TOKENS;
  const vis = raw?.visibility;
  return {
    backgroundColor: typeof raw?.backgroundColor === 'string' ? raw.backgroundColor : base.backgroundColor,
    opacity: typeof raw?.opacity === 'number' ? raw.opacity : base.opacity,
    blur: typeof raw?.blur === 'number' ? raw.blur : base.blur,
    borderRadius: typeof raw?.borderRadius === 'number' ? raw.borderRadius : base.borderRadius,
    borderColor: typeof raw?.borderColor === 'string' ? raw.borderColor : base.borderColor,
    borderOpacity: typeof raw?.borderOpacity === 'number' ? raw.borderOpacity : base.borderOpacity,
    borderWidth: typeof raw?.borderWidth === 'number' ? raw.borderWidth : base.borderWidth,
    textColor: typeof raw?.textColor === 'string' ? raw.textColor : base.textColor,
    mutedColor: typeof raw?.mutedColor === 'string' ? raw.mutedColor : base.mutedColor,
    accentColor: typeof raw?.accentColor === 'string' ? raw.accentColor : base.accentColor,
    fontFamily: typeof raw?.fontFamily === 'string' ? raw.fontFamily : base.fontFamily,
    fontSizeScale: typeof raw?.fontSizeScale === 'number' ? raw.fontSizeScale : base.fontSizeScale,
    padding: typeof raw?.padding === 'number' ? raw.padding : base.padding,
    visibility: {
      showHeader: typeof vis?.showHeader === 'boolean' ? vis.showHeader : DEFAULT_VISIBILITY.showHeader,
      showBorder: typeof vis?.showBorder === 'boolean' ? vis.showBorder : DEFAULT_VISIBILITY.showBorder,
      showShadow: typeof vis?.showShadow === 'boolean' ? vis.showShadow : DEFAULT_VISIBILITY.showShadow,
      showFooter: typeof vis?.showFooter === 'boolean' ? vis.showFooter : DEFAULT_VISIBILITY.showFooter,
      compactMode: typeof vis?.compactMode === 'boolean' ? vis.compactMode : DEFAULT_VISIBILITY.compactMode,
    },
  };
}

function cloneSanitizedSecretMeta(field: SettingsField): SettingsField {
  return {
    key: field.key,
    label: field.label,
    type: field.type,
    defaultValue: '',
    placeholder: field.placeholder,
    description: field.description,
    secret: true,
  };
}

function buildLayoutExportPayload(
  sourceProfile: DashboardProfile,
  sourceWidgets: WidgetInstance[],
  customPresets: ThemePreset[]
): HaloLayoutExport {
  const requiredSecrets: RequiredSecretEntry[] = [];
  const externalIds = new Set<string>();

  const sanitizedWidgets: WidgetInstance[] = sourceWidgets.map((w) => {
    const def = getWidgetDefinition(w.widgetId);
    const cachedPack = getLoadedPackFromCache(w.widgetId);
    if (def?.category === 'externos' || cachedPack) {
      externalIds.add(w.widgetId);
    }

    const secretFields = getSecretFieldsForWidget(
      w.widgetId,
      cachedPack?.manifest.settingsSchema
    );
    if (secretFields.length > 0) {
      requiredSecrets.push({
        instanceId: w.instanceId,
        widgetId: w.widgetId,
        widgetName: w.title || def?.name || w.widgetId,
        fields: secretFields.map(cloneSanitizedSecretMeta),
      });
    }

    const cleanSettings = stripSecretFieldsFromSettings(
      w.widgetId,
      w.settings ?? {},
      cachedPack?.manifest.settingsSchema
    );

    return {
      ...w,
      layout: { ...w.layout },
      settings: cleanSettings,
      styleOverride: w.styleOverride
        ? {
            ...w.styleOverride,
            visibility: w.styleOverride.visibility
              ? { ...w.styleOverride.visibility }
              : undefined,
          }
        : undefined,
      poppedOut: false,
      desktopBounds: undefined,
    };
  });

  const clonedProfile: DashboardProfile = {
    ...sourceProfile,
    globalTheme: cloneThemeTokens(sourceProfile.globalTheme),
    pages: sourceProfile.pages.map((pg) => ({ ...pg })),
  };

  return {
    format: 'halo-layout-v1',
    version: 1,
    exportedAt: new Date().toISOString(),
    profile: clonedProfile,
    themePresets: customPresets.map((p) => ({
      ...p,
      builtIn: false,
      tokens: cloneThemeTokens(p.tokens),
    })),
    widgets: sanitizedWidgets,
    requiredSecrets,
    externalWidgetIds: Array.from(externalIds),
  };
}

/**
 * Exports a profile and its widgets as a `.halolayout` JSON document with all `secret: true` fields stripped.
 *
 * - Call `exportLayout(profileName?)` to export from the active Zustand store and trigger `saveTextFile`.
 * - Call `exportLayout(profile, widgets, options?)` when providing explicit profile/widgets (e.g. Widget Studio).
 */
export async function exportLayout(profileName?: string): Promise<HaloLayoutExport>;
export async function exportLayout(
  profile: DashboardProfile,
  widgets: WidgetInstance[],
  options?: { saveDialog?: boolean }
): Promise<HaloLayoutExport>;
export async function exportLayout(
  profileOrName?: string | DashboardProfile,
  explicitWidgets?: WidgetInstance[],
  options?: { saveDialog?: boolean }
): Promise<HaloLayoutExport> {
  const storeState = useHaloStore.getState();
  const customPresets = storeState.themePresets.filter((p) => !p.builtIn);

  let targetProfile: DashboardProfile;
  let targetWidgets: WidgetInstance[];
  let shouldTriggerSaveDialog: boolean;

  if (typeof profileOrName === 'object' && profileOrName !== null) {
    targetProfile = profileOrName;
    targetWidgets = Array.isArray(explicitWidgets) ? explicitWidgets : storeState.widgets;
    shouldTriggerSaveDialog = options?.saveDialog === true;
  } else {
    const active =
      storeState.profiles.find((p) => p.id === storeState.activeProfileId) ??
      storeState.profiles[0];
    if (!active) {
      throw new Error('No existe un perfil activo para exportar.');
    }
    targetProfile =
      typeof profileOrName === 'string' && profileOrName.trim()
        ? { ...active, name: profileOrName.trim() }
        : active;
    targetWidgets = storeState.widgets;
    shouldTriggerSaveDialog = true;
  }

  const payload = buildLayoutExportPayload(targetProfile, targetWidgets, customPresets);

  if (shouldTriggerSaveDialog) {
    const slug = slugifyProfileName(targetProfile.name);
    await platform.dialog.saveTextFile({
      title: 'Exportar layout de Halo Deck',
      defaultName: `${slug}.halolayout`,
      filters: [{ name: 'Halo Layout', extensions: ['halolayout', 'json'] }],
      content: JSON.stringify(payload, null, 2),
    });
  }

  return payload;
}

function isValidResolutionPreset(value: unknown): value is ResolutionPreset {
  return value === '2560x720' || value === '1920x1080' || value === 'auto';
}

function isValidLayoutBox(raw: unknown): raw is WidgetInstance['layout'] {
  if (!raw || typeof raw !== 'object') return false;
  const obj = raw as Record<string, unknown>;
  return (
    typeof obj.x === 'number' &&
    Number.isFinite(obj.x) &&
    typeof obj.y === 'number' &&
    Number.isFinite(obj.y) &&
    typeof obj.w === 'number' &&
    Number.isFinite(obj.w) &&
    typeof obj.h === 'number' &&
    Number.isFinite(obj.h)
  );
}

/**
 * Validates and imports a `.halolayout` file or JSON string into the Zustand store,
 * avoiding ID collisions and queuing missing local secrets for `SecretPromptModal`.
 */
export async function importLayout(
  fileOrJson?: File | string
): Promise<ImportedLayoutResult | null> {
  let rawText: string | null = null;

  if (typeof fileOrJson === 'string') {
    rawText = fileOrJson;
  } else if (fileOrJson && typeof (fileOrJson as File).text === 'function') {
    rawText = await (fileOrJson as File).text();
  } else {
    const opened = await platform.dialog.openFile({
      title: 'Importar layout .halolayout',
      filters: [{ name: 'Halo Layout', extensions: ['halolayout', 'json'] }],
    });
    if (!opened) return null;
    rawText = opened.text;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return null;
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return null;
  }
  const doc = parsed as Record<string, unknown>;

  if (
    doc.format !== undefined &&
    doc.format !== 'halo-layout-v1' &&
    doc.format !== 'halo-deck-layout'
  ) {
    return null;
  }

  if (!doc.profile || typeof doc.profile !== 'object' || Array.isArray(doc.profile)) {
    return null;
  }
  if (!Array.isArray(doc.widgets)) {
    return null;
  }

  const rawProfile = doc.profile as Record<string, unknown>;
  if (typeof rawProfile.name !== 'string' || !rawProfile.name.trim()) {
    return null;
  }

  const storeState = useHaloStore.getState();

  // Deduplicate profile ID against existing profiles
  const usedProfileIds = new Set(storeState.profiles.map((p) => p.id));
  const rawProfileId =
    typeof rawProfile.id === 'string' && rawProfile.id.trim()
      ? rawProfile.id.trim()
      : slugifyProfileName(rawProfile.name);
  const nextProfileId = makeUniqueId(rawProfileId, usedProfileIds, 'profile');

  // Normalize & deduplicate pages
  const rawPages = Array.isArray(rawProfile.pages) ? rawProfile.pages : [];
  const usedPageIds = new Set<string>();
  const pageIdMap = new Map<string, string>();
  const normalizedPages: DashboardPage[] = [];

  for (const item of rawPages) {
    if (!item || typeof item !== 'object') continue;
    const pg = item as Record<string, unknown>;
    const pgName = typeof pg.name === 'string' && pg.name.trim() ? pg.name.trim() : 'Principal';
    const rawPgId =
      typeof pg.id === 'string' && pg.id.trim()
        ? pg.id.trim()
        : `page-${normalizedPages.length + 1}`;
    const uniquePgId = makeUniqueId(rawPgId, usedPageIds, 'page');
    if (!pageIdMap.has(rawPgId)) {
      pageIdMap.set(rawPgId, uniquePgId);
    }
    normalizedPages.push({ id: uniquePgId, name: pgName });
  }

  if (normalizedPages.length === 0) {
    normalizedPages.push({ id: 'page-1', name: 'Principal' });
  }
  const fallbackPageId = normalizedPages[0].id;

  const normalizedProfile: DashboardProfile = {
    id: nextProfileId,
    name: rawProfile.name.trim(),
    monitorId:
      typeof rawProfile.monitorId === 'string' && rawProfile.monitorId.trim()
        ? rawProfile.monitorId.trim()
        : storeState.profiles[0]?.monitorId ?? 'DISPLAY1',
    resolutionPreset: isValidResolutionPreset(rawProfile.resolutionPreset)
      ? rawProfile.resolutionPreset
      : 'auto',
    themePresetId:
      typeof rawProfile.themePresetId === 'string' && rawProfile.themePresetId.trim()
        ? rawProfile.themePresetId.trim()
        : 'halo-dark',
    globalTheme: cloneThemeTokens(
      rawProfile.globalTheme && typeof rawProfile.globalTheme === 'object'
        ? (rawProfile.globalTheme as Partial<ThemeTokens>)
        : undefined
    ),
    pages: normalizedPages,
  };

  // Deduplicate widget instanceIds against existing store widgets and intra-file duplicates
  const usedInstanceIds = new Set(storeState.widgets.map((w) => w.instanceId));
  const instanceIdRemap = new Map<string, string>();
  const normalizedWidgets: WidgetInstance[] = [];

  for (const item of doc.widgets) {
    if (!item || typeof item !== 'object') continue;
    const w = item as Record<string, unknown>;
    if (typeof w.widgetId !== 'string' || !w.widgetId.trim()) continue;
    if (!isValidLayoutBox(w.layout)) continue;

    const widgetId = w.widgetId.trim();
    const rawInstanceId =
      typeof w.instanceId === 'string' && w.instanceId.trim()
        ? w.instanceId.trim()
        : widgetId;
    const uniqueInstanceId = makeUniqueId(rawInstanceId, usedInstanceIds, widgetId);
    if (!instanceIdRemap.has(rawInstanceId)) {
      instanceIdRemap.set(rawInstanceId, uniqueInstanceId);
    }

    const rawPageId = typeof w.pageId === 'string' ? w.pageId : fallbackPageId;
    const mappedPageId = pageIdMap.get(rawPageId) ?? fallbackPageId;

    const rawSettings =
      w.settings && typeof w.settings === 'object' && !Array.isArray(w.settings)
        ? (w.settings as Record<string, unknown>)
        : {};
    const cachedPack = getLoadedPackFromCache(widgetId);
    const cleanSettings = stripSecretFieldsFromSettings(
      widgetId,
      rawSettings,
      cachedPack?.manifest.settingsSchema
    );

    normalizedWidgets.push({
      instanceId: uniqueInstanceId,
      widgetId,
      title: typeof w.title === 'string' ? w.title : undefined,
      enabled: w.enabled !== false,
      monitorId:
        typeof w.monitorId === 'string' && w.monitorId.trim()
          ? w.monitorId.trim()
          : normalizedProfile.monitorId,
      pageId: mappedPageId,
      layout: {
        x: Math.max(0, Math.round(w.layout.x)),
        y: Math.max(0, Math.round(w.layout.y)),
        w: Math.max(1, Math.min(24, Math.round(w.layout.w))),
        h: Math.max(1, Math.min(12, Math.round(w.layout.h))),
      },
      settings: cleanSettings,
      styleOverride:
        w.styleOverride && typeof w.styleOverride === 'object'
          ? (w.styleOverride as WidgetInstance['styleOverride'])
          : undefined,
      customCss: typeof w.customCss === 'string' ? w.customCss : undefined,
      poppedOut: false,
    });
  }

  // Import custom themePresets without colliding with built-in or existing presets
  if (Array.isArray(doc.themePresets) && doc.themePresets.length > 0) {
    const existingPresetIds = new Set(storeState.themePresets.map((p) => p.id));
    const additions: ThemePreset[] = [];
    for (const rawPreset of doc.themePresets) {
      if (!rawPreset || typeof rawPreset !== 'object') continue;
      const pr = rawPreset as Record<string, unknown>;
      if (pr.builtIn) continue;
      if (typeof pr.name !== 'string' || !pr.name.trim()) continue;
      const rawId =
        typeof pr.id === 'string' && pr.id.trim() ? pr.id.trim() : slugifyProfileName(pr.name);
      if (existingPresetIds.has(rawId)) continue;
      existingPresetIds.add(rawId);
      additions.push({
        id: rawId,
        name: pr.name.trim(),
        builtIn: false,
        tokens: cloneThemeTokens(
          pr.tokens && typeof pr.tokens === 'object'
            ? (pr.tokens as Partial<ThemeTokens>)
            : undefined
        ),
      });
    }
    if (additions.length > 0) {
      useHaloStore.setState((prev) => ({
        themePresets: [...prev.themePresets, ...additions],
      }));
    }
  }

  // Persist into Zustand store & trigger queueMissingSecretsForWidgets
  useHaloStore.getState().importLayoutData(normalizedProfile, normalizedWidgets);

  // Also queue any requiredSecrets declared in file for widgets not yet registered locally
  const rawRequiredSecrets = Array.isArray(doc.requiredSecrets)
    ? (doc.requiredSecrets as RequiredSecretEntry[])
    : [];

  if (rawRequiredSecrets.length > 0) {
    const latestState = useHaloStore.getState();
    const existingQueuedIds = new Set(latestState.missingSecretsQueue.map((e) => e.instanceId));
    const extraEntries: MissingSecretsEntry[] = [];

    for (const req of rawRequiredSecrets) {
      if (!req || typeof req !== 'object' || !Array.isArray(req.fields)) continue;
      const mappedId = instanceIdRemap.get(req.instanceId) ?? req.instanceId;
      if (existingQueuedIds.has(mappedId)) continue;

      const missingFields = req.fields.filter((f) => {
        if (!f || typeof f.key !== 'string') return false;
        const val = latestState.secretsCache[`${mappedId}:${f.key}`];
        return !val;
      });

      if (missingFields.length > 0) {
        existingQueuedIds.add(mappedId);
        extraEntries.push({
          instanceId: mappedId,
          widgetName: req.widgetName || req.widgetId,
          fields: missingFields.map(cloneSanitizedSecretMeta),
        });
      }
    }

    if (extraEntries.length > 0) {
      useHaloStore.setState((prev) => ({
        missingSecretsQueue: [...prev.missingSecretsQueue, ...extraEntries],
      }));
    }
  }

  return {
    profile: normalizedProfile,
    widgets: normalizedWidgets,
    requiredSecrets: rawRequiredSecrets,
    externalWidgetIds: Array.isArray(doc.externalWidgetIds)
      ? doc.externalWidgetIds.filter((id): id is string => typeof id === 'string')
      : undefined,
  };
}
