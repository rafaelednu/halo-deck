import { useEffect, useState } from 'react';
import {
  EyeOff,
  GripHorizontal,
  Layers,
  Lock,
  Sliders,
  Trash2,
  Unlock,
} from 'lucide-react';
import { isTauri, platform } from '../core/platform.ts';
import { resolveWidgetLayer, useHaloStore } from '../core/store.ts';
import type { WindowLayer } from '../core/types.ts';
import { WidgetCard } from './WidgetCard.tsx';

interface DesktopWidgetViewProps {
  instanceId: string;
}

type ResizeDirection =
  | 'East'
  | 'North'
  | 'NorthEast'
  | 'NorthWest'
  | 'South'
  | 'SouthEast'
  | 'SouthWest'
  | 'West';

const LAYER_LABELS: Record<WindowLayer, string> = {
  desktop: 'Sobre el fondo',
  normal: 'Normal',
  'always-on-top': 'Siempre encima',
};

const NEXT_LAYER: Record<WindowLayer, WindowLayer> = {
  desktop: 'normal',
  normal: 'always-on-top',
  'always-on-top': 'desktop',
};

const startResize = (direction: ResizeDirection) => {
  void import('@tauri-apps/api/window')
    .then(({ getCurrentWindow }) => getCurrentWindow().startResizeDragging(direction))
    .catch(() => {});
};

export function DesktopWidgetView({ instanceId }: DesktopWidgetViewProps) {
  const instance = useHaloStore((s) => s.widgets.find((w) => w.instanceId === instanceId));
  const profiles = useHaloStore((s) => s.profiles);
  const activeProfileId = useHaloStore((s) => s.activeProfileId);
  const toggleWidgetEnabled = useHaloStore((s) => s.toggleWidgetEnabled);
  const removeWidget = useHaloStore((s) => s.removeWidget);
  const dockWidget = useHaloStore((s) => s.dockWidget);
  const updateDesktopBounds = useHaloStore((s) => s.updateDesktopBounds);
  const setWidgetLayer = useHaloStore((s) => s.setWidgetLayer);
  const setWidgetLocked = useHaloStore((s) => s.setWidgetLocked);

  const [contextMenu, setContextMenu] = useState<{ x: number; y: number } | null>(null);

  const profile = profiles.find((p) => p.id === activeProfileId) ?? profiles[0];
  const resolvedLayer = resolveWidgetLayer(instance, profile);
  const isLocked = Boolean(instance?.locked);

  useEffect(() => {
    if (!contextMenu) return;
    const close = () => setContextMenu(null);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    window.addEventListener('click', close);
    window.addEventListener('blur', close);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('click', close);
      window.removeEventListener('blur', close);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [contextMenu]);

  useEffect(() => {
    if (!isTauri) return;
    let disposeMove: (() => void) | null = null;
    let disposeResize: (() => void) | null = null;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const syncBounds = async () => {
      try {
        const { getCurrentWindow } = await import('@tauri-apps/api/window');
        const win = getCurrentWindow();
        const [pos, size] = await Promise.all([win.outerPosition(), win.innerSize()]);
        updateDesktopBounds(instanceId, {
          x: pos.x,
          y: pos.y,
          width: size.width,
          height: size.height,
        });
      } catch {
        // Ignore window geometry read errors
      }
    };

    import('@tauri-apps/api/window')
      .then(async ({ getCurrentWindow }) => {
        const win = getCurrentWindow();
        await platform.windows.pinWidgetToDesktop(win.label, resolvedLayer);
        disposeMove = await win.onMoved(() => {
          if (timer) clearTimeout(timer);
          timer = setTimeout(() => void syncBounds(), 350);
        });
        disposeResize = await win.onResized(() => {
          if (timer) clearTimeout(timer);
          timer = setTimeout(() => void syncBounds(), 350);
        });
      })
      .catch(() => {});

    return () => {
      if (timer) clearTimeout(timer);
      if (disposeMove) disposeMove();
      if (disposeResize) disposeResize();
    };
  }, [instanceId, resolvedLayer, updateDesktopBounds]);

  if (!instance || !profile) {
    return (
      <div className="flex h-screen w-screen flex-col items-center justify-center gap-3 rounded-2xl border border-white/10 bg-slate-950/90 p-4 text-center text-slate-200">
        <p className="text-sm font-medium">Widget no encontrado ({instanceId})</p>
        <button
          type="button"
          onClick={() => void dockWidget(instanceId)}
          className="rounded-lg bg-sky-500 px-3 py-1.5 text-xs font-semibold text-slate-950"
        >
          Cerrar ventana
        </button>
      </div>
    );
  }

  return (
    <div
      onContextMenu={(e) => {
        e.preventDefault();
        const menuW = 215;
        const menuH = 220;
        const x = Math.max(8, Math.min(e.clientX, window.innerWidth - menuW));
        const y = Math.max(8, Math.min(e.clientY, window.innerHeight - menuH));
        setContextMenu({ x, y });
      }}
      className={`group/desk relative flex h-screen w-screen flex-col p-1.5 ${
        isTauri
          ? 'bg-transparent'
          : 'bg-[radial-gradient(circle_at_top_left,#0f172a,#05080f)]'
      }`}
    >
      {/* Right-click context menu */}
      {contextMenu ? (
        <div
          onClick={(e) => e.stopPropagation()}
          style={{ left: `${contextMenu.x}px`, top: `${contextMenu.y}px` }}
          className="fixed z-50 w-52 overflow-hidden rounded-xl border border-white/15 bg-slate-950/95 p-1.5 text-xs text-slate-200 shadow-2xl backdrop-blur-xl"
        >
          <div className="mb-1 truncate px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            {instance.title || instance.widgetId}
          </div>
          <button
            type="button"
            onClick={() => {
              setContextMenu(null);
              void platform.windows.openStudio(instance.instanceId);
            }}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-white/10 hover:text-sky-300"
          >
            <Sliders className="h-3.5 w-3.5 text-sky-400" />
            <span>Editar en Widget Studio</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setContextMenu(null);
              void setWidgetLocked(instanceId, !isLocked);
            }}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-white/10 hover:text-amber-300"
          >
            {isLocked ? (
              <>
                <Unlock className="h-3.5 w-3.5 text-amber-400" />
                <span>Desbloquear tamaño/posición</span>
              </>
            ) : (
              <>
                <Lock className="h-3.5 w-3.5 text-amber-400" />
                <span>Fijar posición y tamaño</span>
              </>
            )}
          </button>
          <button
            type="button"
            onClick={() => {
              setContextMenu(null);
              void setWidgetLayer(instanceId, NEXT_LAYER[resolvedLayer]);
            }}
            className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-white/10 hover:text-cyan-300"
          >
            <span className="flex items-center gap-2">
              <Layers className="h-3.5 w-3.5 text-cyan-400" />
              <span>Capa</span>
            </span>
            <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] text-cyan-300">
              {LAYER_LABELS[resolvedLayer]}
            </span>
          </button>
          <div className="my-1 border-t border-white/10" />
          <button
            type="button"
            onClick={() => {
              setContextMenu(null);
              toggleWidgetEnabled(instance.instanceId, false);
            }}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-slate-300 hover:bg-white/10"
          >
            <EyeOff className="h-3.5 w-3.5 text-slate-400" />
            <span>Ocultar del escritorio</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setContextMenu(null);
              removeWidget(instance.instanceId);
            }}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left font-medium text-rose-300 hover:bg-rose-500/20 hover:text-rose-200"
          >
            <Trash2 className="h-3.5 w-3.5 text-rose-400" />
            <span>Quitar widget</span>
          </button>
        </div>
      ) : null}

      {/* Unlocked: full hover bar for drag, layer, lock, studio, hide, remove */}
      {!isLocked ? (
        <div className="absolute left-3 right-3 top-2.5 z-40 flex items-center justify-between gap-2 rounded-full border border-white/15 bg-slate-950/90 px-2.5 py-1 opacity-0 shadow-xl backdrop-blur-md transition-opacity duration-200 group-hover/desk:opacity-100">
          <div
            data-tauri-drag-region
            className="flex min-w-0 flex-1 cursor-grab items-center gap-1.5 text-[11px] font-medium text-slate-200 active:cursor-grabbing"
          >
            <GripHorizontal className="h-3.5 w-3.5 shrink-0 text-sky-400" />
            <span data-tauri-drag-region className="truncate">
              {instance.title || instance.widgetId}
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={() => void setWidgetLayer(instanceId, NEXT_LAYER[resolvedLayer])}
              className="flex items-center gap-1 rounded-full border border-white/10 bg-white/5 px-2 py-0.5 text-[10px] text-cyan-300 hover:bg-white/15"
              title={`Capa actual: ${LAYER_LABELS[resolvedLayer]} (clic para cambiar)`}
            >
              <Layers className="h-3 w-3" />
              <span>{LAYER_LABELS[resolvedLayer]}</span>
            </button>
            <button
              type="button"
              onClick={() => void setWidgetLocked(instanceId, true)}
              className="rounded-full p-1 text-slate-300 hover:bg-white/10 hover:text-amber-300"
              title="Fijar posición y tamaño"
            >
              <Unlock className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => void platform.windows.openStudio(instance.instanceId)}
              className="rounded-full p-1 text-slate-300 hover:bg-white/10 hover:text-sky-300"
              title="Editar en Widget Studio"
            >
              <Sliders className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => toggleWidgetEnabled(instance.instanceId, false)}
              className="rounded-full p-1 text-slate-300 hover:bg-white/10 hover:text-slate-100"
              title="Ocultar del escritorio"
            >
              <EyeOff className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => removeWidget(instance.instanceId)}
              className="rounded-full p-1 text-slate-300 hover:bg-rose-500/20 hover:text-rose-300"
              title="Quitar widget"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      ) : (
        /* Locked: tiny discreet top-right pill on hover so clicks inside the widget stay unobstructed */
        <div className="absolute right-3 top-2.5 z-40 flex items-center gap-1 rounded-full border border-white/15 bg-slate-950/85 px-2 py-0.5 opacity-0 shadow-lg backdrop-blur-md transition-opacity duration-200 group-hover/desk:opacity-100">
          <button
            type="button"
            onClick={() => void setWidgetLocked(instanceId, false)}
            className="flex items-center gap-1 text-[10px] font-medium text-amber-300 hover:text-amber-200"
            title="Desbloquear widget para mover o redimensionar"
          >
            <Lock className="h-3 w-3" />
            <span>Desbloquear</span>
          </button>
          <button
            type="button"
            onClick={() => void platform.windows.openStudio(instance.instanceId)}
            className="rounded-full p-0.5 text-slate-300 hover:text-sky-300"
            title="Abrir en Widget Studio"
          >
            <Sliders className="h-3 w-3" />
          </button>
        </div>
      )}

      <div className="min-h-0 flex-1">
        <WidgetCard
          instance={instance}
          globalTheme={profile.globalTheme}
          isEditMode={false}
          isPoppedOut={true}
          showEditOverlay={false}
        />
      </div>

      {/* 8-direction resize edges & corners when unlocked */}
      {!isLocked && isTauri ? (
        <>
          <div
            onMouseDown={() => startResize('North')}
            className="absolute left-3 right-3 top-0 z-40 h-1.5 cursor-ns-resize"
          />
          <div
            onMouseDown={() => startResize('South')}
            className="absolute bottom-0 left-3 right-3 z-40 h-1.5 cursor-ns-resize"
          />
          <div
            onMouseDown={() => startResize('West')}
            className="absolute bottom-3 left-0 top-3 z-40 w-1.5 cursor-ew-resize"
          />
          <div
            onMouseDown={() => startResize('East')}
            className="absolute bottom-3 right-0 top-3 z-40 w-1.5 cursor-ew-resize"
          />
          <div
            onMouseDown={() => startResize('NorthWest')}
            className="absolute left-0 top-0 z-50 h-3.5 w-3.5 cursor-nwse-resize"
          />
          <div
            onMouseDown={() => startResize('NorthEast')}
            className="absolute right-0 top-0 z-50 h-3.5 w-3.5 cursor-nesw-resize"
          />
          <div
            onMouseDown={() => startResize('SouthWest')}
            className="absolute bottom-0 left-0 z-50 h-3.5 w-3.5 cursor-nesw-resize"
          />
          <div
            onMouseDown={() => startResize('SouthEast')}
            className="absolute bottom-1.5 right-1.5 z-50 h-4 w-4 cursor-nwse-resize rounded-br-lg border-b-2 border-r-2 border-sky-400/70 opacity-0 transition-opacity group-hover/desk:opacity-100"
            title="Arrastra cualquier borde o esquina para redimensionar"
          />
        </>
      ) : null}
    </div>
  );
}
