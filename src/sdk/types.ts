import type { RulesDocument } from '../core/rulesEngine.ts';
import type {
  DashboardProfile,
  SettingsField,
  ThemePreset,
  ThemeTokens,
  WidgetCategory,
  WidgetDefinition,
  WidgetInstance,
} from '../core/types.ts';

export interface HaloWidgetPermissions {
  network?: string[];
  system?: string[];
}

export interface HaloWidgetManifest {
  id: string;
  name: string;
  version: string;
  description: string;
  author?: string;
  icon?: string;
  category?: WidgetCategory;
  defaultSize: { w: number; h: number };
  minSize?: { w: number; h: number };
  maxSize?: { w: number; h: number };
  entry: string;
  permissions?: HaloWidgetPermissions;
  /** Legacy alias supported alongside permissions.network */
  allowedHosts?: string[];
  settingsSchema: SettingsField[];
  /** Optional explicit secret fields stored exclusively in secrets.json */
  secretFields?: SettingsField[];
}

export interface ExternalWidgetPack {
  manifest: HaloWidgetManifest;
  entryHtml: string;
  assets: Record<string, string>;
  rules?: RulesDocument;
  isUserCreated?: boolean;
  installedAt: string;
}

export interface ExternalThemeTokens {
  backgroundColor: string;
  opacity: number;
  blur: number;
  borderRadius: number;
  borderColor: string;
  borderOpacity: number;
  borderWidth: number;
  textColor: string;
  mutedColor: string;
  accentColor: string;
  fontFamily: string;
  fontSizeScale: number;
  padding: number;
  compactMode: boolean;
  visibility: ThemeTokens['visibility'];
}

export interface RequiredSecretEntry {
  instanceId: string;
  widgetId: string;
  widgetName: string;
  fields: SettingsField[];
}

export interface HaloLayoutExport {
  format: 'halo-layout-v1' | 'halo-deck-layout';
  version: 1;
  exportedAt: string;
  profile: DashboardProfile;
  themePresets?: ThemePreset[];
  widgets: WidgetInstance[];
  requiredSecrets?: RequiredSecretEntry[];
  externalWidgetIds?: string[];
}

export interface ImportedLayoutResult {
  profile: DashboardProfile;
  widgets: WidgetInstance[];
  requiredSecrets?: RequiredSecretEntry[];
  externalWidgetIds?: string[];
}

export type ExternalHostProps = {
  instance: WidgetInstance;
  resolvedTheme: ThemeTokens;
  isEditMode: boolean;
  isPoppedOut: boolean;
  updateSettings: (patch: Record<string, unknown>) => void;
  getSecret: (key: string) => string;
  setSecret: (key: string, value: string) => Promise<void>;
  openStudio: (instanceId?: string) => void;
  pack?: ExternalWidgetPack;
};

export type RegisteredExternalFactory = WidgetDefinition;
