import type {
  AudioState,
  DesktopBounds,
  DiscordAuthorizeResult,
  DiscordChannel,
  DiscordGuild,
  DiscordState,
  DiscordVoiceParticipant,
  LolLiveGameData,
  MediaSession,
  MonitorInfo,
  SystemMetrics,
  WindowLayer,
} from './types.ts';

export const isTauri =
  typeof window !== 'undefined' &&
  Boolean((window as unknown as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__);

const STATE_STORAGE_KEY = 'halo-deck-state';
const SECRETS_STORAGE_KEY = 'halo-deck-secrets';
const SYNC_EVENT_NAME = 'halo-state-updated';

export const WINDOW_CLIENT_ID =
  typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `win-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

// Lazy-loaded Tauri Store handles
let stateStorePromise: Promise<import('@tauri-apps/plugin-store').LazyStore> | null = null;
let secretsStorePromise: Promise<import('@tauri-apps/plugin-store').LazyStore> | null = null;

async function getTauriStateStore() {
  if (!stateStorePromise) {
    stateStorePromise = import('@tauri-apps/plugin-store').then(
      ({ LazyStore }) => new LazyStore('state.json')
    );
  }
  return stateStorePromise;
}

async function getTauriSecretsStore() {
  if (!secretsStorePromise) {
    secretsStorePromise = import('@tauri-apps/plugin-store').then(
      ({ LazyStore }) => new LazyStore('secrets.json')
    );
  }
  return secretsStorePromise;
}

export function makeSecretKey(instanceId: string, fieldKey: string): string {
  return `${instanceId}:${fieldKey}`;
}

function readLocalJson<T>(storageKey: string): Record<string, T> {
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, T>) : {};
  } catch {
    return {};
  }
}

function writeLocalJson<T>(storageKey: string, data: Record<string, T>): void {
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(data));
  } catch {
    // Ignore storage quota issues in browser preview
  }
}

// Browser mock state for interactive Audio & Media previews
let mockMediaState: MediaSession = {
  title: 'Midnight City (Synthwave Mix)',
  artist: 'M83 · Halo Radio',
  album: 'Hurry Up, Were Dreaming',
  appName: 'Spotify',
  thumbnail: null,
  isPlaying: true,
  hasSession: true,
};

let mockAudioState: AudioState = {
  volume: 0.68,
  muted: false,
  defaultDeviceId: 'mock-fifine-sc3',
  defaultDeviceName: 'Fifine SC3 (USB Audio)',
  devices: [
    { id: 'mock-fifine-sc3', name: 'Fifine SC3 (USB Audio)', isDefault: true },
    { id: 'mock-realtek', name: 'Realtek High Definition Audio', isDefault: false },
    { id: 'mock-nvidia', name: 'NVIDIA High Definition Audio', isDefault: false },
  ],
};

let mockNetRxTotal = 1_482_931_200;
let mockNetTxTotal = 428_109_824;
const mockStartTime = Date.now() - 4 * 3600 * 1000 - 22 * 60 * 1000;

// Browser mock state for Discord Local IPC preview
const MOCK_DISCORD_GUILDS: DiscordGuild[] = [
  { id: 'guild-1', name: 'Halo HQ', initials: '1', iconUrl: null },
  { id: 'guild-2', name: 'Gaming Squad', initials: '2', iconUrl: null },
  { id: 'guild-3', name: 'Homelab Dev', initials: '3', iconUrl: null },
  { id: 'guild-4', name: 'Stream Hub', initials: '4', iconUrl: null },
];

const MOCK_DISCORD_CHANNELS_BY_GUILD: Record<string, DiscordChannel[]> = {
  'guild-1': [
    { id: 'ch-1-gen', guildId: 'guild-1', name: 'general', kind: 'text', parentId: 'cat-1-txt', categoryName: 'Canales de texto', position: 0 },
    { id: 'ch-1-dev', guildId: 'guild-1', name: 'releases', kind: 'text', parentId: 'cat-1-txt', categoryName: 'Canales de texto', position: 1 },
    { id: 'vc-1-lounge', guildId: 'guild-1', name: 'Lounge', kind: 'voice', userCount: 2, parentId: 'cat-1-vc', categoryName: 'Salas de voz', position: 0 },
  ],
  'guild-2': [
    { id: 'ch-2-gen', guildId: 'guild-2', name: 'general', kind: 'text', parentId: 'cat-2-txt', categoryName: 'Canales de texto', position: 0 },
    { id: 'ch-2-clips', guildId: 'guild-2', name: 'clips', kind: 'text', parentId: 'cat-2-txt', categoryName: 'Canales de texto', position: 1 },
    { id: 'ch-2-news', guildId: 'guild-2', name: 'anuncios', kind: 'text', parentId: 'cat-2-txt', categoryName: 'Canales de texto', position: 2 },
    { id: 'vc-2-gaming', guildId: 'guild-2', name: 'Sala Gaming', kind: 'voice', userCount: 4, parentId: 'cat-2-games', categoryName: 'Juegos', position: 0 },
    { id: 'vc-2-chill', guildId: 'guild-2', name: 'Chill & Música', kind: 'voice', userCount: 1, parentId: 'cat-2-games', categoryName: 'Juegos', position: 1 },
  ],
  'guild-3': [
    { id: 'ch-3-gen', guildId: 'guild-3', name: 'proxmox', kind: 'text', parentId: 'cat-3-ops', categoryName: 'Infraestructura', position: 0 },
    { id: 'ch-3-docker', guildId: 'guild-3', name: 'docker-logs', kind: 'text', parentId: 'cat-3-ops', categoryName: 'Infraestructura', position: 1 },
    { id: 'vc-3-ops', guildId: 'guild-3', name: 'War Room', kind: 'voice', userCount: 2, parentId: 'cat-3-ops', categoryName: 'Infraestructura', position: 2 },
  ],
  'guild-4': [
    { id: 'ch-4-gen', guildId: 'guild-4', name: 'chat-stream', kind: 'text', parentId: 'cat-4-live', categoryName: 'Stream', position: 0 },
    { id: 'vc-4-live', guildId: 'guild-4', name: 'Cabina Live', kind: 'voice', userCount: 3, parentId: 'cat-4-live', categoryName: 'Stream', position: 1 },
  ],
};

let mockDiscordParticipants: DiscordVoiceParticipant[] = [
  {
    userId: 'u-rafa',
    username: 'rafaelednu',
    displayName: 'Rafaelednu',
    avatarUrl: null,
    volume: 100,
    muted: false,
    deafened: false,
    speaking: true,
  },
  {
    userId: 'u-carlos',
    username: 'carlosg',
    displayName: 'CarlosG',
    avatarUrl: null,
    volume: 85,
    muted: false,
    deafened: false,
    speaking: false,
  },
  {
    userId: 'u-alex',
    username: 'alex_99',
    displayName: 'Alex_99',
    avatarUrl: null,
    volume: 120,
    muted: false,
    deafened: false,
    speaking: false,
  },
  {
    userId: 'u-daniela',
    username: 'daniela',
    displayName: 'Daniela',
    avatarUrl: null,
    volume: 75,
    muted: false,
    deafened: false,
    speaking: false,
  },
];

let mockDiscordState: DiscordState = {
  connected: true,
  connecting: false,
  latencyMs: 24,
  error: null,
  guilds: MOCK_DISCORD_GUILDS,
  selectedGuildId: 'guild-2',
  channels: MOCK_DISCORD_CHANNELS_BY_GUILD['guild-2'],
  activeVoiceChannelId: 'vc-2-gaming',
  activeVoiceChannelName: 'Sala Gaming',
  participants: mockDiscordParticipants,
  selfUser: {
    userId: 'u-rafa',
    username: 'rafaelednu',
    displayName: 'Rafaelednu',
    avatarUrl: null,
    muted: false,
    deafened: false,
    status: 'active',
  },
};

function cloneMockDiscordState(): DiscordState {
  const jitter = Math.round(20 + Math.random() * 9);
  return {
    ...mockDiscordState,
    latencyMs: mockDiscordState.connected ? jitter : null,
    guilds: mockDiscordState.guilds.map((g) => ({ ...g })),
    channels: mockDiscordState.channels.map((c) => ({ ...c })),
    participants: mockDiscordState.participants.map((p) => ({ ...p })),
    selfUser: mockDiscordState.selfUser ? { ...mockDiscordState.selfUser } : null,
  };
}

export type LolMockScenario = 'healing' | 'armor' | 'assassin' | 'ap_cc' | 'balanced';
export type LolMockMode = 'CLASSIC' | 'KIWI' | 'CHERRY' | 'URF';

let mockLolBaseTime = 21 * 60 + 44;

function buildMockLolGameData(
  scenario: LolMockScenario = 'healing',
  mockMode: LolMockMode = 'CLASSIC'
): LolLiveGameData {
  mockLolBaseTime += 1;

  const selfItems = [
    { itemID: 1055, displayName: 'Espada de Doran', count: 1, price: 450, slot: 0 },
    { itemID: 3004, displayName: 'Manamune', count: 1, price: 2900, slot: 1 },
    { itemID: 3158, displayName: 'Botas Jonias', count: 1, price: 900, slot: 2 },
  ];

  const baseEnemies = {
    healing: [
      {
        championName: 'Jinx',
        summonerName: 'EnemyADC',
        team: 'CHAOS',
        position: 'BOTTOM',
        level: 12,
        isDead: false,
        scores: { kills: 3, deaths: 4, assists: 5, creepScore: 154, wardScore: 12 },
        items: [
          { itemID: 6672, displayName: 'Verdugo de Krakens', count: 1, price: 3100, slot: 0 },
          { itemID: 3072, displayName: 'Sanguinaria', count: 1, price: 3400, slot: 1 },
        ],
      },
      {
        championName: 'Soraka',
        summonerName: 'EnemySup',
        team: 'CHAOS',
        position: 'UTILITY',
        level: 11,
        isDead: false,
        scores: { kills: 1, deaths: 3, assists: 11, creepScore: 22, wardScore: 34 },
        items: [
          { itemID: 6617, displayName: 'Renovador de Piedra Lunar', count: 1, price: 2200, slot: 0 },
        ],
      },
      {
        championName: 'Thresh',
        summonerName: 'EnemyTank',
        team: 'CHAOS',
        position: 'TOP',
        level: 13,
        isDead: false,
        scores: { kills: 2, deaths: 3, assists: 7, creepScore: 148, wardScore: 19 },
        items: [
          { itemID: 3068, displayName: 'Égida de Fuego Solar', count: 1, price: 2700, slot: 0 },
        ],
      },
      {
        championName: 'Amumu',
        summonerName: 'EnemyJg',
        team: 'CHAOS',
        position: 'JUNGLE',
        level: 12,
        isDead: false,
        scores: { kills: 2, deaths: 4, assists: 8, creepScore: 128, wardScore: 20 },
        items: [
          { itemID: 3075, displayName: 'Cota de Espinas', count: 1, price: 2700, slot: 0 },
        ],
      },
      {
        championName: 'Orianna',
        summonerName: 'EnemyMid',
        team: 'CHAOS',
        position: 'MIDDLE',
        level: 13,
        isDead: false,
        scores: { kills: 3, deaths: 3, assists: 4, creepScore: 170, wardScore: 15 },
        items: [
          { itemID: 6655, displayName: 'Compañero de Luden', count: 1, price: 2850, slot: 0 },
        ],
      },
    ],
    armor: [
      {
        championName: 'Malphite',
        summonerName: 'RockSolid',
        team: 'CHAOS',
        position: 'TOP',
        level: 14,
        isDead: false,
        scores: { kills: 4, deaths: 2, assists: 6, creepScore: 162, wardScore: 16 },
        items: [
          { itemID: 3068, displayName: 'Égida de Fuego Solar', count: 1, price: 2700, slot: 0 },
          { itemID: 3075, displayName: 'Cota de Espinas', count: 1, price: 2700, slot: 1 },
          { itemID: 3047, displayName: 'Botas Blindadas', count: 1, price: 1200, slot: 2 },
        ],
      },
      {
        championName: 'Rammus',
        summonerName: 'OkJg',
        team: 'CHAOS',
        position: 'JUNGLE',
        level: 13,
        isDead: false,
        scores: { kills: 3, deaths: 2, assists: 9, creepScore: 130, wardScore: 21 },
        items: [
          { itemID: 3075, displayName: 'Cota de Espinas', count: 1, price: 2700, slot: 0 },
          { itemID: 3143, displayName: 'Presagio de Randuin', count: 1, price: 2700, slot: 1 },
        ],
      },
      {
        championName: 'Jinx',
        summonerName: 'EnemyADC',
        team: 'CHAOS',
        position: 'BOTTOM',
        level: 12,
        isDead: false,
        scores: { kills: 2, deaths: 4, assists: 3, creepScore: 150, wardScore: 10 },
        items: [{ itemID: 6672, displayName: 'Verdugo de Krakens', count: 1, price: 3100, slot: 0 }],
      },
      {
        championName: 'Leona',
        summonerName: 'EnemySup',
        team: 'CHAOS',
        position: 'UTILITY',
        level: 11,
        isDead: false,
        scores: { kills: 0, deaths: 4, assists: 10, creepScore: 28, wardScore: 30 },
        items: [{ itemID: 3190, displayName: 'Medallón Solari', count: 1, price: 2200, slot: 0 }],
      },
      {
        championName: 'Viktor',
        summonerName: 'EnemyMid',
        team: 'CHAOS',
        position: 'MIDDLE',
        level: 13,
        isDead: false,
        scores: { kills: 3, deaths: 3, assists: 4, creepScore: 175, wardScore: 14 },
        items: [{ itemID: 3157, displayName: 'Reloj de Zhonya', count: 1, price: 3250, slot: 0 }],
      },
    ],
    assassin: [
      {
        championName: 'Zed',
        summonerName: 'ShadowMid',
        team: 'CHAOS',
        position: 'MIDDLE',
        level: 15,
        isDead: false,
        scores: { kills: 9, deaths: 1, assists: 4, creepScore: 184, wardScore: 17 },
        items: [
          { itemID: 3142, displayName: 'Filo Fantasmal de Youmuu', count: 1, price: 2800, slot: 0 },
        ],
      },
      {
        championName: 'Khazix',
        summonerName: 'BugJg',
        team: 'CHAOS',
        position: 'JUNGLE',
        level: 14,
        isDead: false,
        scores: { kills: 6, deaths: 2, assists: 5, creepScore: 148, wardScore: 18 },
        items: [],
      },
      {
        championName: 'Jinx',
        summonerName: 'EnemyADC',
        team: 'CHAOS',
        position: 'BOTTOM',
        level: 12,
        isDead: false,
        scores: { kills: 2, deaths: 4, assists: 5, creepScore: 145, wardScore: 11 },
        items: [],
      },
      {
        championName: 'Thresh',
        summonerName: 'EnemySup',
        team: 'CHAOS',
        position: 'UTILITY',
        level: 11,
        isDead: false,
        scores: { kills: 1, deaths: 3, assists: 9, creepScore: 24, wardScore: 31 },
        items: [],
      },
      {
        championName: 'Garen',
        summonerName: 'EnemyTop',
        team: 'CHAOS',
        position: 'TOP',
        level: 13,
        isDead: false,
        scores: { kills: 2, deaths: 3, assists: 2, creepScore: 165, wardScore: 12 },
        items: [],
      },
    ],
    ap_cc: [
      {
        championName: 'Syndra',
        summonerName: 'OrbQueen',
        team: 'CHAOS',
        position: 'MIDDLE',
        level: 14,
        isDead: false,
        scores: { kills: 8, deaths: 1, assists: 6, creepScore: 188, wardScore: 19 },
        items: [{ itemID: 6655, displayName: 'Compañero de Luden', count: 1, price: 2850, slot: 0 }],
      },
      {
        championName: 'Amumu',
        summonerName: 'SadMummy',
        team: 'CHAOS',
        position: 'JUNGLE',
        level: 13,
        isDead: false,
        scores: { kills: 3, deaths: 2, assists: 10, creepScore: 132, wardScore: 22 },
        items: [],
      },
      {
        championName: 'Morgana',
        summonerName: 'BindSup',
        team: 'CHAOS',
        position: 'UTILITY',
        level: 12,
        isDead: false,
        scores: { kills: 1, deaths: 2, assists: 11, creepScore: 26, wardScore: 36 },
        items: [],
      },
      {
        championName: 'Brand',
        summonerName: 'BurnBot',
        team: 'CHAOS',
        position: 'BOTTOM',
        level: 12,
        isDead: false,
        scores: { kills: 4, deaths: 3, assists: 7, creepScore: 144, wardScore: 14 },
        items: [],
      },
      {
        championName: 'Gwen',
        summonerName: 'SnipTop',
        team: 'CHAOS',
        position: 'TOP',
        level: 13,
        isDead: false,
        scores: { kills: 3, deaths: 3, assists: 3, creepScore: 168, wardScore: 13 },
        items: [],
      },
    ],
    balanced: [
      {
        championName: 'Jinx',
        summonerName: 'EnemyADC',
        team: 'CHAOS',
        position: 'BOTTOM',
        level: 12,
        isDead: false,
        scores: { kills: 3, deaths: 4, assists: 4, creepScore: 152, wardScore: 12 },
        items: [{ itemID: 6672, displayName: 'Verdugo de Krakens', count: 1, price: 3100, slot: 0 }],
      },
      {
        championName: 'Thresh',
        summonerName: 'EnemySup',
        team: 'CHAOS',
        position: 'UTILITY',
        level: 11,
        isDead: false,
        scores: { kills: 1, deaths: 4, assists: 7, creepScore: 25, wardScore: 29 },
        items: [],
      },
      {
        championName: 'LeeSin',
        summonerName: 'EnemyJg',
        team: 'CHAOS',
        position: 'JUNGLE',
        level: 12,
        isDead: false,
        scores: { kills: 3, deaths: 3, assists: 5, creepScore: 138, wardScore: 18 },
        items: [],
      },
      {
        championName: 'Ahri',
        summonerName: 'EnemyMid',
        team: 'CHAOS',
        position: 'MIDDLE',
        level: 13,
        isDead: false,
        scores: { kills: 3, deaths: 3, assists: 4, creepScore: 172, wardScore: 15 },
        items: [],
      },
      {
        championName: 'Darius',
        summonerName: 'EnemyTop',
        team: 'CHAOS',
        position: 'TOP',
        level: 13,
        isDead: false,
        scores: { kills: 2, deaths: 3, assists: 2, creepScore: 164, wardScore: 11 },
        items: [],
      },
    ],
  }[scenario];

  return {
    activePlayer: {
      summonerName: 'Rafaelednu',
      level: 13,
      currentGold: 2840,
    },
    allPlayers: [
      {
        championName: 'Ezreal',
        summonerName: 'Rafaelednu',
        team: 'ORDER',
        position: 'BOTTOM',
        level: 13,
        isDead: false,
        scores: { kills: 5, deaths: 1, assists: 8, creepScore: 168, wardScore: 18 },
        items: selfItems,
      },
      ...baseEnemies,
    ],
    events: {
      Events: [
        { EventID: 1, EventName: 'GameStart', EventTime: 0 },
        { EventID: 2, EventName: 'DragonKill', EventTime: 1080, DragonType: 'Chemtech' },
      ],
    },
    gameData: {
      gameMode: mockMode,
      gameTime: mockLolBaseTime,
      mapName: mockMode === 'KIWI' ? 'Map12' : mockMode === 'CHERRY' ? 'Map30' : 'Map11',
    },
  };
}

function generateMockMetrics(): SystemMetrics {
  const t = Date.now() / 1000;
  const wave = (Math.sin(t * 0.7) + 1) * 0.5;
  const cpuUsage = Math.round((14 + wave * 28 + Math.random() * 6) * 10) / 10;
  const cpuCores = Array.from({ length: 8 }, (_, idx) => {
    const offset = Math.sin(t * 0.9 + idx * 0.8) * 12;
    return Math.max(2, Math.min(98, Math.round((cpuUsage + offset) * 10) / 10));
  });
  const memoryTotalBytes = 32 * 1024 * 1024 * 1024;
  const memoryUsedBytes = Math.round(memoryTotalBytes * (0.42 + wave * 0.05));
  const rxRate = Math.round(180_000 + Math.random() * 1_450_000);
  const txRate = Math.round(45_000 + Math.random() * 420_000);
  mockNetRxTotal += rxRate;
  mockNetTxTotal += txRate;

  return {
    cpuUsage,
    cpuCores,
    memoryUsedBytes,
    memoryTotalBytes,
    memoryPercent: Math.round((memoryUsedBytes / memoryTotalBytes) * 1000) / 10,
    uptimeSeconds: Math.floor((Date.now() - mockStartTime) / 1000),
    hostname: 'HALO-WORKSTATION',
    disks: [
      {
        name: 'NVMe Sistema',
        mountPoint: 'C:\\',
        usedBytes: 412 * 1024 * 1024 * 1024,
        totalBytes: 1000 * 1024 * 1024 * 1024,
        percent: 41.2,
      },
      {
        name: 'Proyectos & Media',
        mountPoint: 'D:\\',
        usedBytes: 1180 * 1024 * 1024 * 1024,
        totalBytes: 2000 * 1024 * 1024 * 1024,
        percent: 59.0,
      },
    ],
    network: {
      rxBytesPerSec: rxRate,
      txBytesPerSec: txRate,
      totalRxBytes: mockNetRxTotal,
      totalTxBytes: mockNetTxTotal,
      interfaces: [
        {
          name: 'Ethernet 2.5GbE',
          rxBytesPerSec: rxRate,
          txBytesPerSec: txRate,
          totalRxBytes: mockNetRxTotal,
          totalTxBytes: mockNetTxTotal,
        },
        {
          name: 'Wi-Fi 6E',
          rxBytesPerSec: 0,
          txBytesPerSec: 0,
          totalRxBytes: 84_210_112,
          totalTxBytes: 19_410_330,
        },
      ],
    },
    timestamp: Date.now(),
  };
}

export const platform = {
  isTauri,

  store: {
    async get<T>(key: string): Promise<T | undefined> {
      if (isTauri) {
        try {
          const store = await getTauriStateStore();
          return await store.get<T>(key);
        } catch (err) {
          console.warn('[Halo Deck] store.get warning:', err);
          return undefined;
        }
      }
      const data = readLocalJson<T>(STATE_STORAGE_KEY);
      return data[key];
    },
    async set(key: string, value: unknown): Promise<void> {
      if (isTauri) {
        const store = await getTauriStateStore();
        await store.set(key, value);
        await store.save();
        return;
      }
      const data = readLocalJson<unknown>(STATE_STORAGE_KEY);
      data[key] = value;
      writeLocalJson(STATE_STORAGE_KEY, data);
    },
    async delete(key: string): Promise<void> {
      if (isTauri) {
        const store = await getTauriStateStore();
        await store.delete(key);
        await store.save();
        return;
      }
      const data = readLocalJson<unknown>(STATE_STORAGE_KEY);
      delete data[key];
      writeLocalJson(STATE_STORAGE_KEY, data);
    },
    async reload(): Promise<void> {
      if (isTauri) {
        try {
          const store = await getTauriStateStore();
          await store.reload();
        } catch {
          // state.json may not exist yet on first launch
        }
      }
    },
  },

  secrets: {
    async get(instanceId: string, fieldKey: string): Promise<string | undefined> {
      const fullKey = makeSecretKey(instanceId, fieldKey);
      if (isTauri) {
        try {
          const store = await getTauriSecretsStore();
          return await store.get<string>(fullKey);
        } catch (err) {
          console.warn('[Halo Deck] secrets.get warning:', err);
          return undefined;
        }
      }
      const data = readLocalJson<string>(SECRETS_STORAGE_KEY);
      return data[fullKey];
    },
    async set(instanceId: string, fieldKey: string, value: string): Promise<void> {
      const fullKey = makeSecretKey(instanceId, fieldKey);
      if (isTauri) {
        const store = await getTauriSecretsStore();
        if (value === '') {
          await store.delete(fullKey);
        } else {
          await store.set(fullKey, value);
        }
        await store.save();
        return;
      }
      const data = readLocalJson<string>(SECRETS_STORAGE_KEY);
      if (value === '') {
        delete data[fullKey];
      } else {
        data[fullKey] = value;
      }
      writeLocalJson(SECRETS_STORAGE_KEY, data);
    },
    async deleteInstanceSecrets(instanceId: string): Promise<void> {
      const prefix = `${instanceId}:`;
      if (isTauri) {
        const store = await getTauriSecretsStore();
        const keys = await store.keys();
        let changed = false;
        for (const k of keys) {
          if (k.startsWith(prefix)) {
            await store.delete(k);
            changed = true;
          }
        }
        if (changed) await store.save();
        return;
      }
      const data = readLocalJson<string>(SECRETS_STORAGE_KEY);
      for (const k of Object.keys(data)) {
        if (k.startsWith(prefix)) {
          delete data[k];
        }
      }
      writeLocalJson(SECRETS_STORAGE_KEY, data);
    },
    async getAllEntries(): Promise<Record<string, string>> {
      if (isTauri) {
        try {
          const store = await getTauriSecretsStore();
          try {
            await store.reload();
          } catch {
            // secrets.json does not exist yet on first launch
          }
          const entries = await store.entries<string>();
          const result: Record<string, string> = {};
          for (const [k, v] of entries) {
            if (typeof v === 'string') result[k] = v;
          }
          return result;
        } catch (err) {
          console.warn('[Halo Deck] secrets.getAllEntries warning:', err);
          return {};
        }
      }
      return readLocalJson<string>(SECRETS_STORAGE_KEY);
    },
  },

  async httpFetch(url: string, options?: RequestInit): Promise<Response> {
    if (isTauri) {
      const { fetch: tauriFetch } = await import('@tauri-apps/plugin-http');
      return tauriFetch(url, options);
    }
    return window.fetch(url, options);
  },

  async systemMetrics(): Promise<SystemMetrics> {
    if (isTauri) {
      const { invoke } = await import('@tauri-apps/api/core');
      return invoke<SystemMetrics>('system_metrics');
    }
    return generateMockMetrics();
  },

  async mediaSession(): Promise<MediaSession> {
    if (isTauri) {
      const { invoke } = await import('@tauri-apps/api/core');
      return invoke<MediaSession>('media_session');
    }
    return { ...mockMediaState };
  },

  async mediaControl(action: 'play_pause' | 'next' | 'previous'): Promise<void> {
    if (isTauri) {
      const { invoke } = await import('@tauri-apps/api/core');
      await invoke('media_control', { action });
      return;
    }
    if (action === 'play_pause') {
      mockMediaState = { ...mockMediaState, isPlaying: !mockMediaState.isPlaying };
    } else if (action === 'next') {
      mockMediaState = {
        ...mockMediaState,
        title: 'Resonance (Lo-Fi Edit)',
        artist: 'HOME · Halo Radio',
        album: 'Odyssey',
        isPlaying: true,
      };
    } else {
      mockMediaState = {
        ...mockMediaState,
        title: 'Midnight City (Synthwave Mix)',
        artist: 'M83 · Halo Radio',
        album: 'Hurry Up, Were Dreaming',
        isPlaying: true,
      };
    }
  },

  audio: {
    async getState(): Promise<AudioState> {
      if (isTauri) {
        const { invoke } = await import('@tauri-apps/api/core');
        return invoke<AudioState>('audio_state');
      }
      return {
        ...mockAudioState,
        devices: mockAudioState.devices.map((d) => ({ ...d })),
      };
    },
    async setVolume(volume: number): Promise<AudioState> {
      const clamped = Math.max(0, Math.min(1, volume));
      if (isTauri) {
        const { invoke } = await import('@tauri-apps/api/core');
        return invoke<AudioState>('audio_set_volume', { volume: clamped });
      }
      mockAudioState = { ...mockAudioState, volume: clamped, muted: clamped === 0 };
      return platform.audio.getState();
    },
    async stepVolume(delta: number): Promise<AudioState> {
      if (isTauri) {
        const { invoke } = await import('@tauri-apps/api/core');
        return invoke<AudioState>('audio_step_volume', { delta });
      }
      const nextVol = Math.max(0, Math.min(1, mockAudioState.volume + delta));
      mockAudioState = { ...mockAudioState, volume: nextVol };
      return platform.audio.getState();
    },
    async toggleMute(): Promise<AudioState> {
      if (isTauri) {
        const { invoke } = await import('@tauri-apps/api/core');
        return invoke<AudioState>('audio_toggle_mute');
      }
      mockAudioState = { ...mockAudioState, muted: !mockAudioState.muted };
      return platform.audio.getState();
    },
    async setDefaultDevice(deviceId: string): Promise<AudioState> {
      if (isTauri) {
        const { invoke } = await import('@tauri-apps/api/core');
        return invoke<AudioState>('audio_set_default_device', { deviceId });
      }
      const found = mockAudioState.devices.find((d) => d.id === deviceId);
      if (found) {
        mockAudioState = {
          ...mockAudioState,
          defaultDeviceId: found.id,
          defaultDeviceName: found.name,
          devices: mockAudioState.devices.map((d) => ({
            ...d,
            isDefault: d.id === deviceId,
          })),
        };
      }
      return platform.audio.getState();
    },
  },

  discord: {
    async authorize(
      clientId: string,
      clientSecret: string,
      redirectUri = 'http://127.0.0.1'
    ): Promise<DiscordAuthorizeResult> {
      if (isTauri) {
        const { invoke } = await import('@tauri-apps/api/core');
        return invoke<DiscordAuthorizeResult>('discord_authorize', {
          clientId,
          clientSecret,
          redirectUri: redirectUri || null,
        });
      }
      mockDiscordState = {
        ...mockDiscordState,
        connected: true,
        error: null,
        latencyMs: 22,
      };
      return {
        accessToken: 'mock-discord-oauth2-token',
        state: cloneMockDiscordState(),
      };
    },
    async connect(clientId: string, accessToken?: string): Promise<DiscordState> {
      if (isTauri) {
        const { invoke } = await import('@tauri-apps/api/core');
        return invoke<DiscordState>('discord_connect', {
          clientId,
          accessToken: accessToken || null,
        });
      }
      mockDiscordState = {
        ...mockDiscordState,
        connected: true,
        error: null,
      };
      return cloneMockDiscordState();
    },
    async getState(guildId?: string | null): Promise<DiscordState> {
      if (isTauri) {
        const { invoke } = await import('@tauri-apps/api/core');
        return invoke<DiscordState>('discord_get_state', {
          guildId: guildId ?? null,
        });
      }
      if (guildId && MOCK_DISCORD_CHANNELS_BY_GUILD[guildId]) {
        mockDiscordState = {
          ...mockDiscordState,
          selectedGuildId: guildId,
          channels: MOCK_DISCORD_CHANNELS_BY_GUILD[guildId],
        };
      }
      return cloneMockDiscordState();
    },
    async selectGuild(guildId: string): Promise<DiscordState> {
      if (isTauri) {
        const { invoke } = await import('@tauri-apps/api/core');
        return invoke<DiscordState>('discord_select_guild', { guildId });
      }
      mockDiscordState = {
        ...mockDiscordState,
        selectedGuildId: guildId,
        channels: MOCK_DISCORD_CHANNELS_BY_GUILD[guildId] ?? [],
      };
      return cloneMockDiscordState();
    },
    async setMute(muted: boolean): Promise<DiscordState> {
      if (isTauri) {
        const { invoke } = await import('@tauri-apps/api/core');
        return invoke<DiscordState>('discord_set_mute', { muted });
      }
      if (mockDiscordState.selfUser) {
        const deafened = mockDiscordState.selfUser.deafened;
        mockDiscordState = {
          ...mockDiscordState,
          selfUser: {
            ...mockDiscordState.selfUser,
            muted,
            status: deafened ? 'deafened' : muted ? 'muted' : 'active',
          },
          participants: mockDiscordState.participants.map((p) =>
            p.userId === mockDiscordState.selfUser?.userId
              ? { ...p, muted, speaking: muted ? false : p.speaking }
              : p
          ),
        };
      }
      return cloneMockDiscordState();
    },
    async setDeafen(deafened: boolean): Promise<DiscordState> {
      if (isTauri) {
        const { invoke } = await import('@tauri-apps/api/core');
        return invoke<DiscordState>('discord_set_deafen', { deafened });
      }
      if (mockDiscordState.selfUser) {
        const muted = deafened ? true : mockDiscordState.selfUser.muted;
        mockDiscordState = {
          ...mockDiscordState,
          selfUser: {
            ...mockDiscordState.selfUser,
            deafened,
            muted,
            status: deafened ? 'deafened' : muted ? 'muted' : 'active',
          },
          participants: mockDiscordState.participants.map((p) =>
            p.userId === mockDiscordState.selfUser?.userId
              ? { ...p, deafened, muted, speaking: deafened || muted ? false : p.speaking }
              : p
          ),
        };
      }
      return cloneMockDiscordState();
    },
    async selectVoiceChannel(channelId: string | null): Promise<DiscordState> {
      if (isTauri) {
        const { invoke } = await import('@tauri-apps/api/core');
        return invoke<DiscordState>('discord_select_voice_channel', { channelId });
      }
      if (!channelId) {
        mockDiscordState = {
          ...mockDiscordState,
          activeVoiceChannelId: null,
          activeVoiceChannelName: null,
          participants: [],
        };
        return cloneMockDiscordState();
      }
      const allChannels = Object.values(MOCK_DISCORD_CHANNELS_BY_GUILD).flat();
      const target = allChannels.find((c) => c.id === channelId && c.kind === 'voice');
      mockDiscordState = {
        ...mockDiscordState,
        activeVoiceChannelId: target?.id ?? channelId,
        activeVoiceChannelName: target?.name ?? 'Sala de voz',
        participants: mockDiscordParticipants.map((p) => ({ ...p })),
      };
      return cloneMockDiscordState();
    },
    async setUserVolume(userId: string, volume: number): Promise<DiscordState> {
      const clamped = Math.max(0, Math.min(200, Math.round(volume)));
      if (isTauri) {
        const { invoke } = await import('@tauri-apps/api/core');
        return invoke<DiscordState>('discord_set_user_volume', { userId, volume: clamped });
      }
      mockDiscordParticipants = mockDiscordParticipants.map((p) =>
        p.userId === userId ? { ...p, volume: clamped } : p
      );
      mockDiscordState = {
        ...mockDiscordState,
        participants: mockDiscordState.participants.map((p) =>
          p.userId === userId ? { ...p, volume: clamped } : p
        ),
      };
      return cloneMockDiscordState();
    },
    async setUserMute(userId: string, muted: boolean): Promise<DiscordState> {
      if (isTauri) {
        const { invoke } = await import('@tauri-apps/api/core');
        return invoke<DiscordState>('discord_set_user_mute', { userId, muted });
      }
      mockDiscordParticipants = mockDiscordParticipants.map((p) =>
        p.userId === userId ? { ...p, muted, speaking: muted ? false : p.speaking } : p
      );
      mockDiscordState = {
        ...mockDiscordState,
        participants: mockDiscordState.participants.map((p) =>
          p.userId === userId ? { ...p, muted, speaking: muted ? false : p.speaking } : p
        ),
      };
      return cloneMockDiscordState();
    },
    async disconnect(): Promise<DiscordState> {
      if (isTauri) {
        const { invoke } = await import('@tauri-apps/api/core');
        return invoke<DiscordState>('discord_disconnect_ipc');
      }
      mockDiscordState = {
        ...mockDiscordState,
        connected: false,
        latencyMs: null,
        activeVoiceChannelId: null,
        activeVoiceChannelName: null,
        participants: [],
        selfUser: mockDiscordState.selfUser
          ? { ...mockDiscordState.selfUser, status: 'disconnected' }
          : null,
      };
      return cloneMockDiscordState();
    },
  },

  lol: {
    async getLiveGameData(
      endpoint = 'https://127.0.0.1:2999/liveclientdata/allgamedata',
      mockScenario: LolMockScenario = 'healing',
      mockMode: LolMockMode = 'CLASSIC'
    ): Promise<LolLiveGameData> {
      if (isTauri) {
        const { invoke } = await import('@tauri-apps/api/core');
        return invoke<LolLiveGameData>('lol_live_game_data', {
          endpoint: endpoint || null,
        });
      }
      return buildMockLolGameData(mockScenario, mockMode);
    },
  },

  async launchTarget(target: string): Promise<void> {
    if (isTauri) {
      if (/^https?:\/\//i.test(target)) {
        const { openUrl } = await import('@tauri-apps/plugin-opener');
        await openUrl(target);
        return;
      }
      const { invoke } = await import('@tauri-apps/api/core');
      await invoke('launch_target', { target });
      return;
    }
    if (/^https?:\/\//i.test(target)) {
      window.open(target, '_blank', 'noopener,noreferrer');
      return;
    }
    window.dispatchEvent(
      new CustomEvent('halo-toast', {
        detail: `Modo navegador: lanzamiento nativo simulado (${target})`,
      })
    );
  },

  windows: {
    async openStudio(instanceId?: string): Promise<void> {
      if (isTauri) {
        const { invoke } = await import('@tauri-apps/api/core');
        await invoke('open_studio_window', { instanceId: instanceId ?? null });
        return;
      }
      window.location.hash = '#/studio';
    },
    async openDesktopWidget(
      instanceId: string,
      bounds?: DesktopBounds,
      layer: WindowLayer = 'desktop',
      locked = false
    ): Promise<void> {
      if (isTauri) {
        const { invoke } = await import('@tauri-apps/api/core');
        await invoke('open_widget_window', {
          instanceId,
          bounds: bounds ?? null,
          layer,
          locked,
        });
        return;
      }
      const w = bounds?.width ?? 420;
      const h = bounds?.height ?? 320;
      window.open(
        `${window.location.pathname}#/widget/${encodeURIComponent(instanceId)}`,
        `halo-widget-${instanceId}`,
        `width=${w},height=${h}`
      );
    },
    async closeDesktopWidget(instanceId: string): Promise<void> {
      if (isTauri) {
        const { invoke } = await import('@tauri-apps/api/core');
        await invoke('close_widget_window', { instanceId });
      }
    },
    async pinWidgetToDesktop(label: string, layer: WindowLayer = 'desktop'): Promise<void> {
      if (isTauri) {
        const { invoke } = await import('@tauri-apps/api/core');
        await invoke('pin_widget_to_desktop', { label, layer });
      }
    },
    async setWidgetLayer(instanceId: string, layer: WindowLayer): Promise<void> {
      if (isTauri) {
        const { invoke } = await import('@tauri-apps/api/core');
        await invoke('set_widget_window_layer', { instanceId, layer });
      }
    },
    async setWidgetLocked(instanceId: string, locked: boolean): Promise<void> {
      if (isTauri) {
        const { invoke } = await import('@tauri-apps/api/core');
        await invoke('set_widget_window_locked', { instanceId, locked });
      }
    },
    async showMainWindow(): Promise<void> {
      if (isTauri) {
        const { invoke } = await import('@tauri-apps/api/core');
        await invoke('show_main_window');
      }
    },
    async hideMainWindow(): Promise<void> {
      if (isTauri) {
        const { invoke } = await import('@tauri-apps/api/core');
        await invoke('hide_main_window');
      }
    },
    async saveAndRunInstaller(fileName: string, bytes: number[]): Promise<void> {
      if (isTauri) {
        const { invoke } = await import('@tauri-apps/api/core');
        await invoke('save_and_run_installer', { fileName, bytes });
      }
    },
    async listMonitors(): Promise<MonitorInfo[]> {
      if (isTauri) {
        const { invoke } = await import('@tauri-apps/api/core');
        return invoke<MonitorInfo[]>('list_monitors');
      }
      return [
        {
          id: 'DISPLAY1',
          name: 'DISPLAY1 (1920×1080 Principal)',
          width: 1920,
          height: 1080,
          x: 0,
          y: 0,
          scaleFactor: 1,
          isPrimary: true,
        },
        {
          id: 'DISPLAY2',
          name: 'DISPLAY2 (1920×1080)',
          width: 1920,
          height: 1080,
          x: 1920,
          y: 0,
          scaleFactor: 1,
          isPrimary: false,
        },
        {
          id: 'XENEON-EDGE',
          name: 'XENEON-EDGE (2560×720)',
          width: 2560,
          height: 720,
          x: 0,
          y: 1080,
          scaleFactor: 1,
          isPrimary: false,
        },
      ];
    },
    async moveDashboardToMonitor(monitorId: string): Promise<void> {
      if (isTauri) {
        const { invoke } = await import('@tauri-apps/api/core');
        await invoke('move_dashboard_to_monitor', { monitorId });
      }
    },
    async toggleAutostart(enableAuto: boolean): Promise<boolean> {
      if (isTauri) {
        const autostart = await import('@tauri-apps/plugin-autostart');
        if (enableAuto) {
          await autostart.enable();
        } else {
          await autostart.disable();
        }
        return autostart.isEnabled();
      }
      window.localStorage.setItem('halo-deck-autostart', String(enableAuto));
      return enableAuto;
    },
    async isAutostartEnabled(): Promise<boolean> {
      if (isTauri) {
        const autostart = await import('@tauri-apps/plugin-autostart');
        return autostart.isEnabled();
      }
      return window.localStorage.getItem('halo-deck-autostart') === 'true';
    },
  },

  events: {
    async emitStateUpdated(): Promise<void> {
      if (isTauri) {
        const { emit } = await import('@tauri-apps/api/event');
        await emit(SYNC_EVENT_NAME, { source: WINDOW_CLIENT_ID, ts: Date.now() });
        return;
      }
      try {
        const channel = new BroadcastChannel(SYNC_EVENT_NAME);
        channel.postMessage({ source: WINDOW_CLIENT_ID, ts: Date.now() });
        channel.close();
      } catch {
        // Ignore if BroadcastChannel unavailable
      }
    },
    subscribeStateUpdated(handler: (source?: string) => void): () => void {
      let unlistenTauri: (() => void) | null = null;
      let disposed = false;

      if (isTauri) {
        import('@tauri-apps/api/event')
          .then(({ listen }) =>
            listen<{ source?: string }>(SYNC_EVENT_NAME, (event) => {
              if (!disposed && event.payload?.source !== WINDOW_CLIENT_ID) {
                handler(event.payload?.source);
              }
            })
          )
          .then((unlisten) => {
            if (disposed) {
              unlisten();
            } else {
              unlistenTauri = unlisten;
            }
          })
          .catch(() => {});
      }

      const onStorage = (e: StorageEvent) => {
        if (e.key === STATE_STORAGE_KEY || e.key === SECRETS_STORAGE_KEY) {
          handler('storage');
        }
      };
      window.addEventListener('storage', onStorage);

      let channel: BroadcastChannel | null = null;
      try {
        channel = new BroadcastChannel(SYNC_EVENT_NAME);
        channel.onmessage = (ev: MessageEvent<{ source?: string }>) => {
          if (ev.data?.source !== WINDOW_CLIENT_ID) {
            handler(ev.data?.source);
          }
        };
      } catch {
        channel = null;
      }

      return () => {
        disposed = true;
        if (unlistenTauri) unlistenTauri();
        window.removeEventListener('storage', onStorage);
        if (channel) channel.close();
      };
    },
  },

  dialog: {
    async openFile(options: {
      title?: string;
      filters?: { name: string; extensions: string[] }[];
    }): Promise<{ name: string; path?: string; bytes: Uint8Array; text: string } | null> {
      if (isTauri) {
        const { open } = await import('@tauri-apps/plugin-dialog');
        const { readFile } = await import('@tauri-apps/plugin-fs');
        const selected = await open({
          title: options.title,
          multiple: false,
          filters: options.filters,
        });
        if (!selected || Array.isArray(selected)) return null;
        const bytes = await readFile(selected);
        const text = new TextDecoder().decode(bytes);
        const name = selected.split(/[\\/]/).pop() ?? 'file';
        return { name, path: selected, bytes, text };
      }

      return new Promise((resolve) => {
        const input = document.createElement('input');
        input.type = 'file';
        if (options.filters && options.filters.length > 0) {
          input.accept = options.filters
            .flatMap((f) => f.extensions.map((ext) => `.${ext}`))
            .join(',');
        }
        input.onchange = async () => {
          const file = input.files?.[0];
          if (!file) {
            resolve(null);
            return;
          }
          const buffer = await file.arrayBuffer();
          const bytes = new Uint8Array(buffer);
          const text = new TextDecoder().decode(bytes);
          resolve({ name: file.name, bytes, text });
        };
        input.click();
      });
    },

    async saveTextFile(options: {
      title?: string;
      defaultName: string;
      filters?: { name: string; extensions: string[] }[];
      content: string;
    }): Promise<boolean> {
      if (isTauri) {
        const { save } = await import('@tauri-apps/plugin-dialog');
        const { writeTextFile } = await import('@tauri-apps/plugin-fs');
        const path = await save({
          title: options.title,
          defaultPath: options.defaultName,
          filters: options.filters,
        });
        if (!path) return false;
        await writeTextFile(path, options.content);
        return true;
      }

      const blob = new Blob([options.content], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = options.defaultName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      return true;
    },

    async saveBinaryFile(options: {
      title?: string;
      defaultName: string;
      filters?: { name: string; extensions: string[] }[];
      bytes: Uint8Array;
    }): Promise<boolean> {
      if (isTauri) {
        const { save } = await import('@tauri-apps/plugin-dialog');
        const { writeFile } = await import('@tauri-apps/plugin-fs');
        const path = await save({
          title: options.title,
          defaultPath: options.defaultName,
          filters: options.filters,
        });
        if (!path) return false;
        await writeFile(path, options.bytes);
        return true;
      }

      const copy = new Uint8Array(options.bytes.byteLength);
      copy.set(options.bytes);
      const blob = new Blob([copy.buffer], { type: 'application/zip' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = options.defaultName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      return true;
    },
  },
};
