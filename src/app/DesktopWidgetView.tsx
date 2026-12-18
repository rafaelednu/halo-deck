import { useEffect } from 'react';
import {
  EyeOff,
  GripHorizontal,
  Layers,
  Lock,
  Sliders,
  Unlock,
} from 'lucide-react';
import { isTauri, platform } from '../core/platform.ts';
import { resolveWidgetLayer, useHaloStore } from '../core/store.ts';
import type { WindowLayer } from '../core/types.ts';
import { WidgetCard } from './WidgetCard.tsx';

interface DesktopWidgetViewProps {
  instanceId: string;
}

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

export function DesktopWidgetView({ instanceId }: DesktopWidgetViewProps) {
  const instance = useHaloStore((s) => s.widgets.find((w) => w.instanceId === instanceId));
  const profiles = useHaloStore((s) => s.profiles);
  const activeProfileId = useHaloStore((s) => s.activeProfileId);
  const toggleWidgetEnabled = useHaloStore((s) => s.toggleWidgetEnabled);
  const dockWidget = useHaloStore((s) => s.dockWidget);
  const updateDesktopBounds = useHaloStore((s) => s.updateDesktopBounds);
  const setWidgetLayer = useHaloStore((s) => s.setWidgetLayer);
  const setWidgetLocked = useHaloStore((s) => s.setWidgetLocked);

  const profile = profiles.find((p) => p.id === activeProfileId) ?? profiles[0];
  const resolvedLayer = resolveWidgetLayer(instance, profile);
  const isLocked = Boolean(instance?.locked);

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
      className={`group/desk relative flex h-screen w-screen flex-col p-1.5 ${
        isTauri
          ? 'bg-transparent'
          : 'bg-[radial-gradient(circle_at_top_left,#0f172a,#05080f)]'
      }`}
    >
      {/* Unlocked: full hover bar for drag, layer, lock, studio, hide */}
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
              className="rounded-full p-1 text-slate-300 hover:bg-rose-500/20 hover:text-rose-300"
              title="Ocultar widget"
            >
              <EyeOff className="h-3.5 w-3.5" />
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

      {/* Bottom-right resize grip when unlocked */}
      {!isLocked && isTauri ? (
        <div
          onMouseDown={() => {
            void import('@tauri-apps/api/window')
              .then(({ getCurrentWindow }) => getCurrentWindow().startResizeDragging('SouthEast'))
              .catch(() => {});
          }}
          className="absolute bottom-2 right-2 z-40 h-4 w-4 cursor-nwse-resize rounded-br-lg border-b-2 border-r-2 border-sky-400/70 opacity-0 transition-opacity group-hover/desk:opacity-100"
          title="Arrastra para redimensionar"
        />
      ) : null}
    </div>
  );
}
