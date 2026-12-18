import type {
  DashboardProfile,
  WidgetComponentProps,
  WidgetDefinition,
  WidgetInstance,
} from '../core/types.ts';

export interface HaloWidgetManifest {
  id: string;
  name: string;
  version: string;
  description: string;
  author?: string;
  icon?: string;
  category?: WidgetDefinition['category'];
  defaultSize?: { w: number; h: number };
  minSize?: { w: number; h: number };
  maxSize?: { w: number; h: number };
  entry?: string;
  allowedHosts?: string[];
  settingsSchema?: WidgetDefinition['settingsSchema'];
}

export interface ExternalWidgetPack {
  manifest: HaloWidgetManifest;
  entryHtml: string;
  installedAt: string;
}

export interface HaloLayoutExport {
  format: 'halo-deck-layout';
  version: 1;
  exportedAt: string;
  profile: DashboardProfile;
  widgets: WidgetInstance[];
  externalWidgetIds?: string[];
}

export async function listExternalWidgets(): Promise<ExternalWidgetPack[]> {
  return [];
}

export async function installWidgetPack(_file?: File | Uint8Array): Promise<ExternalWidgetPack | null> {
  return null;
}

export async function removeExternalWidget(_widgetId: string): Promise<void> {
  // Implemented by Sharing & SDK Engineer
}

export function ExternalWidgetHost(_props: WidgetComponentProps & { pack?: ExternalWidgetPack }) {
  return null;
}

export async function exportLayout(
  _profile: DashboardProfile,
  _widgets: WidgetInstance[]
): Promise<HaloLayoutExport> {
  return {
    format: 'halo-deck-layout',
    version: 1,
    exportedAt: new Date().toISOString(),
    profile: _profile,
    widgets: _widgets,
  };
}

export async function importLayout(_file?: File | string): Promise<{
  profile: DashboardProfile;
  widgets: WidgetInstance[];
} | null> {
  return null;
}
