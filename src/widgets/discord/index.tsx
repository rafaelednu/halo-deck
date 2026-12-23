import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  Hash,
  HeadphoneOff,
  Headphones,
  KeyRound,
  Mic,
  MicOff,
  PanelLeftClose,
  PanelLeftOpen,
  PhoneOff,
  RefreshCw,
  Settings,
  ShieldCheck,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { isTauri, platform } from '../../core/platform.ts';
import { hexToRgba } from '../../core/theme.ts';
import type {
  DiscordState,
  DiscordVoiceParticipant,
  WidgetComponentProps,
  WidgetDefinition,
} from '../../core/types.ts';

const AVATAR_GRADIENTS = [
  'linear-gradient(135deg, #0ea5e9, #2563eb)',
  'linear-gradient(135deg, #10b981, #0d9488)',
  'linear-gradient(135deg, #8b5cf6, #6366f1)',
  'linear-gradient(135deg, #f43f5e, #e11d48)',
  'linear-gradient(135deg, #f59e0b, #ea580c)',
  'linear-gradient(135deg, #06b6d4, #3b82f6)',
];

function getAvatarGradient(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return AVATAR_GRADIENTS[hash % AVATAR_GRADIENTS.length];
}

function getInitials(name: string): string {
  const clean = name.trim();
  if (!clean) return '?';
  const parts = clean.split(/[\s_-]+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return clean.slice(0, 2).toUpperCase();
}

function DiscordBrandIcon({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      className={className}
      aria-hidden="true"
    >
      <path d="M20.317 4.37a19.79 19.79 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994a.076.076 0 0 0-.041-.106 13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.028zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418z" />
    </svg>
  );
}

function UserAvatar({
  name,
  avatarUrl,
  speaking,
  sizeClass = 'h-8 w-8',
}: {
  name: string;
  avatarUrl?: string | null;
  speaking?: boolean;
  sizeClass?: string;
}) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const showImage = Boolean(avatarUrl && failedSrc !== avatarUrl);
  return (
    <div
      className={`relative flex shrink-0 items-center justify-center overflow-hidden rounded-full text-[0.72em] font-bold text-white transition-all duration-150 ${sizeClass}`}
      style={{
        background: showImage ? undefined : getAvatarGradient(name),
        boxShadow: speaking
          ? '0 0 0 2px #34D399, 0 0 12px rgba(52, 211, 153, 0.45)'
          : '0 0 0 1px rgba(255, 255, 255, 0.14)',
      }}
    >
      {showImage && avatarUrl ? (
        <img
          src={avatarUrl}
          alt={name}
          onError={() => setFailedSrc(avatarUrl)}
          className="h-full w-full object-cover"
        />
      ) : (
        <span>{getInitials(name)}</span>
      )}
    </div>
  );
}

function DiscordWidget({
  instance,
  resolvedTheme,
  updateSettings,
  getSecret,
  setSecret,
  openStudio,
}: WidgetComponentProps) {
  const showServersSidebar = instance.settings.showServersSidebar !== false;
  const showChannelsList = instance.settings.showChannelsList !== false;
  const showVolumeSliders = instance.settings.showVolumeSliders !== false;
  const rawPoll = Number(instance.settings.pollSeconds);
  const pollSeconds = Number.isFinite(rawPoll)
    ? Math.max(1, Math.min(30, Math.round(rawPoll)))
    : 2;

  const clientId = getSecret('clientId').trim();
  const clientSecret = getSecret('clientSecret').trim();
  const accessToken = getSecret('accessToken').trim();
  const redirectUri =
    String(instance.settings.redirectUri ?? 'http://127.0.0.1').trim() ||
    'http://127.0.0.1';

  const [discord, setDiscord] = useState<DiscordState | null>(null);
  const [selectedTextChannelId, setSelectedTextChannelId] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [showSetup, setShowSetup] = useState(false);
  const [failedGuildIcons, setFailedGuildIcons] = useState<Record<string, boolean>>({});
  const [collapsedCategories, setCollapsedCategories] = useState<Record<string, boolean>>({});
  const [authFeedback, setAuthFeedback] = useState<{
    kind: 'info' | 'success' | 'error';
    text: string;
  } | null>(null);
  const [draggingVolumes, setDraggingVolumes] = useState<Record<string, number>>({});
  const draggingRef = useRef<Set<string>>(new Set());
  const inFlightRef = useRef(false);

  const accent = resolvedTheme.accentColor || '#38BDF8';
  const subtleBorder = hexToRgba(
    resolvedTheme.borderColor,
    Math.max(0.08, resolvedTheme.borderOpacity)
  );
  const compact = resolvedTheme.visibility.compactMode;

  const syncDiscord = useCallback(
    async (forceReconnect = false) => {
      if (inFlightRef.current && !forceReconnect) return;
      inFlightRef.current = true;
      try {
        if (!isTauri) {
          const next = forceReconnect
            ? await platform.discord.connect('mock-client-id', 'mock-token')
            : await platform.discord.getState();
          setDiscord(next);
          return;
        }

        if (!clientId || clientId.length < 10) {
          setDiscord({
            connected: false,
            connecting: false,
            latencyMs: null,
            error: 'Configura tu Client ID y Client Secret en Widget Studio y pulsa Autorizar.',
            guilds: [],
            selectedGuildId: null,
            channels: [],
            activeVoiceChannelId: null,
            activeVoiceChannelName: null,
            participants: [],
            selfUser: null,
          });
          return;
        }

        if (forceReconnect) {
          const next = await platform.discord.connect(clientId, accessToken || undefined);
          setDiscord(next);
          return;
        }

        const current = await platform.discord.getState();
        if (!current.connected) {
          const next = await platform.discord.connect(clientId, accessToken || undefined);
          setDiscord(next);
        } else {
          setDiscord(current);
        }
      } catch (err) {
        setDiscord({
          connected: false,
          connecting: false,
          latencyMs: null,
          error:
            err instanceof Error ? err.message : 'No se pudo conectar con Discord Desktop.',
          guilds: [],
          selectedGuildId: null,
          channels: [],
          activeVoiceChannelId: null,
          activeVoiceChannelName: null,
          participants: [],
          selfUser: null,
        });
      } finally {
        inFlightRef.current = false;
      }
    },
    [clientId, accessToken]
  );

  const inVoiceChannel = Boolean(discord?.connected && discord?.activeVoiceChannelId);
  const effectivePollMs = inVoiceChannel
    ? 350
    : Math.min(1500, pollSeconds * 1000);

  useEffect(() => {
    let active = true;
    const initTimer = window.setTimeout(() => {
      if (active) void syncDiscord(true);
    }, isTauri ? 500 : 0);
    return () => {
      active = false;
      window.clearTimeout(initTimer);
    };
  }, [syncDiscord]);

  useEffect(() => {
    let active = true;
    const intervalId = window.setInterval(() => {
      if (active && draggingRef.current.size === 0) {
        void syncDiscord(false);
      }
    }, effectivePollMs);
    return () => {
      active = false;
      window.clearInterval(intervalId);
    };
  }, [syncDiscord, effectivePollMs]);

  const textChannels = useMemo(
    () => (discord?.channels ?? []).filter((c) => c.kind === 'text'),
    [discord?.channels]
  );

  const voiceChannels = useMemo(
    () => (discord?.channels ?? []).filter((c) => c.kind === 'voice'),
    [discord?.channels]
  );

  const channelSections = useMemo(() => {
    const all = discord?.channels ?? [];
    const hasCategories = all.some((c) => Boolean(c.categoryName));
    if (!hasCategories) {
      return null;
    }
    const groups: { key: string; name: string | null; channels: typeof all }[] = [];
    const byKey = new Map<string, { key: string; name: string | null; channels: typeof all }>();
    for (const ch of all) {
      const key = ch.parentId || '__uncategorized__';
      let group = byKey.get(key);
      if (!group) {
        group = { key, name: ch.categoryName ?? null, channels: [] };
        byKey.set(key, group);
        groups.push(group);
      }
      group.channels.push(ch);
    }
    return groups;
  }, [discord?.channels]);

  const activeTextChannelId =
    selectedTextChannelId && textChannels.some((c) => c.id === selectedTextChannelId)
      ? selectedTextChannelId
      : textChannels[0]?.id ?? null;

  const handleSelectGuild = async (guildId: string) => {
    setBusyAction(`guild-${guildId}`);
    try {
      const next = await platform.discord.selectGuild(guildId);
      setDiscord(next);
    } finally {
      setBusyAction(null);
    }
  };

  const handleSelectVoiceChannel = async (channelId: string | null) => {
    setBusyAction(channelId ? `vc-${channelId}` : 'vc-leave');
    try {
      const next = await platform.discord.selectVoiceChannel(channelId);
      setDiscord(next);
    } finally {
      setBusyAction(null);
    }
  };

  const handleToggleSelfMute = async () => {
    if (!discord?.selfUser) return;
    setBusyAction('self-mute');
    try {
      const next = await platform.discord.setMute(!discord.selfUser.muted);
      setDiscord(next);
    } finally {
      setBusyAction(null);
    }
  };

  const handleToggleSelfDeafen = async () => {
    if (!discord?.selfUser) return;
    setBusyAction('self-deaf');
    try {
      const next = await platform.discord.setDeafen(!discord.selfUser.deafened);
      setDiscord(next);
    } finally {
      setBusyAction(null);
    }
  };

  const handleCommitUserVolume = async (userId: string, volume: number) => {
    draggingRef.current.delete(userId);
    try {
      const next = await platform.discord.setUserVolume(userId, volume);
      setDiscord(next);
    } finally {
      setDraggingVolumes((prev) => {
        const copy = { ...prev };
        delete copy[userId];
        return copy;
      });
    }
  };

  const handleToggleUserMute = async (participant: DiscordVoiceParticipant) => {
    setBusyAction(`umute-${participant.userId}`);
    try {
      const next = await platform.discord.setUserMute(
        participant.userId,
        !participant.muted
      );
      setDiscord(next);
    } finally {
      setBusyAction(null);
    }
  };

  const handleAuthorize = async () => {
    if (isTauri && (!clientId || !clientSecret)) {
      setAuthFeedback({
        kind: 'error',
        text: 'Primero pega tu Client ID y Client Secret en Widget Studio → Ajustes.',
      });
      openStudio(instance.instanceId);
      return;
    }

    setBusyAction('authorize');
    setAuthFeedback({
      kind: 'info',
      text: isTauri
        ? 'Revisa Discord Desktop y haz clic en "Autorizar" en la ventana emergente...'
        : 'Simulando autorización OAuth2 en modo vista previa...',
    });

    try {
      const result = await platform.discord.authorize(
        clientId || 'mock-client-id',
        clientSecret || 'mock-client-secret',
        redirectUri
      );
      if (result.accessToken) {
        await setSecret('accessToken', result.accessToken);
      }
      setDiscord(result.state);
      setShowSetup(false);
      setAuthFeedback({
        kind: 'success',
        text: 'Autorización completada. Token guardado localmente en secrets.json.',
      });
    } catch (err) {
      setAuthFeedback({
        kind: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'No se pudo completar la autorización con Discord.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const connected = Boolean(discord?.connected);
  const needsAuthSetup = isTauri && (!connected || !accessToken);
  const showingSetupGuide = showSetup || needsAuthSetup;
  const participants = discord?.participants ?? [];
  const selfUser = discord?.selfUser ?? null;
  const selfStatusLabel = !connected
    ? 'Desconectado'
    : selfUser?.deafened
    ? 'Enmudecido'
    : selfUser?.muted
    ? 'Micro silenciado'
    : 'Activo';
  const selfStatusDot = !connected
    ? '#94A3B8'
    : selfUser?.deafened
    ? '#F43F5E'
    : selfUser?.muted
    ? '#F59E0B'
    : '#34D399';

  const showLeftColumn = showServersSidebar || showChannelsList;

  return (
    <div className="flex h-full w-full min-h-0 flex-col overflow-hidden">
      {/* 1. HEADER */}
      <div
        className={`flex shrink-0 items-center justify-between gap-2 border-b ${
          compact ? 'pb-1.5' : 'pb-2'
        }`}
        style={{ borderColor: subtleBorder }}
      >
        <div className="flex min-w-0 items-center gap-2">
          <span
            className="h-2 w-2 shrink-0 rounded-full"
            style={{ backgroundColor: accent }}
          />
          <span
            className="text-[0.82em] font-bold uppercase tracking-[0.12em]"
            style={{ color: accent }}
          >
            DISCORD
          </span>
          <DiscordBrandIcon className="h-4 w-4 shrink-0 opacity-85" />
        </div>

        <div className="halo-no-drag flex shrink-0 items-center gap-2">
          <span
            className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[0.68em] font-semibold uppercase tracking-wider"
            style={{
              borderColor: connected
                ? 'rgba(52, 211, 153, 0.35)'
                : 'rgba(148, 163, 184, 0.25)',
              backgroundColor: connected
                ? 'rgba(52, 211, 153, 0.12)'
                : 'rgba(148, 163, 184, 0.1)',
              color: connected ? '#34D399' : '#94A3B8',
            }}
          >
            <span
              className="h-1.5 w-1.5 rounded-full"
              style={{ backgroundColor: connected ? '#34D399' : '#94A3B8' }}
            />
            {connected ? 'CONECTADO' : 'DESCONECTADO'}
          </span>

          {connected && discord?.latencyMs !== null && discord?.latencyMs !== undefined ? (
            <span
              className="text-[0.74em] font-medium tabular-nums"
              style={{ color: resolvedTheme.mutedColor }}
            >
              {discord.latencyMs} ms
            </span>
          ) : (
            <button
              type="button"
              onClick={() => void syncDiscord(true)}
              className="rounded-md p-1 transition hover:bg-white/10"
              style={{ color: resolvedTheme.mutedColor }}
              title="Reintentar conexión Discord IPC"
            >
              <RefreshCw className="h-3.5 w-3.5" />
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              const nextCompact = showLeftColumn;
              updateSettings({
                showServersSidebar: !nextCompact,
                showChannelsList: !nextCompact,
              });
            }}
            className="rounded-md p-1 transition hover:bg-white/10"
            style={{
              color: !showLeftColumn ? accent : resolvedTheme.mutedColor,
              backgroundColor: !showLeftColumn ? hexToRgba(accent, 0.14) : 'transparent',
            }}
            title={
              showLeftColumn
                ? 'Modo compacto: solo controles de voz'
                : 'Mostrar servidores y canales'
            }
            aria-label="Alternar vista compacta de voz"
          >
            {showLeftColumn ? (
              <PanelLeftClose className="h-3.5 w-3.5" />
            ) : (
              <PanelLeftOpen className="h-3.5 w-3.5" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setShowSetup((prev) => !prev)}
            className="rounded-md p-1 transition hover:bg-white/10"
            style={{
              color: showingSetupGuide ? accent : resolvedTheme.mutedColor,
              backgroundColor: showingSetupGuide ? hexToRgba(accent, 0.14) : 'transparent',
            }}
            title="Guía de configuración y autorización OAuth2"
            aria-label="Configuración OAuth2 de Discord"
          >
            <KeyRound className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* 2. BODY (2 COLUMNS) */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* LEFT COLUMN: Servers Strip + Channels List */}
        {showLeftColumn ? (
          <div
            className="halo-no-drag flex min-h-0 shrink-0 border-r"
            style={{ borderColor: subtleBorder }}
          >
            {/* Vertical Server Icons Strip */}
            {showServersSidebar ? (
              <div
                className={`flex shrink-0 flex-col items-center gap-1.5 overflow-y-auto overflow-x-hidden border-r py-2 ${
                  compact ? 'w-10 px-1' : 'w-12 px-1'
                }`}
                style={{ borderColor: subtleBorder }}
              >
                <div
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/[0.06]"
                  style={{ color: resolvedTheme.textColor }}
                  title="Discord Local IPC"
                >
                  <DiscordBrandIcon className="h-4 w-4" />
                </div>

                <div className="h-px w-5 shrink-0 bg-white/10" />

                {(discord?.guilds ?? []).map((guild) => {
                  const isActive = discord?.selectedGuildId === guild.id;
                  return (
                    <button
                      key={guild.id}
                      type="button"
                      disabled={busyAction !== null}
                      onClick={() => void handleSelectGuild(guild.id)}
                      title={guild.name}
                      className="group relative flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[0.76em] font-semibold transition-all hover:brightness-110 active:scale-95"
                      style={{
                        backgroundColor: isActive
                          ? hexToRgba(accent, 0.18)
                          : 'rgba(255, 255, 255, 0.06)',
                        color: isActive ? '#ffffff' : resolvedTheme.textColor,
                        boxShadow: isActive
                          ? `0 0 0 2px ${accent}`
                          : '0 0 0 1px rgba(255,255,255,0.08)',
                      }}
                    >
                      {isActive ? (
                        <span
                          className="absolute -left-[7px] h-4 w-[3px] rounded-r-full"
                          style={{ backgroundColor: accent }}
                        />
                      ) : null}
                      {guild.iconUrl && !failedGuildIcons[guild.id] ? (
                        <img
                          src={guild.iconUrl}
                          alt={guild.name}
                          onError={() =>
                            setFailedGuildIcons((prev) => ({ ...prev, [guild.id]: true }))
                          }
                          className="h-full w-full rounded-full object-cover"
                        />
                      ) : (
                        <span>{guild.initials}</span>
                      )}
                    </button>
                  );
                })}
              </div>
            ) : null}

            {/* Compact Channels List */}
            {showChannelsList ? (
              <div
                className={`flex min-h-0 flex-col gap-1.5 overflow-y-auto overflow-x-hidden py-2 ${
                  compact ? 'w-32 px-1.5' : 'w-36 px-2'
                }`}
              >
                {channelSections ? (
                  channelSections.map((section) => {
                    const collapseKey = `${discord?.selectedGuildId ?? 'g'}:${section.key}`;
                    const hasActiveVoice = section.channels.some(
                      (c) => c.kind === 'voice' && c.id === discord?.activeVoiceChannelId
                    );
                    const isCollapsed = Boolean(collapsedCategories[collapseKey]) && !hasActiveVoice;

                    return (
                      <div key={section.key} className="space-y-1">
                        {section.name ? (
                          <button
                            type="button"
                            onClick={() =>
                              setCollapsedCategories((prev) => ({
                                ...prev,
                                [collapseKey]: !prev[collapseKey],
                              }))
                            }
                            className="flex w-full items-center gap-1 rounded px-1 py-0.5 text-left text-[0.65em] font-semibold uppercase tracking-wider transition hover:bg-white/[0.05]"
                            style={{ color: resolvedTheme.mutedColor }}
                            title={section.name}
                          >
                            {isCollapsed ? (
                              <ChevronRight className="h-3 w-3 shrink-0 opacity-75" />
                            ) : (
                              <ChevronDown className="h-3 w-3 shrink-0 opacity-75" />
                            )}
                            <span className="truncate">{section.name}</span>
                          </button>
                        ) : null}

                        {!isCollapsed ? (
                          <div className="space-y-0.5">
                            {section.channels.map((ch) => {
                              if (ch.kind === 'text') {
                                const isSelected = ch.id === activeTextChannelId;
                                return (
                                  <button
                                    key={ch.id}
                                    type="button"
                                    onClick={() => setSelectedTextChannelId(ch.id)}
                                    className="flex w-full items-center gap-1.5 rounded-lg px-2 py-1 text-left text-[0.78em] transition hover:bg-white/[0.06]"
                                    style={{
                                      backgroundColor: isSelected
                                        ? 'rgba(255, 255, 255, 0.08)'
                                        : 'transparent',
                                      color: isSelected
                                        ? resolvedTheme.textColor
                                        : resolvedTheme.mutedColor,
                                      fontWeight: isSelected ? 600 : 400,
                                    }}
                                    title={`#${ch.name}`}
                                  >
                                    <Hash className="h-3.5 w-3.5 shrink-0 opacity-70" />
                                    <span className="truncate">{ch.name}</span>
                                  </button>
                                );
                              }

                              const isActiveVc = discord?.activeVoiceChannelId === ch.id;
                              const count = isActiveVc
                                ? participants.length
                                : ch.userCount ?? 0;
                              return (
                                <button
                                  key={ch.id}
                                  type="button"
                                  disabled={busyAction !== null}
                                  onClick={() =>
                                    void handleSelectVoiceChannel(isActiveVc ? null : ch.id)
                                  }
                                  className="flex w-full flex-col rounded-xl border px-2 py-1.5 text-left transition hover:bg-white/[0.08]"
                                  style={{
                                    backgroundColor: isActiveVc
                                      ? hexToRgba(accent, 0.14)
                                      : 'rgba(255, 255, 255, 0.025)',
                                    borderColor: isActiveVc
                                      ? hexToRgba(accent, 0.35)
                                      : 'transparent',
                                  }}
                                  title={
                                    isActiveVc
                                      ? 'Clic para desconectar del canal'
                                      : `Conectar a ${ch.name}`
                                  }
                                >
                                  <div className="flex items-center gap-1.5">
                                    <Volume2
                                      className="h-3.5 w-3.5 shrink-0"
                                      style={{
                                        color: isActiveVc ? accent : resolvedTheme.mutedColor,
                                      }}
                                    />
                                    <span
                                      className="truncate text-[0.78em] font-semibold"
                                      style={{
                                        color: isActiveVc ? accent : resolvedTheme.textColor,
                                      }}
                                    >
                                      {ch.name}
                                    </span>
                                  </div>
                                  <span
                                    className="mt-0.5 pl-5 text-[0.66em] tabular-nums"
                                    style={{ color: resolvedTheme.mutedColor }}
                                  >
                                    {isActiveVc
                                      ? `En llamada · ${count} ${count === 1 ? 'persona' : 'personas'}`
                                      : count > 0
                                      ? `${count} ${count === 1 ? 'conectado' : 'conectados'}`
                                      : 'Disponible'}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        ) : null}
                      </div>
                    );
                  })
                ) : (
                  <>
                    {/* Text channels */}
                    <div className="space-y-0.5">
                      {textChannels.map((ch) => {
                        const isSelected = ch.id === activeTextChannelId;
                        return (
                          <button
                            key={ch.id}
                            type="button"
                            onClick={() => setSelectedTextChannelId(ch.id)}
                            className="flex w-full items-center gap-1.5 rounded-lg px-2 py-1 text-left text-[0.8em] transition hover:bg-white/[0.06]"
                            style={{
                              backgroundColor: isSelected
                                ? 'rgba(255, 255, 255, 0.08)'
                                : 'transparent',
                              color: isSelected
                                ? resolvedTheme.textColor
                                : resolvedTheme.mutedColor,
                              fontWeight: isSelected ? 600 : 400,
                            }}
                          >
                            <Hash className="h-3.5 w-3.5 shrink-0 opacity-70" />
                            <span className="truncate">{ch.name}</span>
                          </button>
                        );
                      })}
                    </div>

                    {/* Voice channels */}
                    <div className="space-y-1 pt-1">
                      <div
                        className="px-1 text-[0.64em] font-semibold uppercase tracking-wider"
                        style={{ color: resolvedTheme.mutedColor }}
                      >
                        CANALES DE VOZ
                      </div>
                      {voiceChannels.length === 0 ? (
                        <div
                          className="px-1 text-[0.72em] opacity-60"
                          style={{ color: resolvedTheme.mutedColor }}
                        >
                          Sin canales de voz
                        </div>
                      ) : (
                        voiceChannels.map((vc) => {
                          const isActiveVc = discord?.activeVoiceChannelId === vc.id;
                          const count = isActiveVc
                            ? participants.length
                            : vc.userCount ?? 0;
                          return (
                            <button
                              key={vc.id}
                              type="button"
                              disabled={busyAction !== null}
                              onClick={() =>
                                void handleSelectVoiceChannel(isActiveVc ? null : vc.id)
                              }
                              className="flex w-full flex-col rounded-xl border px-2 py-1.5 text-left transition hover:bg-white/[0.08]"
                              style={{
                                backgroundColor: isActiveVc
                                  ? hexToRgba(accent, 0.14)
                                  : 'rgba(255, 255, 255, 0.025)',
                                borderColor: isActiveVc
                                  ? hexToRgba(accent, 0.35)
                                  : 'transparent',
                              }}
                              title={
                                isActiveVc
                                  ? 'Clic para desconectar del canal'
                                  : `Conectar a ${vc.name}`
                              }
                            >
                              <div className="flex items-center gap-1.5">
                                <Volume2
                                  className="h-3.5 w-3.5 shrink-0"
                                  style={{
                                    color: isActiveVc ? accent : resolvedTheme.mutedColor,
                                  }}
                                />
                                <span
                                  className="truncate text-[0.8em] font-semibold"
                                  style={{
                                    color: isActiveVc ? accent : resolvedTheme.textColor,
                                  }}
                                >
                                  {vc.name}
                                </span>
                              </div>
                              <span
                                className="mt-0.5 pl-5 text-[0.68em] tabular-nums"
                                style={{ color: resolvedTheme.mutedColor }}
                              >
                                {isActiveVc
                                  ? `En llamada · ${count} ${count === 1 ? 'persona' : 'personas'}`
                                  : count > 0
                                  ? `${count} ${count === 1 ? 'conectado' : 'conectados'}`
                                  : 'Disponible'}
                              </span>
                            </button>
                          );
                        })
                      )}
                    </div>
                  </>
                )}
              </div>
            ) : null}
          </div>
        ) : null}

        {/* RIGHT COLUMN: Voice Channel Participants */}
        <div className="halo-no-drag flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden px-2.5 py-2">
          <div
            className="mb-2 flex shrink-0 items-center justify-between gap-2 text-[0.7em] font-semibold uppercase tracking-wider"
            style={{ color: resolvedTheme.mutedColor }}
          >
            <span className="truncate">
              {discord?.activeVoiceChannelName
                ? `${discord.activeVoiceChannelName} (${participants.length} ${
                    participants.length === 1 ? 'CONECTADO' : 'CONECTADOS'
                  })`
                : 'CANAL DE VOZ'}
            </span>
          </div>

          {showingSetupGuide ? (
            <div
              className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto rounded-xl border p-2.5 text-left"
              style={{
                borderColor: subtleBorder,
                backgroundColor: 'rgba(255, 255, 255, 0.025)',
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <ShieldCheck className="h-4 w-4 shrink-0" style={{ color: accent }} />
                  <span
                    className="text-[0.78em] font-semibold"
                    style={{ color: resolvedTheme.textColor }}
                  >
                    Configuración rápida (Discord IPC)
                  </span>
                </div>
                {!needsAuthSetup ? (
                  <button
                    type="button"
                    onClick={() => setShowSetup(false)}
                    className="rounded-md px-1.5 py-0.5 text-[0.68em] transition hover:bg-white/10"
                    style={{ color: resolvedTheme.mutedColor }}
                  >
                    Volver a voz
                  </button>
                ) : null}
              </div>

              <div className="space-y-1.5 text-[0.72em] leading-snug">
                <div className="flex items-start justify-between gap-2 rounded-lg border border-white/10 bg-white/[0.02] px-2 py-1.5">
                  <div className="min-w-0">
                    <div className="font-semibold" style={{ color: resolvedTheme.textColor }}>
                      1. Crea una app en Discord Developer Portal
                    </div>
                    <div style={{ color: resolvedTheme.mutedColor }}>
                      En <strong>OAuth2 → Redirects</strong>, añade{' '}
                      <code className="rounded bg-white/10 px-1 py-0.5 text-[0.92em]">
                        {redirectUri}
                      </code>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      void platform.launchTarget(
                        'https://discord.com/developers/applications'
                      )
                    }
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-white/10 bg-white/[0.05] px-2 py-1 text-[0.92em] font-medium transition hover:bg-white/10"
                    style={{ color: accent }}
                    title="Abrir Discord Developer Portal"
                  >
                    <span>Portal</span>
                    <ExternalLink className="h-3 w-3" />
                  </button>
                </div>

                <div className="flex items-start justify-between gap-2 rounded-lg border border-white/10 bg-white/[0.02] px-2 py-1.5">
                  <div className="min-w-0">
                    <div className="font-semibold" style={{ color: resolvedTheme.textColor }}>
                      2. Pega Client ID y Client Secret en Ajustes
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[0.92em]">
                      <span
                        className="inline-flex items-center gap-1"
                        style={{ color: clientId ? '#34D399' : '#F59E0B' }}
                      >
                        <CheckCircle2 className="h-3 w-3" />
                        Client ID {clientId ? 'listo' : 'pendiente'}
                      </span>
                      <span
                        className="inline-flex items-center gap-1"
                        style={{ color: clientSecret ? '#34D399' : '#F59E0B' }}
                      >
                        <CheckCircle2 className="h-3 w-3" />
                        Client Secret {clientSecret ? 'listo' : 'pendiente'}
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => openStudio(instance.instanceId)}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-white/10 bg-white/[0.05] px-2 py-1 text-[0.92em] font-medium transition hover:bg-white/10"
                    style={{ color: resolvedTheme.textColor }}
                  >
                    <Settings className="h-3 w-3" />
                    <span>Ajustes</span>
                  </button>
                </div>

                <div className="flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-white/[0.02] px-2 py-1.5">
                  <div className="min-w-0">
                    <div className="font-semibold" style={{ color: resolvedTheme.textColor }}>
                      3. Autoriza con Discord Desktop abierto
                    </div>
                    <div style={{ color: resolvedTheme.mutedColor }}>
                      Obtén el token automáticamente en 1 clic (guardado solo en{' '}
                      <code>secrets.json</code>).
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() => void handleAuthorize()}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[0.94em] font-semibold text-slate-950 transition hover:brightness-110 active:scale-95 disabled:opacity-50"
                    style={{ backgroundColor: accent }}
                  >
                    <KeyRound className="h-3.5 w-3.5" />
                    <span>
                      {busyAction === 'authorize'
                        ? 'Esperando...'
                        : 'Autorizar con Discord'}
                    </span>
                  </button>
                </div>
              </div>

              {authFeedback ? (
                <div
                  className="rounded-lg border px-2 py-1.5 text-[0.72em] leading-snug"
                  style={{
                    borderColor:
                      authFeedback.kind === 'error'
                        ? 'rgba(244, 63, 94, 0.4)'
                        : authFeedback.kind === 'success'
                        ? 'rgba(52, 211, 153, 0.4)'
                        : hexToRgba(accent, 0.35),
                    backgroundColor:
                      authFeedback.kind === 'error'
                        ? 'rgba(244, 63, 94, 0.12)'
                        : authFeedback.kind === 'success'
                        ? 'rgba(52, 211, 153, 0.12)'
                        : hexToRgba(accent, 0.12),
                    color:
                      authFeedback.kind === 'error'
                        ? '#FDA4AF'
                        : authFeedback.kind === 'success'
                        ? '#6EE7B7'
                        : resolvedTheme.textColor,
                  }}
                >
                  {authFeedback.text}
                </div>
              ) : discord?.error ? (
                <div
                  className="rounded-lg border border-amber-400/30 bg-amber-500/10 px-2 py-1.5 text-[0.7em] leading-snug text-amber-200"
                >
                  {discord.error}
                </div>
              ) : null}
            </div>
          ) : participants.length === 0 ? (
            <div
              className="flex min-h-0 flex-1 flex-col items-center justify-center gap-2 rounded-xl border border-dashed p-3 text-center"
              style={{ borderColor: subtleBorder }}
            >
              <Volume2
                className="h-5 w-5 opacity-50"
                style={{ color: resolvedTheme.mutedColor }}
              />
              <span
                className="text-[0.78em]"
                style={{ color: resolvedTheme.mutedColor }}
              >
                {discord?.error
                  ? discord.error
                  : 'No estás en un canal de voz. Selecciona uno en la izquierda para unirte.'}
              </span>
            </div>
          ) : (
            <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto pr-1">
              {participants.map((p) => {
                const effectiveVol =
                  draggingVolumes[p.userId] !== undefined
                    ? draggingVolumes[p.userId]
                    : p.volume;
                const pctRatio = Math.max(0, Math.min(100, (effectiveVol / 200) * 100));
                const sliderBg = `linear-gradient(to right, ${accent} 0%, ${accent} ${pctRatio}%, rgba(255,255,255,0.12) ${pctRatio}%, rgba(255,255,255,0.12) 100%)`;

                return (
                  <div
                    key={p.userId}
                    className={`flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5 rounded-xl border transition ${
                      compact ? 'px-2 py-1.5' : 'px-2.5 py-2'
                    }`}
                    style={{
                      backgroundColor: 'rgba(255, 255, 255, 0.03)',
                      borderColor: p.speaking
                        ? 'rgba(52, 211, 153, 0.28)'
                        : subtleBorder,
                    }}
                  >
                    <div className="flex min-w-[110px] flex-1 items-center gap-2">
                      <UserAvatar
                        name={p.displayName}
                        avatarUrl={p.avatarUrl}
                        speaking={p.speaking && !p.muted}
                        sizeClass={compact ? 'h-7 w-7' : 'h-8 w-8'}
                      />
                      <div className="min-w-0">
                        <div
                          className="truncate text-[0.82em] font-semibold leading-tight"
                          style={{ color: resolvedTheme.textColor }}
                        >
                          {p.displayName}
                        </div>
                        <div
                          className="truncate text-[0.68em] leading-tight"
                          style={{
                            color: p.speaking && !p.muted
                              ? '#34D399'
                              : resolvedTheme.mutedColor,
                          }}
                        >
                          {p.deafened
                            ? 'Enmudecido'
                            : p.muted
                            ? 'Silenciado'
                            : p.speaking
                            ? 'Hablando'
                            : 'En voz'}
                        </div>
                      </div>
                    </div>

                    {/* Volume Slider (0% - 200%) + Numeric % + Mute Button */}
                    <div className="flex shrink-0 items-center gap-1.5">
                      {showVolumeSliders ? (
                        <>
                          <input
                            type="range"
                            min={0}
                            max={200}
                            step={5}
                            value={effectiveVol}
                            aria-label={`Volumen de ${p.displayName}`}
                            onPointerDown={() => {
                              draggingRef.current.add(p.userId);
                            }}
                            onTouchStart={() => {
                              draggingRef.current.add(p.userId);
                            }}
                            onChange={(e) => {
                              const nextVal = Number(e.target.value);
                              draggingRef.current.add(p.userId);
                              setDraggingVolumes((prev) => ({
                                ...prev,
                                [p.userId]: nextVal,
                              }));
                            }}
                            onPointerUp={(e) =>
                              void handleCommitUserVolume(
                                p.userId,
                                Number((e.target as HTMLInputElement).value)
                              )
                            }
                            onTouchEnd={(e) =>
                              void handleCommitUserVolume(
                                p.userId,
                                Number((e.target as HTMLInputElement).value)
                              )
                            }
                            onKeyUp={(e) =>
                              void handleCommitUserVolume(
                                p.userId,
                                Number((e.target as HTMLInputElement).value)
                              )
                            }
                            style={{
                              background: sliderBg,
                              accentColor: accent,
                            }}
                            className="halo-no-drag h-1.5 w-16 cursor-pointer appearance-none rounded-full outline-none lg:w-20"
                          />
                          <span
                            className="w-8 text-right text-[0.7em] font-medium tabular-nums"
                            style={{ color: resolvedTheme.mutedColor }}
                          >
                            {effectiveVol}%
                          </span>
                        </>
                      ) : null}

                      <button
                        type="button"
                        disabled={busyAction !== null}
                        onClick={() => void handleToggleUserMute(p)}
                        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border transition hover:bg-white/10 active:scale-95 disabled:opacity-50"
                        style={{
                          borderColor: p.muted
                            ? 'rgba(244, 63, 94, 0.35)'
                            : subtleBorder,
                          backgroundColor: p.muted
                            ? 'rgba(244, 63, 94, 0.14)'
                            : 'rgba(255, 255, 255, 0.04)',
                          color: p.muted ? '#F43F5E' : resolvedTheme.textColor,
                        }}
                        title={
                          p.muted
                            ? `Activar audio de ${p.displayName}`
                            : `Silenciar a ${p.displayName}`
                        }
                      >
                        {p.muted ? (
                          <VolumeX className="h-3.5 w-3.5" />
                        ) : (
                          <Volume2 className="h-3.5 w-3.5" />
                        )}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* 3. FOOTER (SELF CONTROLS) */}
      <div
        className={`halo-no-drag flex shrink-0 items-center justify-between gap-2 border-t ${
          compact ? 'pt-1.5' : 'pt-2'
        }`}
        style={{ borderColor: subtleBorder }}
      >
        {/* Self User Info */}
        <div className="flex min-w-0 items-center gap-2">
          <div className="relative shrink-0">
            <UserAvatar
              name={selfUser?.displayName || 'Discord'}
              avatarUrl={selfUser?.avatarUrl}
              sizeClass={compact ? 'h-7 w-7' : 'h-8 w-8'}
            />
            <span
              className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-slate-950"
              style={{ backgroundColor: selfStatusDot }}
            />
          </div>
          <div className="min-w-0">
            <div
              className="truncate text-[0.8em] font-semibold leading-tight"
              style={{ color: resolvedTheme.textColor }}
            >
              {selfUser?.displayName || 'Sin sesión'}
            </div>
            <div
              className="truncate text-[0.68em] leading-tight"
              style={{ color: resolvedTheme.mutedColor }}
            >
              {selfStatusLabel}
            </div>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            disabled={!connected || busyAction !== null}
            onClick={() => void handleToggleSelfMute()}
            className="inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-[0.74em] font-medium transition hover:bg-white/10 active:scale-95 disabled:opacity-40"
            style={{
              borderColor: selfUser?.muted
                ? 'rgba(244, 63, 94, 0.4)'
                : subtleBorder,
              backgroundColor: selfUser?.muted
                ? 'rgba(244, 63, 94, 0.16)'
                : 'rgba(255, 255, 255, 0.05)',
              color: selfUser?.muted ? '#FDA4AF' : resolvedTheme.textColor,
            }}
            title={selfUser?.muted ? 'Activar micrófono' : 'Silenciar micrófono'}
          >
            {selfUser?.muted ? (
              <MicOff className="h-3.5 w-3.5 text-rose-400" />
            ) : (
              <Mic className="h-3.5 w-3.5" />
            )}
            <span className="hidden sm:inline">Silenciar micro</span>
          </button>

          <button
            type="button"
            disabled={!connected || busyAction !== null}
            onClick={() => void handleToggleSelfDeafen()}
            className="inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-[0.74em] font-medium transition hover:bg-white/10 active:scale-95 disabled:opacity-40"
            style={{
              borderColor: selfUser?.deafened
                ? 'rgba(244, 63, 94, 0.4)'
                : subtleBorder,
              backgroundColor: selfUser?.deafened
                ? 'rgba(244, 63, 94, 0.16)'
                : 'rgba(255, 255, 255, 0.05)',
              color: selfUser?.deafened ? '#FDA4AF' : resolvedTheme.textColor,
            }}
            title={selfUser?.deafened ? 'Activar audio' : 'Enmudecer audio'}
          >
            {selfUser?.deafened ? (
              <HeadphoneOff className="h-3.5 w-3.5 text-rose-400" />
            ) : (
              <Headphones className="h-3.5 w-3.5" />
            )}
            <span className="hidden sm:inline">Enmudecer</span>
          </button>

          {discord?.activeVoiceChannelId ? (
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => void handleSelectVoiceChannel(null)}
              className="inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-[0.74em] font-semibold text-white shadow-sm transition hover:brightness-110 active:scale-95 disabled:opacity-40"
              style={{ backgroundColor: '#F43F5E' }}
              title="Desconectar del canal de voz"
            >
              <PhoneOff className="h-3.5 w-3.5" />
              <span>Desconectar</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => {
                const firstVoice = voiceChannels[0];
                if (connected && firstVoice) {
                  void handleSelectVoiceChannel(firstVoice.id);
                } else {
                  void syncDiscord(true);
                }
              }}
              className="inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-[0.74em] font-semibold text-slate-950 transition hover:brightness-110 active:scale-95 disabled:opacity-40"
              style={{ backgroundColor: accent }}
              title={
                connected && voiceChannels[0]
                  ? `Conectar a ${voiceChannels[0].name}`
                  : 'Conectar a Discord'
              }
            >
              <Volume2 className="h-3.5 w-3.5" />
              <span>Conectar</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => openStudio(instance.instanceId)}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] transition hover:bg-white/10"
            style={{ color: resolvedTheme.mutedColor }}
            title="Configurar Discord en Widget Studio"
            aria-label="Ajustes de Discord"
          >
            <Settings className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}

const discordDefinition: WidgetDefinition = {
  id: 'discord',
  name: 'Discord',
  description:
    'Control de voz local (IPC/RPC): servidores, canales, volumen individual por usuario, mute y deafen',
  icon: 'Headphones',
  category: 'multimedia',
  defaultSize: { w: 12, h: 5 },
  minSize: { w: 6, h: 4 },
  maxSize: { w: 24, h: 12 },
  settingsSchema: [
    {
      key: 'clientId',
      label: 'Discord Client ID (Application ID)',
      type: 'text',
      defaultValue: '',
      secret: true,
      placeholder: 'Ej. 1234567890123456789',
      description:
        'ID de tu aplicación en Discord Developer Portal (OAuth2 → Client Information). Guardado solo en secrets.json.',
    },
    {
      key: 'clientSecret',
      label: 'Discord Client Secret (OAuth2)',
      type: 'text',
      defaultValue: '',
      secret: true,
      placeholder: 'Reset Secret en Discord Developer Portal → OAuth2',
      description:
        'Necesario para el botón "Autorizar con Discord" (1 clic). Se guarda cifrado/aislado solo en secrets.json.',
    },
    {
      key: 'redirectUri',
      label: 'Redirect URI OAuth2',
      type: 'url',
      defaultValue: 'http://127.0.0.1',
      placeholder: 'http://127.0.0.1',
      description:
        'Debe coincidir exactamente con la URL añadida en Discord Developer Portal → OAuth2 → Redirects.',
    },
    {
      key: 'accessToken',
      label: 'OAuth2 Access Token (auto-generado)',
      type: 'text',
      defaultValue: '',
      secret: true,
      placeholder: 'Se completa automáticamente al pulsar "Autorizar con Discord"',
      description:
        'Token local con scopes rpc, rpc.voice.read y rpc.voice.write. Nunca se exporta en layouts.',
    },
    {
      key: 'showServersSidebar',
      label: 'Mostrar barra de servidores',
      type: 'boolean',
      defaultValue: true,
      description: 'Desactívalo para obtener una vista más compacta.',
    },
    {
      key: 'showChannelsList',
      label: 'Mostrar lista de canales',
      type: 'boolean',
      defaultValue: true,
      description: 'Oculta los canales para enfocarte solo en los participantes de voz.',
    },
    {
      key: 'showVolumeSliders',
      label: 'Mostrar sliders de volumen individual',
      type: 'boolean',
      defaultValue: true,
      description: 'Muestra los controles deslizantes 0%–200% por participante.',
    },
    {
      key: 'pollSeconds',
      label: 'Intervalo de sincronización (segundos)',
      type: 'number',
      defaultValue: 3,
      min: 1,
      max: 30,
      step: 1,
    },
  ],
  component: DiscordWidget,
};

export default discordDefinition;
