import type { WidgetCategory, WidgetDefinition } from './types.ts';

interface WidgetModule {
  default?: WidgetDefinition;
  widget?: WidgetDefinition;
}

const builtInModules = import.meta.glob<WidgetModule>('../widgets/*/index.tsx', {
  eager: true,
});

const builtInWidgets = new Map<string, WidgetDefinition>();
for (const mod of Object.values(builtInModules)) {
  const def = mod.default ?? mod.widget;
  if (def && typeof def.id === 'string') {
    builtInWidgets.set(def.id, def);
  }
}

const externalWidgets = new Map<string, WidgetDefinition>();
const registryListeners = new Set<() => void>();

function notifyRegistryListeners() {
  for (const listener of registryListeners) {
    listener();
  }
}

export function subscribeRegistry(listener: () => void): () => void {
  registryListeners.add(listener);
  return () => {
    registryListeners.delete(listener);
  };
}

export function registerExternalWidget(definition: WidgetDefinition): void {
  externalWidgets.set(definition.id, definition);
  notifyRegistryListeners();
}

export function unregisterExternalWidget(widgetId: string): void {
  if (externalWidgets.delete(widgetId)) {
    notifyRegistryListeners();
  }
}

export function clearExternalWidgets(): void {
  if (externalWidgets.size > 0) {
    externalWidgets.clear();
    notifyRegistryListeners();
  }
}

export function getAllWidgets(): WidgetDefinition[] {
  const merged = new Map<string, WidgetDefinition>();
  for (const [id, def] of builtInWidgets.entries()) {
    merged.set(id, def);
  }
  for (const [id, def] of externalWidgets.entries()) {
    merged.set(id, def);
  }
  return Array.from(merged.values());
}

export function getWidgetDefinition(id: string): WidgetDefinition | undefined {
  return externalWidgets.get(id) ?? builtInWidgets.get(id);
}

export function getWidgetsByCategory(): Record<WidgetCategory, WidgetDefinition[]> {
  const grouped: Record<WidgetCategory, WidgetDefinition[]> = {
    sistema: [],
    productividad: [],
    homelab: [],
    multimedia: [],
    utilidades: [],
    externos: [],
  };
  for (const def of getAllWidgets()) {
    const category = grouped[def.category] ? def.category : 'externos';
    grouped[category].push(def);
  }
  return grouped;
}
