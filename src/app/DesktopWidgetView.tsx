import { useEffect } from 'react';
import { ArrowDownLeft, GripHorizontal, Pin, Sliders } from 'lucide-react';
import { isTauri, platform } from '../core/platform.ts';
import { useHaloStore } from '../core/store.ts';
import { WidgetCard } from './WidgetCard.tsx';

interface DesktopWidgetViewProps {
  instanceId: string;
}

export function DesktopWidgetView({ instanceId }: DesktopWidgetViewProps) {
  const instance = useHaloStore((s) => s.widgets.find((w) => w.instanceId === instanceId));
  const profiles = useHaloStore((s) => s.profiles);
  const activeProfileId = useHaloStore((s) => s.activeProfileId);
  const dockWidget = useHaloStore((s) => s.dockWidget);
  const updateDesktopBounds = useHaloStore((s) => s.updateDesktopBounds);

  const profile = profiles.find((p) => p.id === activeProfileId) ?? profiles[0];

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
        await platform.windows.pinWidgetToDesktop(win.label);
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
  }, [instanceId, updateDesktopBounds]);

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
      {/* Hover drag & dock bar */}
      <div className="absolute left-3 right-3 top-2.5 z-40 flex items-center justify-between gap-2 rounded-full border border-white/15 bg-slate-950/85 px-2.5 py-1 opacity-0 shadow-xl backdrop-blur-md transition-opacity duration-200 group-hover/desk:opacity-100">
        <div
          data-tauri-drag-region
          className="flex flex-1 cursor-grab items-center gap-1.5 text-[11px] font-medium text-slate-300 active:cursor-grabbing"
        >
          <GripHorizontal className="h-3.5 w-3.5 text-sky-400" />
          <span data-tauri-drag-region className="truncate">
            {instance.title || instance.widgetId}
          </span>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() =>
              void import('@tauri-apps/api/window')
                .then(({ getCurrentWindow }) =>
                  platform.windows.pinWidgetToDesktop(getCurrentWindow().label)
                )
                .catch(() => {})
            }
            className="rounded-full p-1 text-cyan-300 hover:bg-white/10"
            title="Re-anclar al escritorio (Win+D)"
          >
            <Pin className="h-3.5 w-3.5" />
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
            onClick={() => void dockWidget(instance.instanceId)}
            className="flex items-center gap-1 rounded-full bg-white/10 px-2 py-0.5 text-[11px] font-medium text-slate-200 hover:bg-sky-500/25 hover:text-sky-200"
            title="Volver al Dashboard"
          >
            <ArrowDownLeft className="h-3 w-3" />
            <span>Volver al Dashboard</span>
          </button>
        </div>
      </div>

      <div className="min-h-0 flex-1">
        <WidgetCard
          instance={instance}
          globalTheme={profile.globalTheme}
          isEditMode={false}
          isPoppedOut={true}
          showEditOverlay={false}
        />
      </div>
    </div>
  );
}
