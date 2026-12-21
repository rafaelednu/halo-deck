import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpCircle,
  Braces,
  ClipboardPaste,
  Code2,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FolderUp,
  Layers,
  Lock,
  Monitor,
  Paintbrush,
  Palette,
  PinOff,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  ShieldCheck,
  Sliders,
  Sparkles,
  Trash2,
  Unlock,
  Upload,
  X,
} from 'lucide-react';
import { WidgetCard } from '../app/WidgetCard.tsx';
import { SecretPromptModal } from '../app/SecretPromptModal.tsx';
import { isTauri, platform } from '../core/platform.ts';
import { getWidgetDefinition } from '../core/registry.ts';
import { resolveWidgetLayer, useHaloStore } from '../core/store.ts';
import { FONT_FAMILY_OPTIONS, resolveWidgetTheme } from '../core/theme.ts';
import { checkForUpdates, downloadAndInstallUpdate } from '../core/updater.ts';
import type {
  AppMode,
  MonitorInfo,
  SettingsField,
  ThemeTokens,
  UpdateInfo,
  WidgetLayerSetting,
  WidgetStyleOverride,
  WidgetVisibilityOptions,
  WindowLayer,
} from '../core/types.ts';
import {
  exportLayout,
  exportWidgetPack,
  importLayout,
  installWidgetPack,
} from '../sdk/index.ts';
import { AddWidgetModal } from './AddWidgetModal.tsx';
import { RulesEditorPanel } from './RulesEditorPanel.tsx';

type PreviewMode = 'widget' | '2560x720' | '1920x1080';
type InspectorTab = 'design' | 'settings' | 'rules' | 'css';
type ThemeEditScope = 'global' | 'widget';

interface CopiedWidgetStyle {
  sourceId: string;
  sourceName: string;
  styleOverride: WidgetStyleOverride;
  customCss: string;
}

export function WidgetStudio() {
  const activeProfileId = useHaloStore((s) => s.activeProfileId);
  const profiles = useHaloStore((s) => s.profiles);
  const activePageIndex = useHaloStore((s) => s.activePageIndex);
  const widgets = useHaloStore((s) => s.widgets);
  const themePresets = useHaloStore((s) => s.themePresets);
  const selectedId = useHaloStore((s) => s.studioSelectedInstanceId);

  const setSelectedId = useHaloStore((s) => s.setStudioSelectedInstanceId);
  const addWidget = useHaloStore((s) => s.addWidget);
  const duplicateWidget = useHaloStore((s) => s.duplicateWidget);
  const removeWidget = useHaloStore((s) => s.removeWidget);
  const toggleWidgetEnabled = useHaloStore((s) => s.toggleWidgetEnabled);
  const assignWidgetMonitor = useHaloStore((s) => s.assignWidgetMonitor);
  const updateWidgetTitle = useHaloStore((s) => s.updateWidgetTitle);
  const updateWidgetLayout = useHaloStore((s) => s.updateWidgetLayout);
  const updateWidgetSettings = useHaloStore((s) => s.updateWidgetSettings);
  const updateWidgetStyleOverride = useHaloStore((s) => s.updateWidgetStyleOverride);
  const updateWidgetCustomCss = useHaloStore((s) => s.updateWidgetCustomCss);
  const applyWidgetStyle = useHaloStore((s) => s.applyWidgetStyle);
  const applyStyleToAllWidgets = useHaloStore((s) => s.applyStyleToAllWidgets);
  const popOutWidget = useHaloStore((s) => s.popOutWidget);
  const dockWidget = useHaloStore((s) => s.dockWidget);
  const updateDesktopBounds = useHaloStore((s) => s.updateDesktopBounds);
  const setWidgetLayer = useHaloStore((s) => s.setWidgetLayer);
  const setWidgetLocked = useHaloStore((s) => s.setWidgetLocked);
  const toggleLockAll = useHaloStore((s) => s.toggleLockAll);
  const centerWidgetOnMonitor = useHaloStore((s) => s.centerWidgetOnMonitor);
  const setAppMode = useHaloStore((s) => s.setAppMode);
  const setGlobalWidgetLayer = useHaloStore((s) => s.setGlobalWidgetLayer);
  const setGlobalTheme = useHaloStore((s) => s.setGlobalTheme);
  const applyThemePreset = useHaloStore((s) => s.applyThemePreset);
  const saveCustomPreset = useHaloStore((s) => s.saveCustomPreset);
  const deleteCustomPreset = useHaloStore((s) => s.deleteCustomPreset);
  const getSecretValue = useHaloStore((s) => s.getSecretValue);
  const setSecretValue = useHaloStore((s) => s.setSecretValue);
  const importLayoutData = useHaloStore((s) => s.importLayoutData);

  const profile = profiles.find((p) => p.id === activeProfileId) ?? profiles[0];
  const selectedWidget =
    widgets.find((w) => w.instanceId === selectedId) ?? widgets[0] ?? null;
  const selectedDefinition = selectedWidget
    ? getWidgetDefinition(selectedWidget.widgetId)
    : undefined;

  const [searchQuery, setSearchQuery] = useState('');
  const [showPicker, setShowPicker] = useState(false);
  const [previewMode, setPreviewMode] = useState<PreviewMode>('widget');
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('design');
  const [themeScope, setThemeScope] = useState<ThemeEditScope>('widget');
  const [monitors, setMonitors] = useState<MonitorInfo[]>([]);
  const [newPresetName, setNewPresetName] = useState('');
  const [revealedSecrets, setRevealedSecrets] = useState<Record<string, boolean>>({});
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [copiedStyle, setCopiedStyle] = useState<CopiedWidgetStyle | null>(null);
  const [updateInfo, setUpdateInfo] = useState<UpdateInfo | null>(null);
  const [checkingUpdates, setCheckingUpdates] = useState(false);
  const [installingUpdate, setInstallingUpdate] = useState(false);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const [stageSize, setStageSize] = useState({ width: 640, height: 420 });

  const runUpdateCheck = async (quiet = false) => {
    setCheckingUpdates(true);
    try {
      const info = await checkForUpdates();
      setUpdateInfo(info);
      if (!quiet) {
        notify(
          info.hasUpdate
            ? `Nueva versión v${info.latestVersion} disponible`
            : `Halo Deck v${info.currentVersion} está actualizado`
        );
      }
    } catch {
      if (!quiet) notify('No se pudo consultar actualizaciones.');
    } finally {
      setCheckingUpdates(false);
    }
  };

  useEffect(() => {
    void platform.windows.listMonitors().then(setMonitors).catch(() => {});
    void runUpdateCheck(true);

    let unlistenCheck: (() => void) | null = null;
    if (isTauri) {
      import('@tauri-apps/api/event')
        .then(({ listen }) =>
          listen('halo-check-updates', () => {
            void runUpdateCheck(false);
          })
        )
        .then((fn) => {
          unlistenCheck = fn;
        })
        .catch(() => {});
    }
    return () => {
      if (unlistenCheck) unlistenCheck();
    };
  }, []);

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const update = () => {
      setStageSize({
        width: Math.max(240, el.clientWidth - 32),
        height: Math.max(200, el.clientHeight - 32),
      });
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const notify = (msg: string) => {
    setStatusMessage(msg);
    setTimeout(() => setStatusMessage(null), 3500);
  };

  const filteredWidgets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return widgets;
    return widgets.filter((w) => {
      const def = getWidgetDefinition(w.widgetId);
      const haystack = `${w.title ?? ''} ${w.widgetId} ${def?.name ?? ''}`.toLowerCase();
      return haystack.includes(q);
    });
  }, [widgets, searchQuery]);

  if (!profile) return null;

  const activeThemeTokens: ThemeTokens =
    themeScope === 'global' || !selectedWidget
      ? profile.globalTheme
      : resolveWidgetTheme(profile.globalTheme, selectedWidget.styleOverride);

  const updateThemeField = <K extends keyof Omit<ThemeTokens, 'visibility'>>(
    key: K,
    value: ThemeTokens[K]
  ) => {
    if (themeScope === 'global' || !selectedWidget) {
      setGlobalTheme({ [key]: value });
    } else {
      updateWidgetStyleOverride(selectedWidget.instanceId, {
        ...(selectedWidget.styleOverride ?? {}),
        [key]: value,
      });
    }
  };

  const updateVisibilityField = (
    key: keyof WidgetVisibilityOptions,
    value: boolean
  ) => {
    if (themeScope === 'global' || !selectedWidget) {
      setGlobalTheme({ visibility: { [key]: value } });
    } else {
      updateWidgetStyleOverride(selectedWidget.instanceId, {
        ...(selectedWidget.styleOverride ?? {}),
        visibility: {
          ...(selectedWidget.styleOverride?.visibility ?? {}),
          [key]: value,
        },
      });
    }
  };

  const handleCopyStyle = (targetWidget = selectedWidget) => {
    if (!targetWidget) return;
    const def = getWidgetDefinition(targetWidget.widgetId);
    const resolved = resolveWidgetTheme(profile.globalTheme, targetWidget.styleOverride);
    const sourceName = targetWidget.title || def?.name || targetWidget.widgetId;
    setCopiedStyle({
      sourceId: targetWidget.instanceId,
      sourceName,
      styleOverride: {
        ...resolved,
        visibility: { ...resolved.visibility },
      },
      customCss: targetWidget.customCss ?? '',
    });
    notify(`Estilo copiado de "${sourceName}".`);
  };

  const handlePasteStyle = (targetWidget = selectedWidget) => {
    if (!copiedStyle) return;
    if (themeScope === 'global' && targetWidget === selectedWidget) {
      setGlobalTheme({
        ...copiedStyle.styleOverride,
        visibility: copiedStyle.styleOverride.visibility
          ? { ...copiedStyle.styleOverride.visibility }
          : undefined,
      });
      notify(`Estilo de "${copiedStyle.sourceName}" aplicado al Tema Global.`);
      return;
    }
    if (!targetWidget) return;
    const def = getWidgetDefinition(targetWidget.widgetId);
    const targetName = targetWidget.title || def?.name || targetWidget.widgetId;
    applyWidgetStyle(targetWidget.instanceId, copiedStyle.styleOverride, copiedStyle.customCss);
    notify(`Estilo pegado en "${targetName}".`);
  };

  const handleApplyCopiedStyleToAll = () => {
    if (!copiedStyle) return;
    applyStyleToAllWidgets(copiedStyle.styleOverride, copiedStyle.customCss);
    notify(`Estilo de "${copiedStyle.sourceName}" aplicado a todos los widgets.`);
  };

  const handleInstallPack = async () => {
    try {
      const opened = await platform.dialog.openFile({
        title: 'Instalar paquete .halowidget',
        filters: [{ name: 'Halo Widget Pack', extensions: ['halowidget', 'zip'] }],
      });
      if (!opened) return;
      const pack = await installWidgetPack(opened.bytes);
      if (pack) {
        addWidget(pack.manifest.id);
        notify(`Widget "${pack.manifest.name}" instalado.`);
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Error instalando paquete .halowidget.');
    }
  };

  const handleExportSelectedWidgetPack = async () => {
    if (!selectedWidget) return;
    try {
      const ok = await exportWidgetPack(selectedWidget.widgetId, selectedWidget);
      if (ok) {
        notify(`Paquete "${selectedWidget.title || selectedWidget.widgetId}.halowidget" exportado (sin secretos).`);
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Error exportando .halowidget.');
    }
  };

  const handleExportLayout = async () => {
    const data = await exportLayout(profile, widgets);
    const saved = await platform.dialog.saveTextFile({
      title: 'Exportar layout de Halo Deck',
      defaultName: `${profile.name.toLowerCase().replace(/\s+/g, '-')}.halolayout`,
      filters: [{ name: 'Halo Layout', extensions: ['halolayout', 'json'] }],
      content: JSON.stringify(data, null, 2),
    });
    if (saved) {
      notify('Layout exportado (sin secretos locales).');
    }
  };

  const handleImportLayout = async () => {
    const opened = await platform.dialog.openFile({
      title: 'Importar layout .halolayout',
      filters: [{ name: 'Halo Layout', extensions: ['halolayout', 'json'] }],
    });
    if (!opened) return;
    const sdkParsed = await importLayout(opened.text);
    if (sdkParsed) {
      importLayoutData(sdkParsed.profile, sdkParsed.widgets);
      notify('Layout importado correctamente.');
      return;
    }
    try {
      const parsed = JSON.parse(opened.text) as {
        profile?: typeof profile;
        widgets?: typeof widgets;
      };
      if (parsed.profile && Array.isArray(parsed.widgets)) {
        importLayoutData(parsed.profile, parsed.widgets);
        notify('Layout importado correctamente.');
      } else {
        notify('Archivo .halolayout inválido.');
      }
    } catch {
      notify('No se pudo leer el archivo .halolayout.');
    }
  };

  const canvasDimensions =
    previewMode === '2560x720'
      ? { width: 2560, height: 720, cols: 24 }
      : { width: 1920, height: 1080, cols: 12 };

  const canvasScale = Math.min(
    stageSize.width / canvasDimensions.width,
    stageSize.height / canvasDimensions.height,
    1
  );

  const activePage = profile.pages[activePageIndex] ?? profile.pages[0];
  const previewPageWidgets = widgets.filter(
    (w) =>
      w.enabled &&
      w.pageId === activePage?.id &&
      ((profile.appMode ?? 'desktop') !== 'hybrid' || !w.poppedOut)
  );

  return (
    <div className="flex h-screen w-screen flex-col bg-slate-950 text-slate-100">
      {/* Studio Top Bar */}
      <header className="flex shrink-0 items-center justify-between border-b border-white/10 bg-slate-900/90 px-4 py-2.5">
        <div className="flex items-center gap-3">
          {!isTauri ? (
            <button
              type="button"
              onClick={() => {
                window.location.hash = '#/';
              }}
              className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs text-slate-200 hover:bg-white/10"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Dashboard</span>
            </button>
          ) : null}
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-sky-500/15 text-sky-400">
              <Sparkles className="h-4 w-4" />
            </div>
            <div>
              <h1 className="text-sm font-semibold leading-tight text-white">
                Halo Deck — Widget Studio
              </h1>
              <p className="text-[11px] text-slate-400">
                Editor visual en vivo · Tema global, widgets de escritorio y secretos aislados
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {statusMessage ? (
            <span className="rounded-full border border-sky-400/30 bg-sky-500/15 px-3 py-1 text-xs text-sky-200">
              {statusMessage}
            </span>
          ) : null}

          {/* App Mode Switcher */}
          <div className="flex items-center gap-1 rounded-lg border border-white/10 bg-slate-950/80 px-2 py-1 text-[11px]">
            <span className="text-slate-400">Modo:</span>
            <select
              value={profile.appMode ?? 'desktop'}
              onChange={(e) => void setAppMode(e.target.value as AppMode)}
              className="bg-transparent font-medium text-sky-300 focus:outline-none"
            >
              <option value="desktop" className="bg-slate-900">Widgets sueltos</option>
              <option value="dashboard" className="bg-slate-900">Edge Dashboard</option>
              <option value="hybrid" className="bg-slate-900">Ambos</option>
            </select>
          </div>

          {/* Global Z-Order Layer */}
          <div className="flex items-center gap-1 rounded-lg border border-white/10 bg-slate-950/80 px-2 py-1 text-[11px]">
            <Layers className="h-3 w-3 text-cyan-400" />
            <select
              value={profile.globalWidgetLayer ?? 'desktop'}
              onChange={(e) => void setGlobalWidgetLayer(e.target.value as WindowLayer)}
              className="bg-transparent font-medium text-slate-200 focus:outline-none"
              title="Capa global de widgets sueltos"
            >
              <option value="desktop" className="bg-slate-900">Sobre el fondo (debajo de apps)</option>
              <option value="normal" className="bg-slate-900">Normal</option>
              <option value="always-on-top" className="bg-slate-900">Siempre encima</option>
            </select>
          </div>

          {/* Lock All */}
          <button
            type="button"
            onClick={() => void toggleLockAll()}
            className="flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] text-slate-200 hover:bg-white/10"
            title="Bloquear o desbloquear todos los widgets"
          >
            {widgets.some((w) => w.enabled && !w.locked) ? (
              <Unlock className="h-3 w-3 text-sky-400" />
            ) : (
              <Lock className="h-3 w-3 text-amber-400" />
            )}
            <span>Fijar todos</span>
          </button>

          {/* Check Updates */}
          <button
            type="button"
            disabled={checkingUpdates}
            onClick={() => void runUpdateCheck(false)}
            className="flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] text-slate-200 hover:bg-white/10 disabled:opacity-50"
            title="Buscar nuevas versiones en GitHub Releases"
          >
            <RefreshCw className={`h-3 w-3 text-emerald-400 ${checkingUpdates ? 'animate-spin' : ''}`} />
            <span>Actualizar</span>
          </button>
        </div>
      </header>

      {updateInfo?.hasUpdate ? (
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-emerald-400/30 bg-emerald-500/15 px-4 py-1.5 text-xs text-emerald-100">
          <div className="flex items-center gap-2">
            <ArrowUpCircle className="h-4 w-4 text-emerald-400" />
            <span>
              ¡Nueva versión <strong>v{updateInfo.latestVersion}</strong> disponible! (Actual: v{updateInfo.currentVersion})
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={installingUpdate}
              onClick={async () => {
                setInstallingUpdate(true);
                try {
                  await downloadAndInstallUpdate(updateInfo, (msg) => notify(msg));
                } catch (err) {
                  notify(err instanceof Error ? err.message : 'Error descargando actualización');
                } finally {
                  setInstallingUpdate(false);
                }
              }}
              className="rounded-lg bg-emerald-400 px-3 py-1 text-[11px] font-semibold text-slate-950 hover:bg-emerald-300 disabled:opacity-60"
            >
              {installingUpdate ? 'Descargando...' : 'Descargar e instalar'}
            </button>
            <button
              type="button"
              onClick={() => setUpdateInfo(null)}
              className="text-[11px] text-emerald-200/80 hover:text-white"
            >
              Ocultar
            </button>
          </div>
        </div>
      ) : null}

      {/* 3-Column Studio Workspace */}
      <div className="grid min-h-0 flex-1 grid-cols-[310px_minmax(0,1fr)_360px]">
        {/* LEFT SIDEBAR: Widgets list + Add + Import/Export */}
        <aside className="flex min-h-0 flex-col border-r border-white/10 bg-slate-900/50">
          <div className="space-y-2.5 border-b border-white/10 p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Widgets ({widgets.length})
              </span>
              <button
                type="button"
                onClick={() => setShowPicker((v) => !v)}
                className="flex items-center gap-1 rounded-lg bg-sky-500 px-2.5 py-1 text-xs font-semibold text-slate-950 transition hover:bg-sky-400"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Añadir Widget</span>
              </button>
            </div>

            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar widget..."
                className="w-full rounded-lg border border-white/10 bg-slate-950/80 py-1.5 pl-8 pr-3 text-xs text-slate-100 placeholder-slate-500 focus:border-sky-400 focus:outline-none"
              />
            </div>
          </div>

          <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-2.5">
              {filteredWidgets.map((w) => {
                const isSelected = selectedWidget?.instanceId === w.instanceId;
                const def = getWidgetDefinition(w.widgetId);
                return (
                  <div
                    key={w.instanceId}
                    onClick={() => setSelectedId(w.instanceId)}
                    className={`cursor-pointer rounded-xl border p-2.5 transition ${
                      isSelected
                        ? 'border-sky-400/60 bg-sky-500/10 shadow-sm'
                        : 'border-white/10 bg-white/[0.02] hover:border-white/20 hover:bg-white/[0.04]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="truncate text-xs font-semibold text-white">
                          {w.title || def?.name || w.widgetId}
                        </div>
                        <div className="truncate text-[10px] text-slate-400">
                          {w.widgetId} · {w.poppedOut ? 'Escritorio' : w.pageId}
                          {w.locked ? ' · Fijo' : ''}
                        </div>
                      </div>

                      {/* On/Off Switch */}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleWidgetEnabled(w.instanceId);
                        }}
                        className={`relative h-5 w-9 shrink-0 rounded-full transition ${
                          w.enabled ? 'bg-sky-500' : 'bg-slate-700'
                        }`}
                        title={w.enabled ? 'Activado' : 'Desactivado'}
                      >
                        <span
                          className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition-transform ${
                            w.enabled ? 'left-[18px]' : 'left-0.5'
                          }`}
                        />
                      </button>
                    </div>

                    <div
                      className="mt-2 flex items-center justify-between gap-1.5"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-1">
                        <Monitor className="h-3 w-3 shrink-0 text-slate-500" />
                        <select
                          value={w.monitorId}
                          onChange={(e) => assignWidgetMonitor(w.instanceId, e.target.value)}
                          className="w-full truncate rounded border border-white/10 bg-slate-950/90 px-1.5 py-0.5 text-[10px] text-slate-300 focus:border-sky-400 focus:outline-none"
                        >
                          {monitors.length === 0 ? (
                            <option value={w.monitorId}>{w.monitorId}</option>
                          ) : (
                            monitors.map((m) => (
                              <option key={m.id} value={m.id}>
                                {m.name}
                              </option>
                            ))
                          )}
                        </select>
                      </div>

                      <div className="flex items-center gap-0.5">
                        {copiedStyle && copiedStyle.sourceId !== w.instanceId ? (
                          <button
                            type="button"
                            onClick={() => {
                              applyWidgetStyle(
                                w.instanceId,
                                copiedStyle.styleOverride,
                                copiedStyle.customCss
                              );
                              notify(
                                `Estilo de "${copiedStyle.sourceName}" pegado en "${w.title || def?.name || w.widgetId}".`
                              );
                            }}
                            className="rounded p-1 text-cyan-300 hover:bg-cyan-500/20 hover:text-cyan-200"
                            title={`Pegar estilo de "${copiedStyle.sourceName}"`}
                          >
                            <ClipboardPaste className="h-3.5 w-3.5" />
                          </button>
                        ) : null}
                        <button
                          type="button"
                          onClick={() => void setWidgetLocked(w.instanceId, !w.locked)}
                          className={`rounded p-1 hover:bg-white/10 ${
                            w.locked ? 'text-amber-300' : 'text-slate-400 hover:text-amber-200'
                          }`}
                          title={w.locked ? 'Desbloquear posición/tamaño' : 'Fijar posición y tamaño'}
                        >
                          {w.locked ? (
                            <Lock className="h-3.5 w-3.5" />
                          ) : (
                            <Unlock className="h-3.5 w-3.5" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            w.poppedOut
                              ? void dockWidget(w.instanceId)
                              : void popOutWidget(w.instanceId)
                          }
                          className="rounded p-1 text-slate-400 hover:bg-white/10 hover:text-cyan-300"
                          title={
                            w.poppedOut ? 'Volver al Dashboard' : 'Desprender al escritorio'
                          }
                        >
                          {w.poppedOut ? (
                            <PinOff className="h-3.5 w-3.5" />
                          ) : (
                            <ExternalLink className="h-3.5 w-3.5" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => duplicateWidget(w.instanceId)}
                          className="rounded p-1 text-slate-400 hover:bg-white/10 hover:text-emerald-300"
                          title="Duplicar"
                        >
                          <Copy className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => removeWidget(w.instanceId)}
                          className="rounded p-1 text-slate-400 hover:bg-rose-500/20 hover:text-rose-300"
                          title="Eliminar"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

          {/* Import / Export Footer */}
          <div className="space-y-2 border-t border-white/10 bg-slate-900/80 p-3">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Importar / Exportar
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                onClick={() => void handleInstallPack()}
                className="flex flex-col items-center justify-center gap-1 rounded-lg border border-white/10 bg-white/[0.03] px-1.5 py-2 text-[10px] text-slate-200 hover:border-sky-400/40 hover:bg-sky-500/10"
              >
                <FolderUp className="h-3.5 w-3.5 text-sky-400" />
                <span>.halowidget</span>
              </button>
              <button
                type="button"
                onClick={() => void handleImportLayout()}
                className="flex flex-col items-center justify-center gap-1 rounded-lg border border-white/10 bg-white/[0.03] px-1.5 py-2 text-[10px] text-slate-200 hover:border-sky-400/40 hover:bg-sky-500/10"
              >
                <Upload className="h-3.5 w-3.5 text-cyan-400" />
                <span>Importar</span>
              </button>
              <button
                type="button"
                onClick={() => void handleExportLayout()}
                className="flex flex-col items-center justify-center gap-1 rounded-lg border border-white/10 bg-white/[0.03] px-1.5 py-2 text-[10px] text-slate-200 hover:border-sky-400/40 hover:bg-sky-500/10"
              >
                <Download className="h-3.5 w-3.5 text-emerald-400" />
                <span>Exportar</span>
              </button>
            </div>
          </div>
        </aside>

        {/* CENTER CANVAS: Live Preview */}
        <section className="flex min-h-0 flex-col bg-[radial-gradient(ellipse_at_center,#111d33_0%,#070b13_70%)]">
          <div className="flex shrink-0 items-center justify-between border-b border-white/10 bg-slate-950/60 px-4 py-2">
            <div className="flex items-center gap-1.5">
              {(
                [
                  { id: 'widget', label: 'Widget seleccionado' },
                  { id: '2560x720', label: 'Edge 2560×720' },
                  { id: '1920x1080', label: 'Monitor 1080p' },
                ] as { id: PreviewMode; label: string }[]
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setPreviewMode(tab.id)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                    previewMode === tab.id
                      ? 'bg-sky-500 text-slate-950'
                      : 'bg-white/5 text-slate-300 hover:bg-white/10'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2 text-[11px] text-slate-400">
              <Layers className="h-3.5 w-3.5 text-sky-400" />
              <span>
                Vista previa en vivo ({themeScope === 'global' ? 'Tema Global' : 'Override Widget'})
              </span>
            </div>
          </div>

          <div
            ref={stageRef}
            className="flex min-h-0 flex-1 items-center justify-center overflow-hidden p-4"
          >
            {previewMode === 'widget' ? (
              selectedWidget ? (
                <div
                  style={{
                    width: `${Math.min(
                      stageSize.width,
                      Math.min(640, Math.max(300, selectedWidget.layout.w * 48))
                    )}px`,
                    height: `${Math.min(
                      stageSize.height,
                      Math.min(440, Math.max(220, selectedWidget.layout.h * 58))
                    )}px`,
                  }}
                  className="max-h-full max-w-full transition-all duration-200"
                >
                  <WidgetCard
                    instance={selectedWidget}
                    globalTheme={profile.globalTheme}
                    isEditMode={false}
                    showEditOverlay={false}
                  />
                </div>
              ) : (
                <div className="text-xs text-slate-400">
                  Selecciona o añade un widget para previsualizarlo.
                </div>
              )
            ) : (
              <div
                style={{
                  width: `${canvasDimensions.width * canvasScale}px`,
                  height: `${canvasDimensions.height * canvasScale}px`,
                }}
                className="relative overflow-hidden rounded-2xl border border-white/15 bg-[radial-gradient(ellipse_at_top,#13233f_0%,#090d16_65%)] shadow-2xl"
              >
                <div
                  style={{
                    width: `${canvasDimensions.width}px`,
                    height: `${canvasDimensions.height}px`,
                    transform: `scale(${canvasScale})`,
                    transformOrigin: 'top left',
                  }}
                  className="grid gap-3 p-4"
                >
                  <div
                    className="grid h-full w-full gap-3"
                    style={{
                      gridTemplateColumns: `repeat(${canvasDimensions.cols}, minmax(0, 1fr))`,
                      gridAutoRows: previewMode === '2560x720' ? '78px' : '110px',
                    }}
                  >
                    {previewPageWidgets.map((w) => {
                      const colSpan =
                        previewMode === '2560x720'
                          ? w.layout.w
                          : Math.max(3, Math.min(12, Math.round(w.layout.w / 2)));
                      const colStart =
                        previewMode === '2560x720'
                          ? w.layout.x + 1
                          : Math.min(12 - colSpan + 1, Math.floor(w.layout.x / 2) + 1);
                      return (
                        <div
                          key={w.instanceId}
                          onClick={() => setSelectedId(w.instanceId)}
                          style={{
                            gridColumn: `${colStart} / span ${colSpan}`,
                            gridRow: `${w.layout.y + 1} / span ${w.layout.h}`,
                          }}
                          className={`cursor-pointer rounded-2xl transition ${
                            selectedWidget?.instanceId === w.instanceId
                              ? 'ring-2 ring-sky-400'
                              : ''
                          }`}
                        >
                          <WidgetCard
                            instance={w}
                            globalTheme={profile.globalTheme}
                            isEditMode={false}
                            showEditOverlay={false}
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </div>
        </section>

        {/* RIGHT INSPECTOR: Design | Widget Settings | Rules | Custom CSS */}
        <aside className="flex min-h-0 flex-col border-l border-white/10 bg-slate-900/60">
          <div className="grid shrink-0 grid-cols-4 border-b border-white/10 bg-slate-950/60 p-1.5">
            {(
              [
                { id: 'design', label: 'Diseño', icon: Palette },
                { id: 'settings', label: 'Ajustes', icon: Sliders },
                { id: 'rules', label: 'Reglas', icon: Braces },
                { id: 'css', label: 'CSS', icon: Code2 },
              ] as const
            ).map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setInspectorTab(id)}
                className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-medium transition ${
                  inspectorTab === id
                    ? 'bg-sky-500/20 text-sky-300'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{label}</span>
              </button>
            ))}
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto p-4">
            {inspectorTab === 'design' ? (
              <div className="space-y-5">
                {/* Global vs Widget override toggle */}
                <div className="space-y-2 rounded-xl border border-white/10 bg-white/[0.03] p-3">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Alcance de edición
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setThemeScope('global')}
                      className={`rounded-lg py-1.5 text-xs font-medium transition ${
                        themeScope === 'global'
                          ? 'bg-sky-500 text-slate-950'
                          : 'bg-white/5 text-slate-300 hover:bg-white/10'
                      }`}
                    >
                      Tema Global
                    </button>
                    <button
                      type="button"
                      disabled={!selectedWidget}
                      onClick={() => setThemeScope('widget')}
                      className={`rounded-lg py-1.5 text-xs font-medium transition disabled:opacity-40 ${
                        themeScope === 'widget'
                          ? 'bg-sky-500 text-slate-950'
                          : 'bg-white/5 text-slate-300 hover:bg-white/10'
                      }`}
                    >
                      Este Widget
                    </button>
                  </div>

                  {themeScope === 'widget' && selectedWidget?.styleOverride ? (
                    <button
                      type="button"
                      onClick={() =>
                        updateWidgetStyleOverride(selectedWidget.instanceId, undefined)
                      }
                      className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-amber-400/30 bg-amber-500/10 py-1.5 text-[11px] font-medium text-amber-200 hover:bg-amber-500/20"
                    >
                      <RotateCcw className="h-3 w-3" />
                      <span>Restaurar al tema global</span>
                    </button>
                  ) : null}

                  {/* Copy / Paste Style Controls */}
                  {selectedWidget ? (
                    <div className="space-y-1.5 border-t border-white/10 pt-2">
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleCopyStyle(selectedWidget)}
                          className="flex items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-white/5 py-1.5 text-[11px] font-medium text-slate-200 transition hover:border-sky-400/40 hover:bg-sky-500/15 hover:text-sky-200"
                          title="Copiar colores, opacidad, blur, bordes, tipografía, visibilidad y CSS propio de este widget"
                        >
                          <Paintbrush className="h-3 w-3 text-sky-400" />
                          <span>Copiar estilo</span>
                        </button>
                        <button
                          type="button"
                          disabled={!copiedStyle}
                          onClick={() => handlePasteStyle(selectedWidget)}
                          className={`flex items-center justify-center gap-1.5 rounded-lg border py-1.5 text-[11px] font-medium transition disabled:cursor-not-allowed disabled:opacity-40 ${
                            copiedStyle
                              ? 'border-cyan-400/40 bg-cyan-500/15 text-cyan-200 hover:bg-cyan-500/25'
                              : 'border-white/10 bg-white/5 text-slate-400'
                          }`}
                          title={
                            copiedStyle
                              ? themeScope === 'global'
                                ? `Pegar estilo de "${copiedStyle.sourceName}" en el Tema Global`
                                : `Pegar estilo de "${copiedStyle.sourceName}" en este widget`
                              : 'Primero copia el estilo de un widget'
                          }
                        >
                          <ClipboardPaste className="h-3 w-3" />
                          <span>Pegar estilo</span>
                        </button>
                      </div>

                      {copiedStyle ? (
                        <div className="flex items-center justify-between gap-1.5 rounded-lg border border-cyan-400/25 bg-cyan-500/[0.08] px-2 py-1 text-[10px] text-cyan-200">
                          <span className="truncate">
                            Copiado: <strong>{copiedStyle.sourceName}</strong>
                          </span>
                          <div className="flex shrink-0 items-center gap-1">
                            <button
                              type="button"
                              onClick={handleApplyCopiedStyleToAll}
                              className="rounded bg-cyan-400/20 px-1.5 py-0.5 font-medium text-cyan-100 hover:bg-cyan-400/35"
                              title="Aplicar este estilo a todos los widgets"
                            >
                              A todos
                            </button>
                            <button
                              type="button"
                              onClick={() => setCopiedStyle(null)}
                              className="rounded p-0.5 text-cyan-300/80 hover:bg-white/10 hover:text-white"
                              title="Limpiar estilo copiado"
                            >
                              <X className="h-3 w-3" />
                            </button>
                          </div>
                        </div>
                      ) : null}
                    </div>
                  ) : null}
                </div>

                {/* Window Layer, Lock & Desktop Bounds */}
                {selectedWidget ? (
                  <div className="space-y-2.5 rounded-xl border border-white/10 bg-white/[0.03] p-3">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                        Ventana y Posición (Escritorio)
                      </span>
                      <span className="text-[10px] text-sky-300">
                        {resolveWidgetLayer(selectedWidget, profile) === 'desktop'
                          ? 'Fondo'
                          : resolveWidgetLayer(selectedWidget, profile) === 'always-on-top'
                          ? 'Encima'
                          : 'Normal'}
                      </span>
                    </div>

                    <div className="space-y-1">
                      <label className="block text-[11px] text-slate-300">
                        Capa en pantalla (Z-Order)
                      </label>
                      <select
                        value={selectedWidget.layer ?? 'inherit'}
                        onChange={(e) =>
                          void setWidgetLayer(
                            selectedWidget.instanceId,
                            e.target.value as WidgetLayerSetting
                          )
                        }
                        className="w-full rounded-lg border border-white/10 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100 focus:border-sky-400 focus:outline-none"
                      >
                        <option value="inherit">
                          Usar global ({profile.globalWidgetLayer ?? 'desktop'})
                        </option>
                        <option value="desktop">Sobre el fondo (debajo de apps · Win+D)</option>
                        <option value="normal">Ventana normal (respeta foco)</option>
                        <option value="always-on-top">Siempre encima de todo</option>
                      </select>
                    </div>

                    <label className="flex cursor-pointer items-center justify-between rounded-lg border border-white/10 bg-slate-950/60 px-2.5 py-1.5 text-xs">
                      <span className="text-slate-200">Fijar posición y tamaño</span>
                      <input
                        type="checkbox"
                        checked={Boolean(selectedWidget.locked)}
                        onChange={(e) =>
                          void setWidgetLocked(selectedWidget.instanceId, e.target.checked)
                        }
                        className="h-4 w-4 accent-sky-400"
                      />
                    </label>

                    <div className="grid grid-cols-2 gap-2 text-[11px]">
                      {(
                        [
                          ['x', 'Posición X'],
                          ['y', 'Posición Y'],
                          ['width', 'Ancho (px)'],
                          ['height', 'Alto (px)'],
                        ] as const
                      ).map(([field, label]) => {
                        const bounds = selectedWidget.desktopBounds ?? {
                          x: 40,
                          y: 40,
                          width: 380,
                          height: 260,
                        };
                        return (
                          <label key={field} className="space-y-0.5">
                            <span className="block text-[10px] text-slate-400">{label}</span>
                            <input
                              type="number"
                              value={bounds[field]}
                              onChange={(e) => {
                                const val = parseInt(e.target.value, 10) || 0;
                                updateDesktopBounds(selectedWidget.instanceId, {
                                  ...bounds,
                                  [field]: val,
                                });
                              }}
                              className="w-full rounded border border-white/10 bg-slate-950 px-2 py-1 text-xs text-slate-100 focus:border-sky-400 focus:outline-none"
                            />
                          </label>
                        );
                      })}
                    </div>

                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          void centerWidgetOnMonitor(
                            selectedWidget.instanceId,
                            selectedWidget.monitorId
                          )
                        }
                        className="flex-1 rounded-lg border border-white/10 bg-white/5 py-1.5 text-[11px] font-medium text-slate-200 hover:bg-white/10"
                      >
                        Centrar en {selectedWidget.monitorId}
                      </button>
                      {selectedWidget.poppedOut ? (
                        <button
                          type="button"
                          onClick={async () => {
                            await dockWidget(selectedWidget.instanceId);
                            await popOutWidget(selectedWidget.instanceId);
                            notify('Posición y tamaño aplicados.');
                          }}
                          className="rounded-lg bg-sky-500/20 px-2.5 py-1.5 text-[11px] font-medium text-sky-200 hover:bg-sky-500/30"
                        >
                          Aplicar
                        </button>
                      ) : null}
                    </div>
                  </div>
                ) : null}

                {/* Presets */}
                <div className="space-y-2">
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Presets de Tema
                  </label>
                  <div className="flex gap-1.5">
                    <select
                      value={profile.themePresetId}
                      onChange={(e) => applyThemePreset(e.target.value)}
                      className="flex-1 rounded-lg border border-white/10 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100 focus:border-sky-400 focus:outline-none"
                    >
                      <option value="custom">Personalizado</option>
                      {themePresets.map((preset) => (
                        <option key={preset.id} value={preset.id}>
                          {preset.name}
                        </option>
                      ))}
                    </select>
                    {themePresets.some(
                      (p) => !p.builtIn && p.id === profile.themePresetId
                    ) ? (
                      <button
                        type="button"
                        onClick={() => deleteCustomPreset(profile.themePresetId)}
                        className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-2 text-rose-300 hover:bg-rose-500/20"
                        title="Eliminar preset propio"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    ) : null}
                  </div>

                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={newPresetName}
                      onChange={(e) => setNewPresetName(e.target.value)}
                      placeholder="Nombre del nuevo preset..."
                      className="flex-1 rounded-lg border border-white/10 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100 placeholder-slate-500 focus:border-sky-400 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        saveCustomPreset(newPresetName);
                        setNewPresetName('');
                        notify('Preset guardado.');
                      }}
                      className="flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs text-slate-200 hover:bg-white/10"
                    >
                      <Save className="h-3.5 w-3.5 text-sky-400" />
                      <span>Guardar</span>
                    </button>
                  </div>
                </div>

                {/* Colors */}
                <div className="space-y-2.5">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Colores
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {(
                      [
                        ['backgroundColor', 'Fondo'],
                        ['accentColor', 'Acento'],
                        ['textColor', 'Texto'],
                        ['mutedColor', 'Secundario'],
                        ['borderColor', 'Borde'],
                      ] as [keyof Omit<ThemeTokens, 'visibility'>, string][]
                    ).map(([key, label]) => (
                      <label
                        key={key}
                        className="flex items-center justify-between rounded-lg border border-white/10 bg-slate-950/70 px-2.5 py-1.5 text-xs"
                      >
                        <span className="text-slate-300">{label}</span>
                        <input
                          type="color"
                          value={String(activeThemeTokens[key])}
                          onChange={(e) => updateThemeField(key, e.target.value as never)}
                          className="h-5 w-7 cursor-pointer rounded border-0 bg-transparent p-0"
                        />
                      </label>
                    ))}
                  </div>
                </div>

                {/* Sliders */}
                <div className="space-y-3">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Superficie y Geometría
                  </div>
                  {(
                    [
                      ['opacity', 'Opacidad', 0.1, 1, 0.02, ''],
                      ['blur', 'Desenfoque (Blur)', 0, 32, 1, 'px'],
                      ['borderRadius', 'Border Radius', 0, 32, 1, 'px'],
                      ['borderWidth', 'Grosor de Borde', 0, 3, 1, 'px'],
                      ['borderOpacity', 'Opacidad Borde', 0, 1, 0.02, ''],
                      ['fontSizeScale', 'Escala Fuente', 0.75, 1.5, 0.05, '×'],
                      ['padding', 'Espaciado (Padding)', 6, 28, 1, 'px'],
                    ] as const
                  ).map(([key, label, min, max, step, unit]) => {
                    const val = Number(activeThemeTokens[key]);
                    return (
                      <div key={key} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-slate-300">{label}</span>
                          <span className="font-mono text-[11px] text-sky-300">
                            {val}
                            {unit}
                          </span>
                        </div>
                        <input
                          type="range"
                          min={min}
                          max={max}
                          step={step}
                          value={val}
                          onChange={(e) =>
                            updateThemeField(key, parseFloat(e.target.value) as never)
                          }
                          className="h-1.5 w-full cursor-pointer accent-sky-400"
                        />
                      </div>
                    );
                  })}
                </div>

                {/* Font family */}
                <div className="space-y-1.5">
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Tipografía
                  </label>
                  <select
                    value={activeThemeTokens.fontFamily}
                    onChange={(e) => updateThemeField('fontFamily', e.target.value)}
                    className="w-full rounded-lg border border-white/10 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100 focus:border-sky-400 focus:outline-none"
                  >
                    {FONT_FAMILY_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Sub-element toggles */}
                <div className="space-y-2">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Sub-elementos del Widget
                  </div>
                  {(
                    [
                      ['showHeader', 'Mostrar cabecera'],
                      ['showBorder', 'Mostrar borde'],
                      ['showShadow', 'Mostrar sombra'],
                      ['showFooter', 'Mostrar pie de tarjeta'],
                      ['compactMode', 'Modo compacto'],
                    ] as [keyof WidgetVisibilityOptions, string][]
                  ).map(([key, label]) => {
                    const checked = activeThemeTokens.visibility[key];
                    return (
                      <label
                        key={key}
                        className="flex cursor-pointer items-center justify-between rounded-lg border border-white/10 bg-white/[0.02] px-3 py-2 text-xs"
                      >
                        <span className="text-slate-200">{label}</span>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => updateVisibilityField(key, e.target.checked)}
                          className="h-4 w-4 rounded accent-sky-400"
                        />
                      </label>
                    );
                  })}
                </div>
              </div>
            ) : null}

            {inspectorTab === 'settings' ? (
              selectedWidget ? (
                <div className="space-y-4">
                  <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      Título del widget
                    </label>
                    <button
                      type="button"
                      onClick={() => void handleExportSelectedWidgetPack()}
                      className="inline-flex items-center gap-1 rounded-lg border border-emerald-400/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-300 hover:bg-emerald-500/20"
                      title="Exportar este widget como paquete .halowidget (sin secretos)"
                    >
                      <Download className="h-3 w-3" />
                      <span>Exportar .halowidget</span>
                    </button>
                  </div>
                    <input
                      type="text"
                      value={selectedWidget.title ?? ''}
                      onChange={(e) =>
                        updateWidgetTitle(selectedWidget.instanceId, e.target.value)
                      }
                      placeholder={selectedDefinition?.name ?? selectedWidget.widgetId}
                      className="w-full rounded-lg border border-white/10 bg-slate-950 px-3 py-2 text-xs text-white focus:border-sky-400 focus:outline-none"
                    />
                  </div>

                  {!selectedDefinition || selectedDefinition.settingsSchema.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-white/10 p-4 text-center text-xs text-slate-400">
                      Este widget no tiene campos configurables adicionales.
                    </div>
                  ) : (
                    <div className="space-y-3.5">
                      {selectedDefinition.settingsSchema.map((field: SettingsField) => {
                        if (field.secret) {
                          const secretVal = getSecretValue(selectedWidget.instanceId, field.key);
                          const secretKey = `${selectedWidget.instanceId}:${field.key}`;
                          const shown = Boolean(revealedSecrets[secretKey]);
                          return (
                            <div
                              key={field.key}
                              className="space-y-1.5 rounded-xl border border-emerald-500/20 bg-emerald-500/[0.04] p-3"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <label className="text-xs font-medium text-slate-200">
                                  {field.label}
                                </label>
                                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] text-emerald-300">
                                  <ShieldCheck className="h-3 w-3" />
                                  Guardado solo localmente (tauri-plugin-store)
                                </span>
                              </div>
                              <div className="relative">
                                <input
                                  type={shown ? 'text' : 'password'}
                                  value={secretVal}
                                  onChange={(e) =>
                                    void setSecretValue(
                                      selectedWidget.instanceId,
                                      field.key,
                                      e.target.value
                                    )
                                  }
                                  placeholder={field.placeholder ?? 'Token secreto local...'}
                                  className="w-full rounded-lg border border-white/15 bg-slate-950 px-3 py-2 pr-9 text-xs text-white focus:border-emerald-400 focus:outline-none"
                                />
                                <button
                                  type="button"
                                  onClick={() =>
                                    setRevealedSecrets((prev) => ({
                                      ...prev,
                                      [secretKey]: !prev[secretKey],
                                    }))
                                  }
                                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                                >
                                  {shown ? (
                                    <EyeOff className="h-3.5 w-3.5" />
                                  ) : (
                                    <Eye className="h-3.5 w-3.5" />
                                  )}
                                </button>
                              </div>
                              {field.description ? (
                                <p className="text-[11px] text-slate-400">{field.description}</p>
                              ) : null}
                            </div>
                          );
                        }

                        const rawVal =
                          selectedWidget.settings[field.key] ?? field.defaultValue;

                        if (field.type === 'boolean') {
                          return (
                            <label
                              key={field.key}
                              className="flex cursor-pointer items-center justify-between rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2.5"
                            >
                              <div>
                                <div className="text-xs font-medium text-slate-200">
                                  {field.label}
                                </div>
                                {field.description ? (
                                  <div className="text-[11px] text-slate-400">
                                    {field.description}
                                  </div>
                                ) : null}
                              </div>
                              <input
                                type="checkbox"
                                checked={Boolean(rawVal)}
                                onChange={(e) =>
                                  updateWidgetSettings(selectedWidget.instanceId, {
                                    [field.key]: e.target.checked,
                                  })
                                }
                                className="h-4 w-4 rounded accent-sky-400"
                              />
                            </label>
                          );
                        }

                        if (field.type === 'select') {
                          return (
                            <div key={field.key} className="space-y-1">
                              <label className="block text-xs font-medium text-slate-300">
                                {field.label}
                              </label>
                              <select
                                value={String(rawVal ?? '')}
                                onChange={(e) =>
                                  updateWidgetSettings(selectedWidget.instanceId, {
                                    [field.key]: e.target.value,
                                  })
                                }
                                className="w-full rounded-lg border border-white/10 bg-slate-950 px-2.5 py-2 text-xs text-white focus:border-sky-400 focus:outline-none"
                              >
                                {(field.options ?? []).map((opt) => (
                                  <option key={opt.value} value={opt.value}>
                                    {opt.label}
                                  </option>
                                ))}
                              </select>
                            </div>
                          );
                        }

                        if (field.type === 'color') {
                          return (
                            <label
                              key={field.key}
                              className="flex items-center justify-between rounded-lg border border-white/10 bg-slate-950 px-3 py-2 text-xs"
                            >
                              <span className="text-slate-200">{field.label}</span>
                              <input
                                type="color"
                                value={String(rawVal ?? '#38BDF8')}
                                onChange={(e) =>
                                  updateWidgetSettings(selectedWidget.instanceId, {
                                    [field.key]: e.target.value,
                                  })
                                }
                                className="h-6 w-8 cursor-pointer border-0 bg-transparent p-0"
                              />
                            </label>
                          );
                        }

                        return (
                          <div key={field.key} className="space-y-1">
                            <label className="block text-xs font-medium text-slate-300">
                              {field.label}
                            </label>
                            <input
                              type={
                                field.type === 'number'
                                  ? 'number'
                                  : field.type === 'url'
                                  ? 'url'
                                  : 'text'
                              }
                              min={field.min}
                              max={field.max}
                              step={field.step}
                              value={String(rawVal ?? '')}
                              placeholder={field.placeholder}
                              onChange={(e) =>
                                updateWidgetSettings(selectedWidget.instanceId, {
                                  [field.key]:
                                    field.type === 'number'
                                      ? Number(e.target.value)
                                      : e.target.value,
                                })
                              }
                              className="w-full rounded-lg border border-white/10 bg-slate-950 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-sky-400 focus:outline-none"
                            />
                            {field.description ? (
                              <p className="text-[11px] text-slate-400">{field.description}</p>
                            ) : null}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              ) : (
                <div className="text-xs text-slate-400">
                  Selecciona un widget para editar sus ajustes.
                </div>
              )
            ) : null}

            {inspectorTab === 'rules' ? (
              selectedWidget ? (
                <RulesEditorPanel
                  rulesJson={
                    typeof selectedWidget.settings.rulesJson === 'string'
                      ? selectedWidget.settings.rulesJson
                      : ''
                  }
                  onChange={(nextJson) =>
                    updateWidgetSettings(selectedWidget.instanceId, { rulesJson: nextJson })
                  }
                />
              ) : (
                <div className="text-xs text-slate-400">
                  Selecciona un widget para editar sus reglas JSON.
                </div>
              )
            ) : null}

            {inspectorTab === 'css' ? (
              selectedWidget ? (
                <div className="flex h-full flex-col space-y-3">
                  <div className="rounded-xl border border-white/10 bg-white/[0.03] p-2.5 text-[11px] text-slate-300">
                    El CSS se aísla automáticamente bajo{' '}
                    <code className="rounded bg-white/10 px-1 py-0.5 text-sky-300">
                      [data-widget-instance="{selectedWidget.instanceId}"]
                    </code>
                    . Usa <code className="rounded bg-white/10 px-1 py-0.5">:scope</code> para apuntar a la tarjeta raíz.
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        updateWidgetCustomCss(
                          selectedWidget.instanceId,
                          `:scope {\n  box-shadow: 0 0 24px rgba(56, 189, 248, 0.25);\n}`
                        )
                      }
                      className="rounded-lg border border-white/10 bg-white/5 px-2 py-1 text-[10px] text-slate-300 hover:bg-white/10"
                    >
                      Glow Neón
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        updateWidgetCustomCss(
                          selectedWidget.instanceId,
                          `:scope * {\n  font-variant-numeric: tabular-nums;\n}`
                        )
                      }
                      className="rounded-lg border border-white/10 bg-white/5 px-2 py-1 text-[10px] text-slate-300 hover:bg-white/10"
                    >
                      Números Tabulares
                    </button>
                    <button
                      type="button"
                      onClick={() => updateWidgetCustomCss(selectedWidget.instanceId, '')}
                      className="rounded-lg border border-white/10 bg-white/5 px-2 py-1 text-[10px] text-rose-300 hover:bg-rose-500/10"
                    >
                      Limpiar CSS
                    </button>
                  </div>

                  <textarea
                    value={selectedWidget.customCss ?? ''}
                    onChange={(e) =>
                      updateWidgetCustomCss(selectedWidget.instanceId, e.target.value)
                    }
                    placeholder={`:scope {\n  /* Tu CSS aislado */\n}`}
                    spellCheck={false}
                    className="min-h-[260px] flex-1 resize-none rounded-xl border border-white/15 bg-slate-950 p-3 font-mono text-xs leading-relaxed text-sky-100 placeholder-slate-600 focus:border-sky-400 focus:outline-none"
                  />
                </div>
              ) : (
                <div className="text-xs text-slate-400">
                  Selecciona un widget para editar su CSS propio.
                </div>
              )
            ) : null}
          </div>
        </aside>
      </div>

      <AddWidgetModal
        open={showPicker}
        onClose={() => setShowPicker(false)}
        onNotify={notify}
        onAddTemplate={(widgetId, overrides) => {
          const created = addWidget(widgetId);
          if (overrides?.title) {
            updateWidgetTitle(created.instanceId, overrides.title);
          }
          if (overrides?.layout) {
            updateWidgetLayout([
              {
                i: created.instanceId,
                x: created.layout.x,
                y: created.layout.y,
                w: overrides.layout.w,
                h: overrides.layout.h,
              },
            ]);
          }
          if (overrides?.settings) {
            updateWidgetSettings(created.instanceId, overrides.settings);
          }
          setSelectedId(created.instanceId);
        }}
      />

      <SecretPromptModal />
    </div>
  );
}
