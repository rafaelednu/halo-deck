import { useEffect, useState } from 'react';
import { isTauri, platform } from '../core/platform.ts';
import { subscribeRegistry } from '../core/registry.ts';
import { useHaloStore } from '../core/store.ts';
import { hydrateExternalWidgets } from '../sdk/index.ts';
import { WidgetStudio } from '../studio/WidgetStudio.tsx';
import { Dashboard } from './Dashboard.tsx';
import { DesktopWidgetView } from './DesktopWidgetView.tsx';

function parseRoute(hash: string): { kind: 'dashboard' | 'studio' | 'widget'; instanceId?: string } {
  const cleaned = hash.replace(/^#/, '');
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

  const [hash, setHash] = useState<string>(() =>
    typeof window !== 'undefined' ? window.location.hash : '#/'
  );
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

    const onHashChange = () => setHash(window.location.hash);
    window.addEventListener('hashchange', onHashChange);

    let unlistenToggleEdit: (() => void) | null = null;
    if (isTauri) {
      import('@tauri-apps/api/event')
        .then(({ listen }) =>
          listen('halo-toggle-edit', () => {
            const current = useHaloStore.getState().editMode;
            setEditMode(!current);
          })
        )
        .then((fn) => {
          unlistenToggleEdit = fn;
        })
        .catch(() => {});
    }

    return () => {
      unsubscribeSync();
      unsubscribeReg();
      window.removeEventListener('hashchange', onHashChange);
      if (unlistenToggleEdit) unlistenToggleEdit();
    };
  }, [hydrate, setEditMode]);

  if (!hydrated) {
    return (
      <div className="flex h-screen w-screen items-center justify-center bg-slate-950/75 text-xs font-medium text-slate-300">
        Cargando Halo Deck...
      </div>
    );
  }

  const route = parseRoute(hash);
  if (route.kind === 'studio') {
    return <WidgetStudio />;
  }
  if (route.kind === 'widget' && route.instanceId) {
    return <DesktopWidgetView instanceId={route.instanceId} />;
  }
  return <Dashboard />;
}
