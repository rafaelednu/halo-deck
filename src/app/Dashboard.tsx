import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Lock,
  Monitor,
  Palette,
  Pencil,
  Plus,
  Power,
  Sliders,
  Sparkles,
} from 'lucide-react';
import {
  GridLayout,
  verticalCompactor,
  type Layout,
  type LayoutItem,
} from 'react-grid-layout';
import { isTauri, platform } from '../core/platform.ts';
import { getAllWidgets, getWidgetDefinition } from '../core/registry.ts';
import { useHaloStore } from '../core/store.ts';
import type { GridLayoutItem, MonitorInfo, ResolutionPreset } from '../core/types.ts';
import { SecretPromptModal } from './SecretPromptModal.tsx';
import { WidgetCard } from './WidgetCard.tsx';

export function Dashboard() {
  const activeProfileId = useHaloStore((s) => s.activeProfileId);
  const profiles = useHaloStore((s) => s.profiles);
  const activePageIndex = useHaloStore((s) => s.activePageIndex);
  const editMode = useHaloStore((s) => s.editMode);
  const widgets = useHaloStore((s) => s.widgets);

  const setEditMode = useHaloStore((s) => s.setEditMode);
  const setActivePageIndex = useHaloStore((s) => s.setActivePageIndex);
  const addPage = useHaloStore((s) => s.addPage);
  const setActiveProfile = useHaloStore((s) => s.setActiveProfile);
  const addWidget = useHaloStore((s) => s.addWidget);
  const updateWidgetLayout = useHaloStore((s) => s.updateWidgetLayout);
  const setMonitor = useHaloStore((s) => s.setMonitor);
  const setResolutionPreset = useHaloStore((s) => s.setResolutionPreset);
  const setAppMode = useHaloStore((s) => s.setAppMode);

  const profile = profiles.find((p) => p.id === activeProfileId) ?? profiles[0];
  const pages = profile?.pages ?? [{ id: 'page-1', name: 'Principal' }];
  const currentPage = pages[activePageIndex] ?? pages[0];

  const [monitors, setMonitors] = useState<MonitorInfo[]>([]);
  const [autostartOn, setAutostartOn] = useState(false);
  const [showAddMenu, setShowAddMenu] = useState(false);
  const [showSystemMenu, setShowSystemMenu] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const [containerSize, setContainerSize] = useState({ width: 1280, height: 720 });
  const touchStartX = useRef<number | null>(null);

  useEffect(() => {
    void platform.windows.listMonitors().then(setMonitors).catch(() => {});
    void platform.windows.isAutostartEnabled().then(setAutostartOn).catch(() => {});
  }, []);

  useEffect(() => {
    const onToast = (ev: Event) => {
      const detail = (ev as CustomEvent<string>).detail;
      if (!detail) return;
      setToastMsg(detail);
      setTimeout(() => setToastMsg(null), 3200);
    };
    window.addEventListener('halo-toast', onToast);
    return () => window.removeEventListener('halo-toast', onToast);
  }, []);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const update = () => {
      setContainerSize({
        width: Math.max(320, el.clientWidth),
        height: Math.max(320, el.clientHeight),
      });
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const isUltrawideEdge = useMemo(() => {
    if (!profile) return true;
    if (profile.resolutionPreset === '2560x720') return true;
    if (profile.resolutionPreset === '1920x1080') return false;
    return (
      (containerSize.width >= 2100 && containerSize.height <= 900) ||
      containerSize.width / Math.max(1, containerSize.height) >= 2.35
    );
  }, [profile, containerSize]);

  const cols = isUltrawideEdge ? 24 : 12;
  const maxRows = isUltrawideEdge ? 8 : 10;
  const margin = useMemo<[number, number]>(
    () => (isUltrawideEdge ? [10, 10] : [14, 14]),
    [isUltrawideEdge]
  );
  const rowHeight = useMemo(() => {
    const targetRows = 8;
    const usableHeight = Math.max(360, containerSize.height - 16);
    const computed = Math.floor((usableHeight - margin[1] * (targetRows + 1)) / targetRows);
    return isUltrawideEdge ? Math.max(54, Math.min(92, computed)) : Math.max(66, Math.min(115, computed));
  }, [isUltrawideEdge, containerSize.height, margin]);

  const pageWidgets = useMemo(() => {
    if (!profile || !currentPage) return [];
    const mode = profile.appMode ?? 'desktop';
    return widgets.filter(
      (w) =>
        w.enabled &&
        w.pageId === currentPage.id &&
        (mode !== 'hybrid' || !w.poppedOut)
    );
  }, [widgets, profile, currentPage]);

  const gridLayout: Layout = useMemo(() => {
    return pageWidgets.map((w): LayoutItem => {
      const def = getWidgetDefinition(w.widgetId);
      if (isUltrawideEdge) {
        return {
          i: w.instanceId,
          x: Math.max(0, Math.min(24 - w.layout.w, w.layout.x)),
          y: Math.max(0, w.layout.y),
          w: Math.max(2, Math.min(24, w.layout.w)),
          h: Math.max(2, w.layout.h),
          minW: def?.minSize?.w ?? 2,
          minH: def?.minSize?.h ?? 2,
          maxW: def?.maxSize?.w ?? 24,
          maxH: def?.maxSize?.h ?? 12,
        };
      }
      const scaledW = Math.max(3, Math.min(12, Math.round(w.layout.w / 2)));
      const scaledX = Math.max(0, Math.min(12 - scaledW, Math.floor(w.layout.x / 2)));
      return {
        i: w.instanceId,
        x: scaledX,
        y: Math.max(0, w.layout.y),
        w: scaledW,
        h: Math.max(2, w.layout.h),
        minW: 2,
        minH: 2,
        maxW: 12,
        maxH: 12,
      };
    });
  }, [pageWidgets, isUltrawideEdge]);

  const handleLayoutCommit = (nextLayout: Layout) => {
    if (!editMode) return;
    const mapped: GridLayoutItem[] = nextLayout.map((item) => {
      if (isUltrawideEdge) {
        return { i: item.i, x: item.x, y: item.y, w: item.w, h: item.h };
      }
      return {
        i: item.i,
        x: Math.min(22, item.x * 2),
        y: item.y,
        w: Math.min(24, item.w * 2),
        h: item.h,
      };
    });
    updateWidgetLayout(mapped);
  };

  const registeredWidgets = getAllWidgets();

  const handleTouchStart = (e: React.TouchEvent) => {
    if (editMode) return;
    touchStartX.current = e.touches[0]?.clientX ?? null;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (editMode || touchStartX.current === null) return;
    const endX = e.changedTouches[0]?.clientX ?? touchStartX.current;
    const delta = endX - touchStartX.current;
    touchStartX.current = null;
    if (Math.abs(delta) < 60) return;
    if (delta < 0 && activePageIndex < pages.length - 1) {
      setActivePageIndex(activePageIndex + 1);
    } else if (delta > 0 && activePageIndex > 0) {
      setActivePageIndex(activePageIndex - 1);
    }
  };

  if (!profile) return null;

  return (
    <div
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      className={`relative flex h-screen w-screen flex-col overflow-hidden ${
        isTauri
          ? 'bg-slate-950/35'
          : 'bg-[radial-gradient(ellipse_at_top,#12223a_0%,#090d16_55%,#05070c_100%)]'
      }`}
    >
      {/* Top Floating Control Bar */}
      <header
        className={`relative z-30 flex shrink-0 items-center justify-between gap-3 px-4 pt-2.5 pb-1 transition-opacity duration-200 ${
          editMode ? 'opacity-100' : 'opacity-65 hover:opacity-100'
        }`}
      >
        {/* Left: Brand & Profile */}
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-2 rounded-full border border-white/10 bg-slate-900/80 px-3 py-1.5 backdrop-blur-md">
            <Sparkles className="h-3.5 w-3.5 text-sky-400" />
            <span className="text-xs font-semibold tracking-wide text-slate-100">
              Halo Deck
            </span>
            <span className="rounded-full bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-medium text-sky-300">
              {isUltrawideEdge ? 'Edge 24c' : 'Desktop 12c'}
            </span>
          </div>

          <select
            value={profile.id}
            onChange={(e) => setActiveProfile(e.target.value)}
            className="rounded-full border border-white/10 bg-slate-900/80 px-3 py-1.5 text-xs text-slate-200 backdrop-blur-md focus:border-sky-400 focus:outline-none"
            title="Perfil activo"
          >
            {profiles.map((p) => (
              <option key={p.id} value={p.id} className="bg-slate-900 text-slate-100">
                {p.name}
              </option>
            ))}
          </select>
        </div>

        {/* Center: Page Switcher */}
        <div className="flex items-center gap-1.5 rounded-full border border-white/10 bg-slate-900/80 px-2 py-1 backdrop-blur-md">
          <button
            type="button"
            disabled={activePageIndex <= 0}
            onClick={() => setActivePageIndex(activePageIndex - 1)}
            className="rounded-full p-1 text-slate-400 hover:bg-white/10 hover:text-white disabled:opacity-30"
            title="Página anterior"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
          </button>

          {pages.map((pg, idx) => {
            const active = idx === activePageIndex;
            return (
              <button
                key={pg.id}
                type="button"
                onClick={() => setActivePageIndex(idx)}
                className={`rounded-full px-2.5 py-1 text-xs font-medium transition ${
                  active
                    ? 'bg-sky-500 text-slate-950 shadow-sm'
                    : 'text-slate-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                {pg.name}
              </button>
            );
          })}

          <button
            type="button"
            disabled={activePageIndex >= pages.length - 1}
            onClick={() => setActivePageIndex(activePageIndex + 1)}
            className="rounded-full p-1 text-slate-400 hover:bg-white/10 hover:text-white disabled:opacity-30"
            title="Página siguiente"
          >
            <ChevronRight className="h-3.5 w-3.5" />
          </button>

          {editMode ? (
            <button
              type="button"
              onClick={() => addPage()}
              className="rounded-full p-1 text-sky-300 hover:bg-sky-500/20"
              title="Nueva página"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          ) : null}
        </div>

        {/* Right: Monitor, Edit Mode, Studio */}
        <div className="relative flex items-center gap-2">
          {editMode ? (
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setShowAddMenu((v) => !v);
                  setShowSystemMenu(false);
                }}
                className="flex items-center gap-1.5 rounded-full border border-sky-400/30 bg-sky-500/20 px-3 py-1.5 text-xs font-medium text-sky-200 backdrop-blur-md hover:bg-sky-500/30"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Añadir</span>
              </button>

              {showAddMenu ? (
                <div className="absolute right-0 top-10 z-50 w-72 rounded-2xl border border-white/15 bg-slate-900/95 p-2 shadow-2xl backdrop-blur-xl">
                  <div className="px-2 py-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Widgets disponibles
                  </div>
                  <div className="mt-1 max-h-72 space-y-1 overflow-y-auto">
                    {registeredWidgets.map((def) => (
                      <button
                        key={def.id}
                        type="button"
                        onClick={() => {
                          addWidget(def.id);
                          setShowAddMenu(false);
                        }}
                        className="flex w-full items-start justify-between gap-2 rounded-xl px-2.5 py-2 text-left transition hover:bg-white/10"
                      >
                        <div>
                          <div className="text-xs font-semibold text-slate-100">{def.name}</div>
                          <div className="text-[11px] text-slate-400">{def.description}</div>
                        </div>
                        <span className="shrink-0 rounded bg-white/10 px-1.5 py-0.5 text-[10px] text-sky-300">
                          {def.defaultSize.w}×{def.defaultSize.h}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}

          <button
            type="button"
            onClick={() => setEditMode(!editMode)}
            className={`flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium backdrop-blur-md transition ${
              editMode
                ? 'border-amber-400/50 bg-amber-500/20 text-amber-200'
                : 'border-white/10 bg-slate-900/80 text-slate-200 hover:bg-white/10'
            }`}
            title="Alternar modo edición"
          >
            {editMode ? <Lock className="h-3.5 w-3.5" /> : <Pencil className="h-3.5 w-3.5" />}
            <span>{editMode ? 'Listo' : 'Editar'}</span>
          </button>

          <button
            type="button"
            onClick={() => void platform.windows.openStudio()}
            className="flex items-center gap-1.5 rounded-full border border-white/10 bg-slate-900/80 px-3 py-1.5 text-xs font-medium text-slate-200 backdrop-blur-md transition hover:border-sky-400/40 hover:bg-sky-500/20 hover:text-sky-200"
            title="Abrir Widget Studio"
          >
            <Palette className="h-3.5 w-3.5 text-sky-400" />
            <span>Widget Studio</span>
          </button>

          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setShowSystemMenu((v) => !v);
                setShowAddMenu(false);
              }}
              className="rounded-full border border-white/10 bg-slate-900/80 p-1.5 text-slate-300 backdrop-blur-md hover:bg-white/10 hover:text-white"
              title="Monitor y configuración"
            >
              <Sliders className="h-3.5 w-3.5" />
            </button>

            {showSystemMenu ? (
              <div className="absolute right-0 top-10 z-50 w-72 space-y-3 rounded-2xl border border-white/15 bg-slate-900/95 p-3 text-xs text-slate-200 shadow-2xl backdrop-blur-xl">
                <div>
                  <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    <Monitor className="h-3.5 w-3.5" />
                    <span>Monitor del Dashboard</span>
                  </div>
                  <select
                    value={profile.monitorId}
                    onChange={(e) => setMonitor(e.target.value)}
                    className="w-full rounded-lg border border-white/10 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100 focus:border-sky-400 focus:outline-none"
                  >
                    {monitors.length === 0 ? (
                      <option value={profile.monitorId}>{profile.monitorId}</option>
                    ) : (
                      monitors.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name}
                        </option>
                      ))
                    )}
                  </select>
                </div>

                <div>
                  <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Modo de cuadrícula
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    {(['auto', '2560x720', '1920x1080'] as ResolutionPreset[]).map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setResolutionPreset(preset)}
                        className={`rounded-lg px-2 py-1.5 text-[11px] font-medium transition ${
                          profile.resolutionPreset === preset
                            ? 'bg-sky-500 text-slate-950'
                            : 'bg-white/5 text-slate-300 hover:bg-white/10'
                        }`}
                      >
                        {preset === 'auto' ? 'Auto' : preset === '2560x720' ? 'Edge' : '1080p'}
                      </button>
                    ))}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setShowSystemMenu(false);
                    void setAppMode('desktop');
                  }}
                  className="flex w-full items-center justify-between rounded-xl border border-sky-400/30 bg-sky-500/10 px-3 py-2 text-left text-sky-200 hover:bg-sky-500/20"
                >
                  <span>Usar widgets sueltos en escritorio</span>
                  <span className="text-[10px] font-semibold">Escritorio</span>
                </button>

                <button
                  type="button"
                  onClick={async () => {
                    const next = await platform.windows.toggleAutostart(!autostartOn);
                    setAutostartOn(next);
                  }}
                  className="flex w-full items-center justify-between rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-left hover:bg-white/10"
                >
                  <span className="flex items-center gap-2">
                    <Power className="h-3.5 w-3.5 text-sky-400" />
                    <span>Iniciar con Windows</span>
                  </span>
                  {autostartOn ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : null}
                </button>
              </div>
            ) : null}
          </div>
        </div>
      </header>

      {/* Grid Area */}
      <main
        ref={containerRef}
        className={`relative min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-2 pb-2 ${
          editMode ? 'halo-grid-editing' : 'halo-grid-locked'
        }`}
      >
        <GridLayout
          width={containerSize.width - 16}
          layout={gridLayout}
          gridConfig={{
            cols,
            rowHeight,
            margin,
            containerPadding: [6, 6],
            maxRows,
          }}
          dragConfig={{
            enabled: editMode,
            bounded: true,
            handle: '.halo-drag-handle',
            cancel: '.halo-no-drag, button, input, select, textarea, a',
            threshold: 4,
            allowMobileScroll: !editMode,
          }}
          resizeConfig={{
            enabled: editMode,
            handles: ['se'],
          }}
          compactor={verticalCompactor}
          onDragStop={(layout) => handleLayoutCommit(layout)}
          onResizeStop={(layout) => handleLayoutCommit(layout)}
          onLayoutChange={(layout) => handleLayoutCommit(layout)}
        >
          {pageWidgets.map((instance) => (
            <div key={instance.instanceId} className="h-full w-full">
              <WidgetCard
                instance={instance}
                globalTheme={profile.globalTheme}
                isEditMode={editMode}
              />
            </div>
          ))}
        </GridLayout>
      </main>

      {toastMsg ? (
        <div className="pointer-events-none fixed bottom-4 left-1/2 z-50 -translate-x-1/2 rounded-full border border-sky-400/30 bg-slate-900/95 px-4 py-2 text-xs font-medium text-sky-200 shadow-xl backdrop-blur-md">
          {toastMsg}
        </div>
      ) : null}

      <SecretPromptModal />
    </div>
  );
}
