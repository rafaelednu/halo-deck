import { create } from 'zustand';
import { getWidgetDefinition } from './registry.ts';
import { makeSecretKey, platform } from './platform.ts';
import { BUILT_IN_PRESETS, DEFAULT_THEME_TOKENS } from './theme.ts';
import type {
  AppMode,
  DashboardPage,
  DashboardProfile,
  DesktopBounds,
  GridLayoutItem,
  MissingSecretsEntry,
  ResolutionPreset,
  ThemePreset,
  ThemeTokens,
  WidgetInstance,
  WidgetLayerSetting,
  WidgetStyleOverride,
  WindowLayer,
} from './types.ts';

export function resolveWidgetLayer(
  instance?: WidgetInstance | null,
  profile?: DashboardProfile | null
): WindowLayer {
  if (instance?.layer && instance.layer !== 'inherit') {
    return instance.layer;
  }
  return profile?.globalWidgetLayer ?? 'desktop';
}

interface PersistedStateV1 {
  version: 1;
  activeProfileId: string;
  profiles: DashboardProfile[];
  activePageIndex: number;
  widgets: WidgetInstance[];
  customPresets: ThemePreset[];
  migratedWidgetIds?: string[];
}

function createId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function createDefaultProfile(): DashboardProfile {
  return {
    id: 'edge-default',
    name: 'Edge Principal',
    monitorId: 'DISPLAY1',
    resolutionPreset: 'auto',
    appMode: 'desktop',
    globalWidgetLayer: 'desktop',
    themePresetId: 'halo-dark',
    globalTheme: {
      ...DEFAULT_THEME_TOKENS,
      visibility: { ...DEFAULT_THEME_TOKENS.visibility },
    },
    pages: [
      { id: 'page-1', name: 'Principal' },
      { id: 'page-2', name: 'Homelab & Red' },
    ],
  };
}

function createSeedWidgets(monitorId: string): WidgetInstance[] {
  return [
    {
      instanceId: 'clock-1',
      widgetId: 'clock',
      title: 'Reloj',
      enabled: true,
      monitorId,
      pageId: 'page-1',
      layout: { x: 0, y: 0, w: 6, h: 4 },
      settings: { use24h: true, showSeconds: true, showDate: true },
      poppedOut: true,
      desktopBounds: { x: 32, y: 32, width: 340, height: 170 },
      layer: 'inherit',
      locked: false,
    },
    {
      instanceId: 'weather-1',
      widgetId: 'weather',
      title: 'Clima',
      enabled: true,
      monitorId,
      pageId: 'page-1',
      layout: { x: 6, y: 0, w: 6, h: 4 },
      settings: { city: 'Caracas', unit: 'celsius' },
      poppedOut: true,
      desktopBounds: { x: 32, y: 218, width: 340, height: 220 },
      layer: 'inherit',
      locked: false,
    },
    {
      instanceId: 'media-1',
      widgetId: 'media',
      title: 'Multimedia & Audio',
      enabled: true,
      monitorId,
      pageId: 'page-1',
      layout: { x: 12, y: 0, w: 6, h: 4 },
      settings: { showAudioDevices: true },
      poppedOut: true,
      desktopBounds: { x: 1500, y: 32, width: 388, height: 225 },
      layer: 'inherit',
      locked: false,
    },
    {
      instanceId: 'system-1',
      widgetId: 'system-monitor',
      title: 'Sistema',
      enabled: true,
      monitorId,
      pageId: 'page-1',
      layout: { x: 18, y: 0, w: 6, h: 4 },
      settings: { refreshMs: 2000 },
      poppedOut: true,
      desktopBounds: { x: 32, y: 454, width: 340, height: 255 },
      layer: 'inherit',
      locked: false,
    },
    {
      instanceId: 'memos-1',
      widgetId: 'memos',
      title: 'Notas Memos',
      enabled: true,
      monitorId,
      pageId: 'page-1',
      layout: { x: 0, y: 4, w: 8, h: 4 },
      settings: { baseUrl: '', limit: 10 },
      poppedOut: true,
      desktopBounds: { x: 1500, y: 274, width: 388, height: 320 },
      layer: 'inherit',
      locked: false,
    },
    {
      instanceId: 'calendar-1',
      widgetId: 'calendar',
      title: 'Calendario',
      enabled: true,
      monitorId,
      pageId: 'page-1',
      layout: { x: 8, y: 4, w: 8, h: 4 },
      settings: { weekStartsOn: '1' },
      poppedOut: false,
    },
    {
      instanceId: 'shortcuts-1',
      widgetId: 'shortcuts',
      title: 'Accesos rápidos',
      enabled: true,
      monitorId,
      pageId: 'page-1',
      layout: { x: 16, y: 4, w: 8, h: 4 },
      settings: {},
      poppedOut: false,
    },
    {
      instanceId: 'homelab-1',
      widgetId: 'homelab',
      title: 'Homelab Status',
      enabled: true,
      monitorId,
      pageId: 'page-2',
      layout: { x: 0, y: 0, w: 12, h: 6 },
      settings: {
        endpoint: 'https://servidores.rafaelednu.duckdns.org/api/status',
        refreshSeconds: 30,
      },
      poppedOut: false,
    },
    {
      instanceId: 'network-1',
      widgetId: 'network',
      title: 'Red en vivo',
      enabled: true,
      monitorId,
      pageId: 'page-2',
      layout: { x: 12, y: 0, w: 6, h: 4 },
      settings: {},
      poppedOut: false,
    },
    {
      instanceId: 'timer-1',
      widgetId: 'timer',
      title: 'Temporizador',
      enabled: true,
      monitorId,
      pageId: 'page-2',
      layout: { x: 18, y: 0, w: 6, h: 4 },
      settings: { defaultMinutes: 25 },
      poppedOut: false,
    },
    {
      instanceId: 'discord-1',
      widgetId: 'discord',
      title: 'Discord',
      enabled: false,
      monitorId,
      pageId: 'page-2',
      layout: { x: 0, y: 6, w: 12, h: 5 },
      settings: {
        showServersSidebar: true,
        showChannelsList: true,
        showVolumeSliders: true,
        pollSeconds: 3,
      },
      poppedOut: false,
      desktopBounds: { x: 420, y: 60, width: 620, height: 390 },
      layer: 'inherit',
      locked: false,
    },
    {
      instanceId: 'lol-companion-1',
      widgetId: 'lol-companion',
      title: 'LoL Companion',
      enabled: false,
      monitorId,
      pageId: 'page-2',
      layout: { x: 12, y: 6, w: 12, h: 5 },
      settings: {
        endpoint: 'https://127.0.0.1:2999/liveclientdata/allgamedata',
        demoMode: false,
        pollSeconds: 4,
      },
      poppedOut: false,
      desktopBounds: { x: 420, y: 470, width: 640, height: 380 },
      layer: 'inherit',
      locked: false,
    },
    {
      instanceId: 'photo-frame-1',
      widgetId: 'photo-frame',
      title: 'Marco de Fotos',
      enabled: false,
      monitorId,
      pageId: 'page-2',
      layout: { x: 12, y: 4, w: 6, h: 4 },
      settings: { intervalSeconds: 10, fitMode: 'cover', showControls: true },
      poppedOut: false,
    },
    {
      instanceId: 'web-embed-1',
      widgetId: 'web-embed',
      title: 'Panel Web Embebido',
      enabled: false,
      monitorId,
      pageId: 'page-2',
      layout: { x: 18, y: 4, w: 6, h: 4 },
      settings: { title: 'Panel Web' },
      poppedOut: false,
    },
  ];
}

const AUTO_MIGRATE_WIDGET_IDS = ['discord', 'lol-companion', 'photo-frame', 'web-embed'] as const;

let persistTimer: ReturnType<typeof setTimeout> | null = null;
const secretPersistQueue = new Map<
  string,
  { timer: ReturnType<typeof setTimeout>; resolve: () => void }
>();

function schedulePersist(getState: () => HaloStoreState) {
  if (persistTimer) clearTimeout(persistTimer);
  persistTimer = setTimeout(async () => {
    const state = getState();
    const customPresets = state.themePresets.filter((p) => !p.builtIn);
    const payload: PersistedStateV1 = {
      version: 1,
      activeProfileId: state.activeProfileId,
      profiles: state.profiles,
      activePageIndex: state.activePageIndex,
      widgets: state.widgets,
      customPresets,
      migratedWidgetIds: state.migratedWidgetIds,
    };
    await platform.store.set('halo_deck_state', payload);
    await platform.events.emitStateUpdated();
  }, 100);
}

export interface HaloStoreState {
  hydrated: boolean;
  activeProfileId: string;
  profiles: DashboardProfile[];
  activePageIndex: number;
  editMode: boolean;
  studioSelectedInstanceId: string | null;
  widgets: WidgetInstance[];
  themePresets: ThemePreset[];
  migratedWidgetIds: string[];
  secretsCache: Record<string, string>;
  missingSecretsQueue: MissingSecretsEntry[];

  hydrate: (forceReload?: boolean) => Promise<void>;
  setEditMode: (edit: boolean) => void;
  setStudioSelectedInstanceId: (instanceId: string | null) => void;
  setActivePageIndex: (index: number) => void;
  addPage: (name?: string) => void;
  removePage: (pageId: string) => void;
  renamePage: (pageId: string, name: string) => void;

  setActiveProfile: (profileId: string) => void;
  addProfile: (name: string) => void;

  addWidget: (widgetId: string, options?: { pageId?: string; monitorId?: string }) => WidgetInstance;
  duplicateWidget: (instanceId: string) => WidgetInstance | null;
  removeWidget: (instanceId: string) => void;
  toggleWidgetEnabled: (instanceId: string, enabled?: boolean) => void;
  assignWidgetMonitor: (instanceId: string, monitorId: string) => void;
  updateWidgetTitle: (instanceId: string, title: string) => void;
  updateWidgetLayout: (items: GridLayoutItem[]) => void;
  updateWidgetSettings: (instanceId: string, patch: Record<string, unknown>) => void;
  updateWidgetStyleOverride: (instanceId: string, override?: WidgetStyleOverride) => void;
  updateWidgetCustomCss: (instanceId: string, customCss: string) => void;
  applyWidgetStyle: (instanceId: string, styleOverride?: WidgetStyleOverride, customCss?: string) => void;
  applyStyleToAllWidgets: (styleOverride: WidgetStyleOverride, customCss?: string) => void;

  popOutWidget: (instanceId: string) => Promise<void>;
  dockWidget: (instanceId: string) => Promise<void>;
  updateDesktopBounds: (instanceId: string, bounds: DesktopBounds) => void;
  setWidgetLayer: (instanceId: string, layer: WidgetLayerSetting) => Promise<void>;
  setWidgetLocked: (instanceId: string, locked: boolean) => Promise<void>;
  toggleLockAll: () => Promise<void>;
  centerWidgetOnMonitor: (instanceId: string, monitorId: string) => Promise<void>;
  syncDesktopWindows: () => Promise<void>;

  setGlobalTheme: (patch: Partial<Omit<ThemeTokens, 'visibility'>> & { visibility?: Partial<ThemeTokens['visibility']> }) => void;
  applyThemePreset: (presetId: string) => void;
  saveCustomPreset: (name: string) => ThemePreset;
  deleteCustomPreset: (presetId: string) => void;
  setMonitor: (monitorId: string) => void;
  setResolutionPreset: (preset: ResolutionPreset) => void;
  setAppMode: (mode: AppMode) => Promise<void>;
  setGlobalWidgetLayer: (layer: WindowLayer) => Promise<void>;

  setSecretValue: (instanceId: string, fieldKey: string, value: string) => Promise<void>;
  getSecretValue: (instanceId: string, fieldKey: string) => string;
  importLayoutData: (profile: DashboardProfile, widgets: WidgetInstance[]) => void;
  dismissMissingSecrets: () => void;
  queueMissingSecretsForWidgets: (widgets: WidgetInstance[]) => void;
}

const initialProfile = createDefaultProfile();

export const useHaloStore = create<HaloStoreState>()((set, get) => ({
  hydrated: false,
  activeProfileId: initialProfile.id,
  profiles: [initialProfile],
  activePageIndex: 0,
  editMode: false,
  studioSelectedInstanceId: null,
  widgets: createSeedWidgets(initialProfile.monitorId),
  themePresets: [...BUILT_IN_PRESETS],
  migratedWidgetIds: [...AUTO_MIGRATE_WIDGET_IDS],
  secretsCache: {},
  missingSecretsQueue: [],

  async hydrate(forceReload = false) {
    try {
      if (forceReload) {
        await platform.store.reload();
      }

      const [saved, secretsEntries, studioTarget] = await Promise.all([
        platform.store.get<PersistedStateV1>('halo_deck_state'),
        platform.secrets.getAllEntries(),
        platform.store.get<string>('studio_selected_instance_id'),
      ]);

      if (saved && saved.version === 1 && Array.isArray(saved.profiles) && saved.profiles.length > 0) {
        const mergedPresets = [
          ...BUILT_IN_PRESETS,
          ...(Array.isArray(saved.customPresets) ? saved.customPresets.filter((p) => !p.builtIn) : []),
        ];
        const existingWidgets = Array.isArray(saved.widgets) ? saved.widgets : [];
        const migratedSet = new Set(
          Array.isArray(saved.migratedWidgetIds) ? saved.migratedWidgetIds : []
        );
        const activeProf =
          saved.profiles.find((p) => p.id === saved.activeProfileId) ?? saved.profiles[0];
        const seedAll = createSeedWidgets(activeProf?.monitorId ?? 'DISPLAY1');
        const additions: WidgetInstance[] = [];
        for (const wid of AUTO_MIGRATE_WIDGET_IDS) {
          if (migratedSet.has(wid)) continue;
          migratedSet.add(wid);
          const alreadyHas = existingWidgets.some((w) => w.widgetId === wid);
          if (!alreadyHas) {
            const templateSeed = seedAll.find((s) => s.widgetId === wid);
            if (templateSeed) {
              additions.push(templateSeed);
            }
          }
        }
        const finalWidgets = additions.length > 0 ? [...existingWidgets, ...additions] : existingWidgets;
        const nextMigrated = Array.from(migratedSet);

        set({
          hydrated: true,
          activeProfileId: saved.activeProfileId || saved.profiles[0].id,
          profiles: saved.profiles,
          activePageIndex: Math.max(0, saved.activePageIndex ?? 0),
          widgets: finalWidgets,
          themePresets: mergedPresets,
          migratedWidgetIds: nextMigrated,
          secretsCache: secretsEntries,
          studioSelectedInstanceId:
            studioTarget ??
            get().studioSelectedInstanceId ??
            finalWidgets?.[0]?.instanceId ??
            null,
        });
        if (additions.length > 0 || !Array.isArray(saved.migratedWidgetIds)) {
          schedulePersist(get);
        }
      } else {
        const defaultProf = createDefaultProfile();
        const seedWidgets = createSeedWidgets(defaultProf.monitorId);
        set({
          hydrated: true,
          activeProfileId: defaultProf.id,
          profiles: [defaultProf],
          activePageIndex: 0,
          widgets: seedWidgets,
          themePresets: [...BUILT_IN_PRESETS],
          secretsCache: secretsEntries,
          studioSelectedInstanceId: studioTarget ?? seedWidgets[0]?.instanceId ?? null,
        });
        schedulePersist(get);
      }
    } catch (err) {
      console.error('[Halo Deck] hydrate error, using defaults:', err);
      const defaultProf = createDefaultProfile();
      const seedWidgets = createSeedWidgets(defaultProf.monitorId);
      set({
        hydrated: true,
        activeProfileId: defaultProf.id,
        profiles: [defaultProf],
        activePageIndex: 0,
        widgets: seedWidgets,
        themePresets: [...BUILT_IN_PRESETS],
        secretsCache: {},
        studioSelectedInstanceId: seedWidgets[0]?.instanceId ?? null,
      });
    }
  },

  setEditMode(edit) {
    set({ editMode: edit });
  },

  setStudioSelectedInstanceId(instanceId) {
    set({ studioSelectedInstanceId: instanceId });
  },

  setActivePageIndex(index) {
    const profile = get().profiles.find((p) => p.id === get().activeProfileId) ?? get().profiles[0];
    const maxIdx = Math.max(0, (profile?.pages.length ?? 1) - 1);
    const clamped = Math.max(0, Math.min(maxIdx, index));
    set({ activePageIndex: clamped });
    schedulePersist(get);
  },

  addPage(name) {
    const state = get();
    const profile = state.profiles.find((p) => p.id === state.activeProfileId) ?? state.profiles[0];
    if (!profile) return;
    const newPage: DashboardPage = {
      id: createId('page'),
      name: name?.trim() || `Página ${profile.pages.length + 1}`,
    };
    const nextProfiles = state.profiles.map((p) =>
      p.id === profile.id ? { ...p, pages: [...p.pages, newPage] } : p
    );
    set({
      profiles: nextProfiles,
      activePageIndex: profile.pages.length,
    });
    schedulePersist(get);
  },

  removePage(pageId) {
    const state = get();
    const profile = state.profiles.find((p) => p.id === state.activeProfileId) ?? state.profiles[0];
    if (!profile || profile.pages.length <= 1) return;
    const remainingPages = profile.pages.filter((pg) => pg.id !== pageId);
    const fallbackPageId = remainingPages[0].id;
    const nextProfiles = state.profiles.map((p) =>
      p.id === profile.id ? { ...p, pages: remainingPages } : p
    );
    const nextWidgets = state.widgets.map((w) =>
      w.pageId === pageId ? { ...w, pageId: fallbackPageId } : w
    );
    set({
      profiles: nextProfiles,
      widgets: nextWidgets,
      activePageIndex: Math.min(state.activePageIndex, remainingPages.length - 1),
    });
    schedulePersist(get);
  },

  renamePage(pageId, name) {
    const trimmed = name.trim();
    if (!trimmed) return;
    set((state) => ({
      profiles: state.profiles.map((p) =>
        p.id === state.activeProfileId
          ? {
              ...p,
              pages: p.pages.map((pg) => (pg.id === pageId ? { ...pg, name: trimmed } : pg)),
            }
          : p
      ),
    }));
    schedulePersist(get);
  },

  setActiveProfile(profileId) {
    set({ activeProfileId: profileId, activePageIndex: 0 });
    schedulePersist(get);
  },

  addProfile(name) {
    const trimmed = name.trim();
    if (!trimmed) return;
    const current =
      get().profiles.find((p) => p.id === get().activeProfileId) ?? createDefaultProfile();
    const newProfile: DashboardProfile = {
      ...current,
      id: createId('profile'),
      name: trimmed,
      pages: current.pages.map((pg) => ({ ...pg })),
      globalTheme: {
        ...current.globalTheme,
        visibility: { ...current.globalTheme.visibility },
      },
    };
    set((state) => ({
      profiles: [...state.profiles, newProfile],
      activeProfileId: newProfile.id,
      activePageIndex: 0,
    }));
    schedulePersist(get);
  },

  addWidget(widgetId, options) {
    const state = get();
    const profile = state.profiles.find((p) => p.id === state.activeProfileId) ?? state.profiles[0];
    const def = getWidgetDefinition(widgetId);
    const pageId =
      options?.pageId ??
      profile?.pages[state.activePageIndex]?.id ??
      profile?.pages[0]?.id ??
      'page-1';
    const monitorId = options?.monitorId ?? profile?.monitorId ?? 'DISPLAY1';

    const defaults: Record<string, unknown> = {};
    if (def) {
      for (const field of def.settingsSchema) {
        if (!field.secret) {
          defaults[field.key] = field.defaultValue;
        }
      }
    }

    const pageWidgets = state.widgets.filter((w) => w.pageId === pageId && !w.poppedOut);
    const maxY = pageWidgets.reduce((acc, w) => Math.max(acc, w.layout.y + w.layout.h), 0);

    const instance: WidgetInstance = {
      instanceId: createId(widgetId),
      widgetId,
      title: def?.name ?? widgetId,
      enabled: true,
      monitorId,
      pageId,
      layout: {
        x: 0,
        y: maxY,
        w: def?.defaultSize.w ?? 6,
        h: def?.defaultSize.h ?? 4,
      },
      settings: defaults,
      poppedOut: false,
    };

    set({
      widgets: [...state.widgets, instance],
      studioSelectedInstanceId: instance.instanceId,
    });
    schedulePersist(get);
    return instance;
  },

  duplicateWidget(instanceId) {
    const original = get().widgets.find((w) => w.instanceId === instanceId);
    if (!original) return null;

    const copy: WidgetInstance = {
      ...original,
      instanceId: createId(original.widgetId),
      title: `${original.title ?? original.widgetId} (copia)`,
      poppedOut: false,
      desktopBounds: undefined,
      layout: {
        ...original.layout,
        y: original.layout.y + original.layout.h,
      },
      settings: { ...original.settings },
      styleOverride: original.styleOverride
        ? {
            ...original.styleOverride,
            visibility: original.styleOverride.visibility
              ? { ...original.styleOverride.visibility }
              : undefined,
          }
        : undefined,
    };

    set((state) => ({
      widgets: [...state.widgets, copy],
      studioSelectedInstanceId: copy.instanceId,
    }));
    schedulePersist(get);
    return copy;
  },

  removeWidget(instanceId) {
    void platform.windows.closeDesktopWidget(instanceId);
    void platform.secrets.deleteInstanceSecrets(instanceId);

    set((state) => {
      const nextWidgets = state.widgets.filter((w) => w.instanceId !== instanceId);
      const nextSecrets = { ...state.secretsCache };
      for (const k of Object.keys(nextSecrets)) {
        if (k.startsWith(`${instanceId}:`)) {
          delete nextSecrets[k];
        }
      }
      return {
        widgets: nextWidgets,
        secretsCache: nextSecrets,
        studioSelectedInstanceId:
          state.studioSelectedInstanceId === instanceId
            ? nextWidgets[0]?.instanceId ?? null
            : state.studioSelectedInstanceId,
      };
    });
    schedulePersist(get);
  },

  toggleWidgetEnabled(instanceId, enabled) {
    const state = get();
    const target = state.widgets.find((w) => w.instanceId === instanceId);
    if (!target) return;
    const nextEnabled = enabled !== undefined ? enabled : !target.enabled;

    set({
      widgets: state.widgets.map((w) =>
        w.instanceId === instanceId ? { ...w, enabled: nextEnabled } : w
      ),
    });
    schedulePersist(get);

    const profile = state.profiles.find((p) => p.id === state.activeProfileId) ?? state.profiles[0];
    const mode = profile?.appMode ?? 'desktop';
    if (nextEnabled && (target.poppedOut || mode === 'desktop')) {
      void platform.windows.openDesktopWidget(
        instanceId,
        target.desktopBounds,
        resolveWidgetLayer(target, profile),
        Boolean(target.locked)
      );
    } else if (!nextEnabled) {
      void platform.windows.closeDesktopWidget(instanceId);
    }
  },

  assignWidgetMonitor(instanceId, monitorId) {
    set((state) => ({
      widgets: state.widgets.map((w) =>
        w.instanceId === instanceId ? { ...w, monitorId } : w
      ),
    }));
    schedulePersist(get);
  },

  updateWidgetTitle(instanceId, title) {
    set((state) => ({
      widgets: state.widgets.map((w) =>
        w.instanceId === instanceId ? { ...w, title } : w
      ),
    }));
    schedulePersist(get);
  },

  updateWidgetLayout(items) {
    const byId = new Map(items.map((item) => [item.i, item]));
    let changed = false;
    set((state) => ({
      widgets: state.widgets.map((w) => {
        const next = byId.get(w.instanceId);
        if (!next) return w;
        if (
          w.layout.x === next.x &&
          w.layout.y === next.y &&
          w.layout.w === next.w &&
          w.layout.h === next.h
        ) {
          return w;
        }
        changed = true;
        return {
          ...w,
          layout: { x: next.x, y: next.y, w: next.w, h: next.h },
        };
      }),
    }));
    if (changed) {
      schedulePersist(get);
    }
  },

  updateWidgetSettings(instanceId, patch) {
    set((state) => ({
      widgets: state.widgets.map((w) =>
        w.instanceId === instanceId
          ? { ...w, settings: { ...w.settings, ...patch } }
          : w
      ),
    }));
    schedulePersist(get);
  },

  updateWidgetStyleOverride(instanceId, override) {
    set((state) => ({
      widgets: state.widgets.map((w) =>
        w.instanceId === instanceId ? { ...w, styleOverride: override } : w
      ),
    }));
    schedulePersist(get);
  },

  updateWidgetCustomCss(instanceId, customCss) {
    set((state) => ({
      widgets: state.widgets.map((w) =>
        w.instanceId === instanceId ? { ...w, customCss } : w
      ),
    }));
    schedulePersist(get);
  },

  applyWidgetStyle(instanceId, styleOverride, customCss) {
    const clonedOverride = styleOverride
      ? {
          ...styleOverride,
          visibility: styleOverride.visibility ? { ...styleOverride.visibility } : undefined,
        }
      : undefined;
    set((state) => ({
      widgets: state.widgets.map((w) =>
        w.instanceId === instanceId
          ? {
              ...w,
              styleOverride: clonedOverride,
              customCss: customCss !== undefined ? customCss : w.customCss,
            }
          : w
      ),
    }));
    schedulePersist(get);
  },

  applyStyleToAllWidgets(styleOverride, customCss) {
    set((state) => ({
      widgets: state.widgets.map((w) => ({
        ...w,
        styleOverride: {
          ...styleOverride,
          visibility: styleOverride.visibility ? { ...styleOverride.visibility } : undefined,
        },
        customCss: customCss !== undefined ? customCss : w.customCss,
      })),
    }));
    schedulePersist(get);
  },

  async popOutWidget(instanceId) {
    const state = get();
    const widget = state.widgets.find((w) => w.instanceId === instanceId);
    if (!widget) return;
    const profile = state.profiles.find((p) => p.id === state.activeProfileId) ?? state.profiles[0];
    const layer = resolveWidgetLayer(widget, profile);

    set({
      widgets: state.widgets.map((w) =>
        w.instanceId === instanceId ? { ...w, poppedOut: true, enabled: true } : w
      ),
    });
    schedulePersist(get);
    await platform.windows.openDesktopWidget(
      instanceId,
      widget.desktopBounds,
      layer,
      Boolean(widget.locked)
    );
  },

  async dockWidget(instanceId) {
    set((state) => ({
      widgets: state.widgets.map((w) =>
        w.instanceId === instanceId ? { ...w, poppedOut: false } : w
      ),
    }));
    schedulePersist(get);
    await platform.windows.closeDesktopWidget(instanceId);
  },

  updateDesktopBounds(instanceId, bounds) {
    set((state) => ({
      widgets: state.widgets.map((w) =>
        w.instanceId === instanceId ? { ...w, desktopBounds: bounds } : w
      ),
    }));
    schedulePersist(get);
  },

  async setWidgetLayer(instanceId, layerSetting) {
    const state = get();
    const profile = state.profiles.find((p) => p.id === state.activeProfileId) ?? state.profiles[0];
    set({
      widgets: state.widgets.map((w) =>
        w.instanceId === instanceId ? { ...w, layer: layerSetting } : w
      ),
    });
    schedulePersist(get);
    const updated = get().widgets.find((w) => w.instanceId === instanceId);
    if (updated?.poppedOut) {
      await platform.windows.setWidgetLayer(instanceId, resolveWidgetLayer(updated, profile));
    }
  },

  async setWidgetLocked(instanceId, locked) {
    set((state) => ({
      widgets: state.widgets.map((w) =>
        w.instanceId === instanceId ? { ...w, locked } : w
      ),
    }));
    schedulePersist(get);
    const updated = get().widgets.find((w) => w.instanceId === instanceId);
    if (updated?.poppedOut) {
      await platform.windows.setWidgetLocked(instanceId, locked);
    }
  },

  async toggleLockAll() {
    const widgets = get().widgets;
    const anyUnlocked = widgets.some((w) => w.enabled && !w.locked);
    const targetLocked = anyUnlocked;
    set({
      widgets: widgets.map((w) => ({ ...w, locked: targetLocked })),
    });
    schedulePersist(get);
    await Promise.all(
      widgets
        .filter((w) => w.poppedOut)
        .map((w) => platform.windows.setWidgetLocked(w.instanceId, targetLocked))
    );
  },

  async centerWidgetOnMonitor(instanceId, monitorId) {
    const monitors = await platform.windows.listMonitors();
    const targetMon = monitors.find((m) => m.id === monitorId) ?? monitors[0];
    const current = get().widgets.find((w) => w.instanceId === instanceId);
    if (!current || !targetMon) return;
    const width = current.desktopBounds?.width ?? 380;
    const height = current.desktopBounds?.height ?? 260;
    const nextBounds: DesktopBounds = {
      x: Math.round(targetMon.x + Math.max(24, (targetMon.width - width) / 2)),
      y: Math.round(targetMon.y + Math.max(24, (targetMon.height - height) / 2)),
      width,
      height,
    };
    set((state) => ({
      widgets: state.widgets.map((w) =>
        w.instanceId === instanceId
          ? { ...w, monitorId: targetMon.id, desktopBounds: nextBounds }
          : w
      ),
    }));
    schedulePersist(get);
    if (current.poppedOut) {
      const profile =
        get().profiles.find((p) => p.id === get().activeProfileId) ?? get().profiles[0];
      await platform.windows.closeDesktopWidget(instanceId);
      await platform.windows.openDesktopWidget(
        instanceId,
        nextBounds,
        resolveWidgetLayer(current, profile),
        Boolean(current.locked)
      );
    }
  },

  async syncDesktopWindows() {
    if (!platform.isTauri) return;
    const state = get();
    const profile = state.profiles.find((p) => p.id === state.activeProfileId) ?? state.profiles[0];
    const mode = profile?.appMode ?? 'desktop';
    for (const w of state.widgets) {
      if (w.enabled && (w.poppedOut || mode === 'desktop')) {
        await platform.windows.openDesktopWidget(
          w.instanceId,
          w.desktopBounds,
          resolveWidgetLayer(w, profile),
          Boolean(w.locked)
        );
      } else {
        await platform.windows.closeDesktopWidget(w.instanceId);
      }
    }
  },

  setGlobalTheme(patch) {
    set((state) => ({
      profiles: state.profiles.map((p) => {
        if (p.id !== state.activeProfileId) return p;
        const { visibility, ...rest } = patch;
        return {
          ...p,
          themePresetId: 'custom',
          globalTheme: {
            ...p.globalTheme,
            ...rest,
            visibility: {
              ...p.globalTheme.visibility,
              ...(visibility ?? {}),
            },
          },
        };
      }),
    }));
    schedulePersist(get);
  },

  applyThemePreset(presetId) {
    const preset = get().themePresets.find((pr) => pr.id === presetId);
    if (!preset) return;
    set((state) => ({
      profiles: state.profiles.map((p) =>
        p.id === state.activeProfileId
          ? {
              ...p,
              themePresetId: preset.id,
              globalTheme: {
                ...preset.tokens,
                visibility: { ...preset.tokens.visibility },
              },
            }
          : p
      ),
    }));
    schedulePersist(get);
  },

  saveCustomPreset(name) {
    const state = get();
    const profile = state.profiles.find((p) => p.id === state.activeProfileId) ?? state.profiles[0];
    const preset: ThemePreset = {
      id: createId('preset'),
      name: name.trim() || 'Mi Preset',
      builtIn: false,
      tokens: {
        ...profile.globalTheme,
        visibility: { ...profile.globalTheme.visibility },
      },
    };
    set((prev) => ({
      themePresets: [...prev.themePresets, preset],
      profiles: prev.profiles.map((p) =>
        p.id === prev.activeProfileId ? { ...p, themePresetId: preset.id } : p
      ),
    }));
    schedulePersist(get);
    return preset;
  },

  deleteCustomPreset(presetId) {
    set((state) => ({
      themePresets: state.themePresets.filter((p) => p.builtIn || p.id !== presetId),
    }));
    schedulePersist(get);
  },

  setMonitor(monitorId) {
    set((state) => ({
      profiles: state.profiles.map((p) =>
        p.id === state.activeProfileId ? { ...p, monitorId } : p
      ),
    }));
    schedulePersist(get);
    void platform.windows.moveDashboardToMonitor(monitorId);
  },

  setResolutionPreset(resolutionPreset) {
    set((state) => ({
      profiles: state.profiles.map((p) =>
        p.id === state.activeProfileId ? { ...p, resolutionPreset } : p
      ),
    }));
    schedulePersist(get);
  },

  async setAppMode(appMode) {
    set((state) => ({
      profiles: state.profiles.map((p) =>
        p.id === state.activeProfileId ? { ...p, appMode } : p
      ),
    }));
    schedulePersist(get);

    if (appMode === 'desktop') {
      await platform.windows.hideMainWindow();
      await get().syncDesktopWindows();
    } else if (appMode === 'dashboard') {
      for (const w of get().widgets) {
        await platform.windows.closeDesktopWidget(w.instanceId);
      }
      await platform.windows.showMainWindow();
    } else {
      await platform.windows.showMainWindow();
      await get().syncDesktopWindows();
    }
  },

  async setGlobalWidgetLayer(globalWidgetLayer) {
    set((state) => ({
      profiles: state.profiles.map((p) =>
        p.id === state.activeProfileId ? { ...p, globalWidgetLayer } : p
      ),
    }));
    schedulePersist(get);
    const state = get();
    await Promise.all(
      state.widgets
        .filter((w) => w.poppedOut && (!w.layer || w.layer === 'inherit'))
        .map((w) => platform.windows.setWidgetLayer(w.instanceId, globalWidgetLayer))
    );
  },

  async setSecretValue(instanceId, fieldKey, value) {
    const fullKey = makeSecretKey(instanceId, fieldKey);
    // Update cache synchronously so controlled password/text inputs never drop keystrokes
    set((state) => {
      const next = { ...state.secretsCache };
      if (value === '') {
        delete next[fullKey];
      } else {
        next[fullKey] = value;
      }
      return { secretsCache: next };
    });

    const pending = secretPersistQueue.get(fullKey);
    if (pending) {
      clearTimeout(pending.timer);
      pending.resolve();
      secretPersistQueue.delete(fullKey);
    }

    await new Promise<void>((resolve) => {
      const timer = setTimeout(async () => {
        secretPersistQueue.delete(fullKey);
        try {
          const latestValue = get().secretsCache[fullKey] ?? '';
          await platform.secrets.set(instanceId, fieldKey, latestValue);
          await platform.events.emitStateUpdated();
        } catch (err) {
          console.warn('[Halo Deck] setSecretValue persist warning:', err);
        } finally {
          resolve();
        }
      }, 150);
      secretPersistQueue.set(fullKey, { timer, resolve });
    });
  },

  getSecretValue(instanceId, fieldKey) {
    const fullKey = makeSecretKey(instanceId, fieldKey);
    return get().secretsCache[fullKey] ?? '';
  },

  importLayoutData(profile, widgets) {
    const sanitizedWidgets = widgets.map((w) => {
      const def = getWidgetDefinition(w.widgetId);
      const nextSettings = { ...w.settings };
      if (def) {
        for (const field of def.settingsSchema) {
          if (field.secret) {
            delete nextSettings[field.key];
          }
        }
      }
      return { ...w, settings: nextSettings, poppedOut: false };
    });

    set((state) => {
      const existingIdx = state.profiles.findIndex((p) => p.id === profile.id);
      const nextProfiles =
        existingIdx >= 0
          ? state.profiles.map((p) => (p.id === profile.id ? profile : p))
          : [...state.profiles, profile];
      return {
        profiles: nextProfiles,
        activeProfileId: profile.id,
        activePageIndex: 0,
        widgets: sanitizedWidgets,
      };
    });
    get().queueMissingSecretsForWidgets(sanitizedWidgets);
    schedulePersist(get);
  },

  queueMissingSecretsForWidgets(widgets) {
    const secretsCache = get().secretsCache;
    const queue: MissingSecretsEntry[] = [];
    for (const widget of widgets) {
      const def = getWidgetDefinition(widget.widgetId);
      if (!def) continue;
      const missingFields = def.settingsSchema.filter((field) => {
        if (!field.secret) return false;
        const val = secretsCache[makeSecretKey(widget.instanceId, field.key)];
        return !val;
      });
      if (missingFields.length > 0) {
        queue.push({
          instanceId: widget.instanceId,
          widgetName: widget.title || def.name,
          fields: missingFields,
        });
      }
    }
    if (queue.length > 0) {
      set({ missingSecretsQueue: queue });
    }
  },

  dismissMissingSecrets() {
    set({ missingSecretsQueue: [] });
  },
}));
