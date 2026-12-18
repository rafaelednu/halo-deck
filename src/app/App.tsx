import { Component, type ErrorInfo, type ReactNode, useEffect, useState } from 'react';
import { isTauri, platform } from '../core/platform.ts';
import { subscribeRegistry } from '../core/registry.ts';
import { useHaloStore } from '../core/store.ts';
import { hydrateExternalWidgets } from '../sdk/index.ts';
import { WidgetStudio } from '../studio/WidgetStudio.tsx';
import { Dashboard } from './Dashboard.tsx';
import { DesktopWidgetView } from './DesktopWidgetView.tsx';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

class HaloErrorBoundary extends Component<{ children: ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, message: error?.message || 'Error inesperado en Halo Deck' };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[Halo Deck] ErrorBoundary caught:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex h-screen w-screen flex-col items-center justify-center gap-3 bg-slate-950/90 p-6 text-center text-slate-200">
          <div className="text-sm font-semibold text-rose-400">Ocurrió un error al renderizar Halo Deck</div>
          <div className="max-w-md rounded-lg border border-white/10 bg-black/40 px-3 py-2 font-mono text-xs text-slate-300">
            {this.state.message}
          </div>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="rounded-lg bg-sky-400 px-4 py-1.5 text-xs font-semibold text-slate-950 hover:bg-sky-300"
          >
            Recargar
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

function getInitialRouteString(): string {
  if (typeof window === 'undefined') return '#/';
  const injected = (window as unknown as { __HALO_ROUTE__?: string }).__HALO_ROUTE__;
  if (injected) return injected;
  return window.location.hash || '#/';
}

function parseRoute(routeStr: string): { kind: 'dashboard' | 'studio' | 'widget'; instanceId?: string } {
  const cleaned = routeStr.replace(/^#/, '');
  if (cleaned.startsWith('/studio')) {
    return { kind: 'studio' };
  }
  if (cleaned.startsWith('/widget/')) {
    const id = decodeURIComponent(cleaned.slice('/widget/'.length));
    if (id) {
      return { kind: 'widget', instanceId: id };
    }
  }
  return { kind: 'dashboard' };
}

export default function App() {
  const hydrate = useHaloStore((s) => s.hydrate);
  const hydrated = useHaloStore((s) => s.hydrated);
  const setEditMode = useHaloStore((s) => s.setEditMode);
  const toggleLockAll = useHaloStore((s) => s.toggleLockAll);

  const [routeStr, setRouteStr] = useState<string>(() => getInitialRouteString());
  const [, setRegistryTick] = useState(0);

  useEffect(() => {
    void hydrate();
    void hydrateExternalWidgets();

    const unsubscribeSync = platform.events.subscribeStateUpdated(() => {
      void hydrate(true);
    });
    const unsubscribeReg = subscribeRegistry(() => {
      setRegistryTick((t) => t + 1);
    });

    const onHashChange = () => {
      const injected = (window as unknown as { __HALO_ROUTE__?: string }).__HALO_ROUTE__;
      if (!injected) {
        setRouteStr(window.location.hash || '#/');
      }
    };
    window.addEventListener('hashchange', onHashChange);

    let unlistenToggleEdit: (() => void) | null = null;
    let unlistenToggleLock: (() => void) | null = null;
    if (isTauri) {
      import('@tauri-apps/api/event')
        .then(async ({ listen }) => {
          unlistenToggleEdit = await listen('halo-toggle-edit', () => {
            const current = useHaloStore.getState().editMode;
            setEditMode(!current);
          });
          unlistenToggleLock = await listen('halo-toggle-lock-all', () => {
            void toggleLockAll();
          });
        })
        .catch(() => {});
    }

    return () => {
      unsubscribeSync();
      unsubscribeReg();
      window.removeEventListener('hashchange', onHashChange);
      if (unlistenToggleEdit) unlistenToggleEdit();
      if (unlistenToggleLock) unlistenToggleLock();
    };
  }, [hydrate, setEditMode, toggleLockAll]);

  useEffect(() => {
    if (!hydrated || !isTauri) return;
    const route = parseRoute(routeStr);
    if (route.kind !== 'dashboard') return;

    const state = useHaloStore.getState();
    const profile =
      state.profiles.find((p) => p.id === state.activeProfileId) ?? state.profiles[0];
    const mode = profile?.appMode ?? 'desktop';

    if (mode === 'desktop') {
      void platform.windows.hideMainWindow();
      void state.syncDesktopWindows();
    } else if (mode === 'hybrid') {
      void platform.windows.showMainWindow();
      void state.syncDesktopWindows();
    } else {
      void platform.windows.showMainWindow();
    }
  }, [hydrated, routeStr]);

  if (!hydrated) {
    return (
      <div className="flex h-screen w-screen items-center justify-center bg-slate-950/75 text-xs font-medium text-slate-300">
        Cargando Halo Deck...
      </div>
    );
  }

  const route = parseRoute(routeStr);
  let content: ReactNode;
  if (route.kind === 'studio') {
    content = <WidgetStudio />;
  } else if (route.kind === 'widget' && route.instanceId) {
    content = <DesktopWidgetView instanceId={route.instanceId} />;
  } else {
    content = <Dashboard />;
  }
  return <HaloErrorBoundary>{content}</HaloErrorBoundary>;
}
