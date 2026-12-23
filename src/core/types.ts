import type { ComponentType } from 'react';

export interface SettingsField {
  key: string;
  label: string;
  type: 'text' | 'number' | 'boolean' | 'select' | 'color' | 'url';
  defaultValue: unknown;
  placeholder?: string;
  description?: string;
  options?: { label: string; value: string }[];
  min?: number;
  max?: number;
  step?: number;
  secret?: boolean;
}

export interface WidgetVisibilityOptions {
  showHeader: boolean;
  showBorder: boolean;
  showShadow: boolean;
  showFooter: boolean;
  compactMode: boolean;
}

export interface ThemeTokens {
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
  visibility: WidgetVisibilityOptions;
}

export interface ThemePreset {
  id: string;
  name: string;
  builtIn?: boolean;
  tokens: ThemeTokens;
}

export type WidgetStyleOverride = Partial<Omit<ThemeTokens, 'visibility'>> & {
  visibility?: Partial<WidgetVisibilityOptions>;
};

export interface GridLayoutItem {
  i: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface DesktopBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type AppMode = 'desktop' | 'dashboard' | 'hybrid';
export type WindowLayer = 'desktop' | 'normal' | 'always-on-top';
export type WidgetLayerSetting = 'inherit' | WindowLayer;

export interface UpdateInfo {
  currentVersion: string;
  latestVersion: string;
  releaseUrl: string;
  downloadUrl: string | null;
  fileName: string | null;
  notes: string;
  publishedAt: string;
  hasUpdate: boolean;
}

export interface WidgetInstance {
  instanceId: string;
  widgetId: string;
  title?: string;
  enabled: boolean;
  monitorId: string;
  pageId: string;
  layout: {
    x: number;
    y: number;
    w: number;
    h: number;
  };
  settings: Record<string, unknown>;
  styleOverride?: WidgetStyleOverride;
  customCss?: string;
  poppedOut: boolean;
  desktopBounds?: DesktopBounds;
  layer?: WidgetLayerSetting;
  locked?: boolean;
}

export interface WidgetComponentProps {
  instance: WidgetInstance;
  resolvedTheme: ThemeTokens;
  isEditMode: boolean;
  isPoppedOut: boolean;
  updateSettings: (patch: Record<string, unknown>) => void;
  getSecret: (key: string) => string;
  setSecret: (key: string, value: string) => Promise<void>;
  openStudio: (instanceId?: string) => void;
}

export type WidgetCategory =
  | 'sistema'
  | 'productividad'
  | 'homelab'
  | 'multimedia'
  | 'utilidades'
  | 'externos';

export interface WidgetDefinition {
  id: string;
  name: string;
  description: string;
  icon: string;
  category: WidgetCategory;
  defaultSize: { w: number; h: number };
  minSize?: { w: number; h: number };
  maxSize?: { w: number; h: number };
  settingsSchema: SettingsField[];
  component: ComponentType<WidgetComponentProps>;
}

export interface DashboardPage {
  id: string;
  name: string;
}

export type ResolutionPreset = '2560x720' | '1920x1080' | 'auto';

export interface DashboardProfile {
  id: string;
  name: string;
  monitorId: string;
  resolutionPreset: ResolutionPreset;
  appMode?: AppMode;
  globalWidgetLayer?: WindowLayer;
  themePresetId: string;
  globalTheme: ThemeTokens;
  pages: DashboardPage[];
}

export interface DiskMetric {
  name: string;
  mountPoint: string;
  usedBytes: number;
  totalBytes: number;
  percent: number;
}

export interface NetworkInterfaceMetric {
  name: string;
  rxBytesPerSec: number;
  txBytesPerSec: number;
  totalRxBytes: number;
  totalTxBytes: number;
}

export interface NetworkSummaryMetric {
  rxBytesPerSec: number;
  txBytesPerSec: number;
  totalRxBytes: number;
  totalTxBytes: number;
  interfaces: NetworkInterfaceMetric[];
}

export interface SystemMetrics {
  cpuUsage: number;
  cpuCores: number[];
  memoryUsedBytes: number;
  memoryTotalBytes: number;
  memoryPercent: number;
  uptimeSeconds: number;
  hostname: string;
  disks: DiskMetric[];
  network: NetworkSummaryMetric;
  timestamp: number;
}

export interface MediaSession {
  title: string;
  artist: string;
  album: string;
  appName: string;
  thumbnail?: string | null;
  isPlaying: boolean;
  hasSession: boolean;
}

export interface AudioDevice {
  id: string;
  name: string;
  isDefault: boolean;
}

export interface AudioState {
  volume: number;
  muted: boolean;
  defaultDeviceId: string;
  defaultDeviceName: string;
  devices: AudioDevice[];
}

export interface MonitorInfo {
  id: string;
  name: string;
  width: number;
  height: number;
  x: number;
  y: number;
  scaleFactor: number;
  isPrimary: boolean;
}

export interface MissingSecretsEntry {
  instanceId: string;
  widgetName: string;
  fields: SettingsField[];
}

export interface DiscordGuild {
  id: string;
  name: string;
  iconUrl?: string | null;
  initials: string;
}

export interface DiscordChannel {
  id: string;
  guildId: string;
  name: string;
  kind: 'text' | 'voice';
  userCount?: number;
  parentId?: string | null;
  categoryName?: string | null;
  position?: number;
}

export interface DiscordVoiceParticipant {
  userId: string;
  username: string;
  displayName: string;
  avatarUrl?: string | null;
  volume: number;
  muted: boolean;
  deafened: boolean;
  speaking: boolean;
}

export interface DiscordSelfUser {
  userId: string;
  username: string;
  displayName: string;
  avatarUrl?: string | null;
  muted: boolean;
  deafened: boolean;
  status: 'active' | 'muted' | 'deafened' | 'disconnected';
}

export interface DiscordState {
  connected: boolean;
  connecting: boolean;
  latencyMs: number | null;
  error?: string | null;
  guilds: DiscordGuild[];
  selectedGuildId: string | null;
  channels: DiscordChannel[];
  activeVoiceChannelId: string | null;
  activeVoiceChannelName: string | null;
  participants: DiscordVoiceParticipant[];
  selfUser: DiscordSelfUser | null;
}

export interface DiscordAuthorizeResult {
  accessToken: string;
  state: DiscordState;
}

export interface LolPlayerItem {
  itemID: number;
  displayName: string;
  count: number;
  price: number;
  slot: number;
}

export interface LolPlayerScores {
  kills: number;
  deaths: number;
  assists: number;
  creepScore: number;
  wardScore: number;
}

export interface LolPlayer {
  championName: string;
  summonerName: string;
  team: string;
  position: string;
  level: number;
  isDead: boolean;
  scores: LolPlayerScores;
  items: LolPlayerItem[];
}

export interface LolActivePlayer {
  summonerName: string;
  level: number;
  currentGold: number;
}

export interface LolGameEvent {
  EventID: number;
  EventName: string;
  EventTime: number;
  DragonType?: string;
}

export interface LolLiveGameData {
  activePlayer: LolActivePlayer;
  allPlayers: LolPlayer[];
  events?: {
    Events?: LolGameEvent[];
  };
  gameData: {
    gameMode: string;
    gameTime: number;
    mapName: string;
  };
}
