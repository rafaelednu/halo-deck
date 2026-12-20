import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Disc3,
  Headphones,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { platform } from '../../core/platform.ts';
import type {
  AudioState,
  MediaSession,
  WidgetComponentProps,
  WidgetDefinition,
} from '../../core/types.ts';

const EQUALIZER_BARS = [
  { delay: '0ms', duration: '680ms', minH: 25, maxH: 92 },
  { delay: '140ms', duration: '540ms', minH: 35, maxH: 100 },
  { delay: '70ms', duration: '760ms', minH: 20, maxH: 82 },
  { delay: '210ms', duration: '610ms', minH: 30, maxH: 95 },
];

const GUID_LIKE_RE =
  /^[{(]?[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}[})]?$/i;

function isOpaqueAppId(value: string): boolean {
  if (GUID_LIKE_RE.test(value)) return true;
  // Filter long raw hashes / internal identifiers without spaces
  if (value.length >= 24 && !/\s/.test(value) && /^[0-9a-f_{}-]+$/i.test(value)) {
    return true;
  }
  return false;
}

function formatAppName(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed || isOpaqueAppId(trimmed)) return '';

  const lowerFull = trimmed.toLowerCase();
  if (lowerFull.includes('spotify')) return 'Spotify';
  if (lowerFull.includes('tidal')) return 'TIDAL';
  if (lowerFull.includes('applemusic') || lowerFull.includes('itunes')) return 'Apple Music';
  if (lowerFull.includes('youtube music')) return 'YT Music';
  if (lowerFull.includes('youtube')) return 'YouTube';
  if (lowerFull.includes('microsoft edge') || lowerFull.includes('msedge')) return 'Edge';
  if (lowerFull.includes('google chrome')) return 'Chrome';
  if (lowerFull.includes('brave')) return 'Brave';
  if (lowerFull.includes('firefox')) return 'Firefox';
  if (lowerFull.includes('opera')) return 'Opera';
  if (lowerFull.includes('vivaldi')) return 'Vivaldi';
  if (lowerFull.includes('vlc')) return 'VLC';

  let candidate = trimmed;
  // Extract executable/app segment if Windows returned a path (e.g. `{GUID}\...\msedge.exe`)
  if (candidate.includes('\\') || candidate.includes('/')) {
    candidate = candidate.split(/[\\/]/).filter(Boolean).pop() || '';
  }
  if (candidate.includes('!')) {
    candidate = candidate.split('!').pop() || candidate;
  }
  candidate = candidate.replace(/\.exe$/i, '').trim();

  if (!candidate || isOpaqueAppId(candidate)) return '';

  // If it's a readable display name with spaces (resolved by Windows Shell), keep it clean
  if (/\s/.test(candidate)) {
    return candidate;
  }

  if (candidate.includes('.')) {
    candidate = candidate.split('.').pop() || candidate;
  }

  if (!candidate || isOpaqueAppId(candidate)) return '';

  const map: Record<string, string> = {
    spotify: 'Spotify',
    msedge: 'Edge',
    edge: 'Edge',
    chrome: 'Chrome',
    firefox: 'Firefox',
    brave: 'Brave',
    opera: 'Opera',
    vivaldi: 'Vivaldi',
    vlc: 'VLC',
    foobar2000: 'foobar2000',
    musicbee: 'MusicBee',
  };
  const key = candidate.toLowerCase();
  return map[key] ?? candidate.charAt(0).toUpperCase() + candidate.slice(1);
}

function MediaWidget({ instance, resolvedTheme }: WidgetComponentProps) {
  const showAudioDevices = instance.settings.showAudioDevices !== false;
  const showVolumeControls = instance.settings.showVolumeControls !== false;
  const rawPollMs = Number(instance.settings.pollMs);
  const pollMs = Number.isFinite(rawPollMs)
    ? Math.max(500, Math.min(30000, rawPollMs))
    : 1500;

  const [media, setMedia] = useState<MediaSession | null>(null);
  const [audio, setAudio] = useState<AudioState | null>(null);
  const [optimisticVolPercent, setOptimisticVolPercent] = useState<number | null>(null);
  const [pendingAction, setPendingAction] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [boxSize, setBoxSize] = useState({ width: 0, height: 0 });

  const containerRef = useRef<HTMLDivElement>(null);
  const isDraggingRef = useRef(false);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      setBoxSize({ width: rect.width, height: rect.height });
    };
    update();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const refreshState = useCallback(async () => {
    try {
      const [nextMedia, nextAudio] = await Promise.all([
        platform.mediaSession(),
        platform.audio.getState(),
      ]);
      setMedia(nextMedia);
      if (!isDraggingRef.current) {
        setAudio(nextAudio);
      }
      setErrorMsg(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error al consultar audio');
    }
  }, []);

  useEffect(() => {
    let active = true;
    const poll = async () => {
      try {
        const [nextMedia, nextAudio] = await Promise.all([
          platform.mediaSession(),
          platform.audio.getState(),
        ]);
        if (!active) return;
        setMedia(nextMedia);
        if (!isDraggingRef.current) {
          setAudio(nextAudio);
        }
        setErrorMsg(null);
      } catch (err) {
        if (!active) return;
        setErrorMsg(err instanceof Error ? err.message : 'Error al consultar audio');
      }
    };

    void poll();
    const id = window.setInterval(() => {
      void poll();
    }, pollMs);
    return () => {
      active = false;
      window.clearInterval(id);
    };
  }, [pollMs]);

  const handleMediaControl = async (action: 'previous' | 'play_pause' | 'next') => {
    setPendingAction(true);
    try {
      await platform.mediaControl(action);
      if (action === 'play_pause' && media) {
        setMedia({ ...media, isPlaying: !media.isPlaying });
      }
      await refreshState();
      window.setTimeout(() => {
        void refreshState();
      }, 260);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error en control multimedia');
    } finally {
      setPendingAction(false);
    }
  };

  const handleToggleMute = async () => {
    try {
      const next = await platform.audio.toggleMute();
      setAudio(next);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo silenciar');
    }
  };

  const handleStepVolume = async (deltaScalar: number) => {
    try {
      const next = await platform.audio.stepVolume(deltaScalar);
      setAudio(next);
      setOptimisticVolPercent(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo ajustar el volumen');
    }
  };

  const commitSliderVolume = async (percent: number) => {
    const clamped = Math.max(0, Math.min(100, percent));
    try {
      const next = await platform.audio.setVolume(clamped / 100);
      setAudio(next);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo establecer el volumen');
    } finally {
      isDraggingRef.current = false;
      setOptimisticVolPercent(null);
    }
  };

  const handleDeviceChange = async (deviceId: string) => {
    if (!deviceId) return;
    try {
      const next = await platform.audio.setDefaultDevice(deviceId);
      setAudio(next);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo cambiar la salida');
    }
  };

  const compact = resolvedTheme.visibility.compactMode;
  const isPlaying = Boolean(media?.hasSession && media?.isPlaying);
  const friendlyApp = media?.appName ? formatAppName(media.appName) : '';
  const hasThumbnail = Boolean(media?.hasSession && media?.thumbnail);
  const artSizePx = compact ? 44 : boxSize.height >= 250 ? 78 : boxSize.height >= 200 ? 64 : 52;
  const currentVolPercent =
    optimisticVolPercent !== null
      ? optimisticVolPercent
      : Math.round((audio?.volume ?? 0) * 100);
  const isMuted = Boolean(audio?.muted);

  const sliderBackground = useMemo(() => {
    const pct = Math.max(0, Math.min(100, currentVolPercent));
    return `linear-gradient(to right, ${resolvedTheme.accentColor} 0%, ${resolvedTheme.accentColor} ${pct}%, rgba(255,255,255,0.12) ${pct}%, rgba(255,255,255,0.12) 100%)`;
  }, [currentVolPercent, resolvedTheme.accentColor]);

  return (
    <div ref={containerRef} className="flex h-full w-full min-h-0 flex-col gap-2 overflow-hidden">
      <style>{`
        @keyframes haloEqPulse {
          0%, 100% { transform: scaleY(0.28); }
          50% { transform: scaleY(1); }
        }
      `}</style>

      {/* Now Playing + Transport */}
      <div
        className={`relative flex min-h-0 flex-1 items-center justify-between gap-3 overflow-hidden rounded-xl border border-white/10 bg-white/[0.03] ${
          compact ? 'px-2.5 py-2' : 'px-3.5 py-2.5'
        }`}
      >
        {hasThumbnail && media?.thumbnail ? (
          <>
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 scale-125 bg-cover bg-center opacity-25 blur-2xl"
              style={{ backgroundImage: `url(${media.thumbnail})` }}
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-gradient-to-r from-slate-950/60 via-slate-950/45 to-slate-950/70"
            />
          </>
        ) : null}

        <div className="relative z-10 flex min-w-0 flex-1 items-center gap-3">
          {/* Album Art / Equalizer Box */}
          <div
            className="relative flex shrink-0 items-end justify-center gap-[3px] overflow-hidden rounded-xl border border-white/15 bg-black/35 shadow-lg"
            style={{
              width: `${artSizePx}px`,
              height: `${artSizePx}px`,
              padding: hasThumbnail ? 0 : compact ? '6px' : '9px',
            }}
            aria-hidden="true"
          >
            {hasThumbnail && media?.thumbnail ? (
              <>
                <img
                  src={media.thumbnail}
                  alt={media.title || 'Carátula'}
                  className="h-full w-full object-cover"
                />
                {isPlaying ? (
                  <div className="absolute bottom-1 right-1 flex items-end gap-[2px] rounded-md bg-black/65 px-1 py-0.5 backdrop-blur-sm">
                    {EQUALIZER_BARS.slice(0, 3).map((bar, idx) => (
                      <span
                        key={idx}
                        className="h-2.5 w-[2px] origin-bottom rounded-full"
                        style={{
                          backgroundColor: resolvedTheme.accentColor,
                          animation: `haloEqPulse ${bar.duration} ease-in-out ${bar.delay} infinite`,
                        }}
                      />
                    ))}
                  </div>
                ) : null}
              </>
            ) : media?.hasSession ? (
              EQUALIZER_BARS.map((bar, idx) => (
                <span
                  key={idx}
                  className="w-[3px] origin-bottom rounded-full transition-transform duration-300"
                  style={{
                    height: isPlaying ? `${bar.maxH}%` : `${bar.minH}%`,
                    backgroundColor: resolvedTheme.accentColor,
                    opacity: isPlaying ? 0.95 : 0.4,
                    animation: isPlaying
                      ? `haloEqPulse ${bar.duration} ease-in-out ${bar.delay} infinite`
                      : 'none',
                  }}
                />
              ))
            ) : (
              <Disc3
                className="h-5 w-5 self-center opacity-50"
                style={{ color: resolvedTheme.mutedColor }}
              />
            )}
          </div>

          {/* Track Metadata */}
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <span
                className="truncate font-semibold leading-tight"
                style={{
                  color: resolvedTheme.textColor,
                  fontSize: boxSize.height >= 240 ? '1.06em' : '0.95em',
                }}
                title={media?.hasSession ? media.title : 'Sin reproducción activa'}
              >
                {media?.hasSession && media.title
                  ? media.title
                  : 'Sin reproducción activa'}
              </span>
              {media?.hasSession && friendlyApp ? (
                <span
                  className="max-w-[96px] shrink-0 truncate rounded-full border border-white/10 bg-white/[0.08] px-2 py-0.5 text-[0.65em] font-semibold tracking-wide"
                  style={{ color: resolvedTheme.accentColor }}
                  title={friendlyApp}
                >
                  {friendlyApp}
                </span>
              ) : null}
            </div>

            <div
              className="mt-1 truncate text-[0.78em]"
              style={{ color: resolvedTheme.mutedColor }}
            >
              {media?.hasSession
                ? [media.artist, !compact ? media.album : ''].filter(Boolean).join(' · ') ||
                  'Multimedia de Windows'
                : 'Reproduce música o vídeo en el equipo'}
            </div>
          </div>
        </div>

        {/* Transport Controls */}
        <div className="halo-no-drag relative z-10 flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            disabled={pendingAction}
            onClick={() => void handleMediaControl('previous')}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-white/[0.06] transition hover:bg-white/15 active:scale-95 disabled:opacity-50"
            style={{ color: resolvedTheme.textColor }}
            title="Anterior"
            aria-label="Pista anterior"
          >
            <SkipBack className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={pendingAction}
            onClick={() => void handleMediaControl('play_pause')}
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/15 shadow-md transition hover:brightness-110 active:scale-95 disabled:opacity-50"
            style={{
              backgroundColor: resolvedTheme.accentColor,
              color: '#09111a',
            }}
            title={isPlaying ? 'Pausar' : 'Reproducir'}
            aria-label={isPlaying ? 'Pausar' : 'Reproducir'}
          >
            {isPlaying ? (
              <Pause className="h-4 w-4 fill-current" />
            ) : (
              <Play className="h-4 w-4 translate-x-[1px] fill-current" />
            )}
          </button>
          <button
            type="button"
            disabled={pendingAction}
            onClick={() => void handleMediaControl('next')}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-white/[0.06] transition hover:bg-white/15 active:scale-95 disabled:opacity-50"
            style={{ color: resolvedTheme.textColor }}
            title="Siguiente"
            aria-label="Siguiente pista"
          >
            <SkipForward className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Volume & Output Device Section */}
      {(showVolumeControls || showAudioDevices) && (
        <div
          className={`flex shrink-0 flex-col gap-2 rounded-xl border border-white/10 bg-white/[0.025] ${
            compact ? 'px-2.5 py-2' : 'px-3 py-2.5'
          }`}
        >
          {showVolumeControls ? (
            <div className="halo-no-drag flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => void handleToggleMute()}
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/[0.05] transition hover:bg-white/10 active:scale-95"
                style={{
                  color:
                    isMuted || currentVolPercent === 0
                      ? '#f87171'
                      : resolvedTheme.accentColor,
                }}
                title={isMuted ? 'Activar sonido' : 'Silenciar'}
                aria-label={isMuted ? 'Activar sonido' : 'Silenciar'}
              >
                {isMuted || currentVolPercent === 0 ? (
                  <VolumeX className="h-3.5 w-3.5" />
                ) : (
                  <Volume2 className="h-3.5 w-3.5" />
                )}
              </button>

              <button
                type="button"
                onClick={() => void handleStepVolume(-0.1)}
                className="shrink-0 rounded-lg border border-white/10 bg-white/[0.04] px-1.5 py-1 text-[0.7em] font-semibold tabular-nums transition hover:bg-white/10 active:scale-95"
                style={{ color: resolvedTheme.textColor }}
                title="Bajar volumen 10%"
              >
                -10%
              </button>

              <input
                type="range"
                min={0}
                max={100}
                step={1}
                value={currentVolPercent}
                aria-label="Volumen maestro"
                onPointerDown={() => {
                  isDraggingRef.current = true;
                }}
                onTouchStart={() => {
                  isDraggingRef.current = true;
                }}
                onChange={(e) => {
                  const next = Number(e.target.value);
                  isDraggingRef.current = true;
                  setOptimisticVolPercent(next);
                }}
                onPointerUp={(e) =>
                  void commitSliderVolume(Number((e.target as HTMLInputElement).value))
                }
                onTouchEnd={(e) =>
                  void commitSliderVolume(Number((e.target as HTMLInputElement).value))
                }
                onKeyUp={(e) =>
                  void commitSliderVolume(Number((e.target as HTMLInputElement).value))
                }
                style={{
                  background: sliderBackground,
                  accentColor: resolvedTheme.accentColor,
                }}
                className="halo-no-drag h-1.5 min-w-0 flex-1 cursor-pointer appearance-none rounded-full outline-none"
              />

              <button
                type="button"
                onClick={() => void handleStepVolume(0.1)}
                className="shrink-0 rounded-lg border border-white/10 bg-white/[0.04] px-1.5 py-1 text-[0.7em] font-semibold tabular-nums transition hover:bg-white/10 active:scale-95"
                style={{ color: resolvedTheme.textColor }}
                title="Subir volumen 10%"
              >
                +10%
              </button>

              <span
                className="w-9 shrink-0 text-right text-[0.74em] font-semibold tabular-nums"
                style={{
                  color: isMuted ? '#f87171' : resolvedTheme.textColor,
                }}
              >
                {isMuted ? 'MUTE' : `${currentVolPercent}%`}
              </span>
            </div>
          ) : null}

          {showAudioDevices ? (
            <div className="halo-no-drag flex items-center gap-2">
              <Headphones
                className="h-3.5 w-3.5 shrink-0"
                style={{ color: resolvedTheme.mutedColor }}
              />
              <select
                value={audio?.defaultDeviceId ?? ''}
                onChange={(e) => void handleDeviceChange(e.target.value)}
                aria-label="Dispositivo de salida de audio"
                className="halo-no-drag min-w-0 flex-1 cursor-pointer truncate rounded-lg border border-white/10 bg-slate-950/75 px-2 py-1 text-[0.76em] outline-none transition focus:border-white/30"
                style={{ color: resolvedTheme.textColor }}
              >
                {audio && audio.devices.length > 0 ? (
                  audio.devices.map((dev) => (
                    <option
                      key={dev.id}
                      value={dev.id}
                      className="bg-slate-950 text-slate-100"
                    >
                      {dev.name}
                    </option>
                  ))
                ) : (
                  <option value="" className="bg-slate-950 text-slate-400">
                    {audio?.defaultDeviceName || 'Sin dispositivos detectados'}
                  </option>
                )}
              </select>
            </div>
          ) : null}
        </div>
      )}

      {errorMsg ? (
        <div className="truncate text-[0.68em] text-rose-400">{errorMsg}</div>
      ) : null}
    </div>
  );
}

const mediaDefinition: WidgetDefinition = {
  id: 'media',
  name: 'Multimedia & Audio',
  description:
    'Control de reproducción de Windows, volumen maestro, silencio y selector de dispositivo de salida',
  icon: 'Music',
  category: 'multimedia',
  defaultSize: { w: 6, h: 4 },
  minSize: { w: 4, h: 3 },
  maxSize: { w: 12, h: 8 },
  settingsSchema: [
    {
      key: 'showAudioDevices',
      label: 'Mostrar dispositivos de audio',
      type: 'boolean',
      defaultValue: true,
    },
    {
      key: 'showVolumeControls',
      label: 'Mostrar controles de volumen',
      type: 'boolean',
      defaultValue: true,
    },
    {
      key: 'pollMs',
      label: 'Intervalo de actualización (ms)',
      type: 'number',
      defaultValue: 1500,
      min: 500,
      max: 10000,
      step: 250,
    },
  ],
  component: MediaWidget,
};

export default mediaDefinition;
