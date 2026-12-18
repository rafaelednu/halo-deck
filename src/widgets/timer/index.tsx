import { useCallback, useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from 'lucide-react';
import type { WidgetComponentProps, WidgetDefinition } from '../../core/types.ts';

type TimerMode = 'countdown' | 'stopwatch';

const PRESETS_MINUTES = [
  { label: '5m', minutes: 5 },
  { label: '15m', minutes: 15 },
  { label: '25m', minutes: 25 },
];

function playCompletionChime(): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const notes = [587.33, 880]; // D5 -> A5 subtle chime

    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const startAt = now + idx * 0.16;

      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, startAt);

      gain.gain.setValueAtTime(0.0001, startAt);
      gain.gain.exponentialRampToValueAtTime(0.14, startAt + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, startAt + 0.55);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(startAt);
      osc.stop(startAt + 0.6);
    });

    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 1200);
  } catch {
    // Ignore Web Audio restrictions if blocked
  }
}

function formatDuration(ms: number, showHoursIfNeeded: boolean): string {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  const mm = String(minutes).padStart(2, '0');
  const ss = String(seconds).padStart(2, '0');
  if (showHoursIfNeeded && hours > 0) {
    return `${String(hours).padStart(2, '0')}:${mm}:${ss}`;
  }
  return `${String(hours * 60 + minutes).padStart(2, '0')}:${ss}`;
}

function formatStopwatch(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const mm = String(minutes).padStart(2, '0');
  const ss = String(seconds).padStart(2, '0');
  if (hours > 0) {
    return `${String(hours).padStart(2, '0')}:${mm}:${ss}`;
  }
  return `${mm}:${ss}`;
}

function TimerWidget({ instance, resolvedTheme }: WidgetComponentProps) {
  const rawDefaultMin = Number(instance.settings.defaultMinutes);
  const defaultMinutes = Number.isFinite(rawDefaultMin)
    ? Math.max(1, Math.min(180, Math.round(rawDefaultMin)))
    : 25;
  const playSound = instance.settings.playSound !== false;

  const [mode, setMode] = useState<TimerMode>('countdown');
  const [selectedMinutes, setSelectedMinutes] = useState(defaultMinutes);
  const [prevDefaultMinutes, setPrevDefaultMinutes] = useState(defaultMinutes);
  const [remainingMs, setRemainingMs] = useState(defaultMinutes * 60 * 1000);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [isRunning, setIsRunning] = useState(false);
  const [finished, setFinished] = useState(false);

  const lastTickRef = useRef<number | null>(null);

  // Sync if defaultMinutes changes in Widget Studio while idle
  if (prevDefaultMinutes !== defaultMinutes) {
    setPrevDefaultMinutes(defaultMinutes);
    if (!isRunning && mode === 'countdown') {
      setSelectedMinutes(defaultMinutes);
      setRemainingMs(defaultMinutes * 60 * 1000);
      setFinished(false);
    }
  }

  useEffect(() => {
    if (!isRunning) {
      lastTickRef.current = null;
      return;
    }

    lastTickRef.current = performance.now();
    const interval = window.setInterval(() => {
      const now = performance.now();
      const dt = lastTickRef.current !== null ? now - lastTickRef.current : 100;
      lastTickRef.current = now;

      if (mode === 'countdown') {
        setRemainingMs((prev) => {
          const next = prev - dt;
          if (next <= 0) {
            setIsRunning(false);
            setFinished(true);
            if (playSound) {
              playCompletionChime();
            }
            return 0;
          }
          return next;
        });
      } else {
        setElapsedMs((prev) => prev + dt);
      }
    }, 100);

    return () => window.clearInterval(interval);
  }, [isRunning, mode, playSound]);

  const handleSelectMode = useCallback((nextMode: TimerMode) => {
    setIsRunning(false);
    setFinished(false);
    setMode(nextMode);
  }, []);

  const handleSelectPreset = useCallback((minutes: number) => {
    setIsRunning(false);
    setFinished(false);
    setMode('countdown');
    setSelectedMinutes(minutes);
    setRemainingMs(minutes * 60 * 1000);
  }, []);

  const handleToggleRun = () => {
    if (mode === 'countdown' && remainingMs <= 0) {
      setRemainingMs(selectedMinutes * 60 * 1000);
      setFinished(false);
      setIsRunning(true);
      return;
    }
    setFinished(false);
    setIsRunning((prev) => !prev);
  };

  const handleReset = () => {
    setIsRunning(false);
    setFinished(false);
    if (mode === 'countdown') {
      setRemainingMs(selectedMinutes * 60 * 1000);
    } else {
      setElapsedMs(0);
    }
  };

  const compact = resolvedTheme.visibility.compactMode;
  const totalMs = Math.max(1, selectedMinutes * 60 * 1000);
  const progress =
    mode === 'countdown'
      ? Math.max(0, Math.min(1, remainingMs / totalMs))
      : (elapsedMs % 60000) / 60000;

  const radius = 48;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference * (1 - progress);

  const timeText =
    mode === 'countdown'
      ? formatDuration(remainingMs, selectedMinutes >= 60)
      : formatStopwatch(elapsedMs);

  return (
    <div className="flex h-full w-full min-h-0 flex-col items-center justify-between gap-2 overflow-hidden">
      {/* Mode Switcher */}
      <div className="halo-no-drag flex w-full shrink-0 items-center justify-center">
        <div className="inline-flex rounded-xl border border-white/10 bg-white/[0.04] p-0.5 text-[0.72em]">
          <button
            type="button"
            onClick={() => handleSelectMode('countdown')}
            className="rounded-lg px-2.5 py-1 font-medium transition"
            style={
              mode === 'countdown'
                ? {
                    backgroundColor: resolvedTheme.accentColor,
                    color: '#09111a',
                  }
                : { color: resolvedTheme.mutedColor }
            }
          >
            Temporizador
          </button>
          <button
            type="button"
            onClick={() => handleSelectMode('stopwatch')}
            className="rounded-lg px-2.5 py-1 font-medium transition"
            style={
              mode === 'stopwatch'
                ? {
                    backgroundColor: resolvedTheme.accentColor,
                    color: '#09111a',
                  }
                : { color: resolvedTheme.mutedColor }
            }
          >
            Cronómetro
          </button>
        </div>
      </div>

      {/* Circular Progress Ring & Time */}
      <div className="relative flex min-h-0 flex-1 items-center justify-center">
        <svg
          viewBox="0 0 120 120"
          className={compact ? 'h-24 w-24' : 'h-28 w-28 sm:h-32 sm:w-32'}
          aria-hidden="true"
        >
          <circle
            cx="60"
            cy="60"
            r={radius}
            fill="none"
            stroke="rgba(255,255,255,0.1)"
            strokeWidth="7"
          />
          <circle
            cx="60"
            cy="60"
            r={radius}
            fill="none"
            stroke={finished ? '#34d399' : resolvedTheme.accentColor}
            strokeWidth="7"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={strokeDashoffset}
            transform="rotate(-90 60 60)"
            style={{ transition: 'stroke-dashoffset 120ms linear' }}
          />
        </svg>

        <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
          <span
            className={`font-semibold tracking-tight tabular-nums ${
              compact ? 'text-[1.15em]' : 'text-[1.35em]'
            }`}
            style={{ color: resolvedTheme.textColor }}
          >
            {timeText}
          </span>
          <span
            className="text-[0.65em] font-medium uppercase tracking-wider"
            style={{
              color: finished ? '#34d399' : resolvedTheme.mutedColor,
            }}
          >
            {finished
              ? '¡Tiempo!'
              : mode === 'countdown'
              ? `${selectedMinutes} min`
              : isRunning
              ? 'En curso'
              : 'Listo'}
          </span>
        </div>
      </div>

      {/* Presets + Controls */}
      <div className="halo-no-drag flex w-full shrink-0 flex-col items-center gap-1.5">
        {mode === 'countdown' ? (
          <div className="flex items-center justify-center gap-1.5">
            {PRESETS_MINUTES.map((preset) => {
              const active = selectedMinutes === preset.minutes;
              return (
                <button
                  key={preset.minutes}
                  type="button"
                  onClick={() => handleSelectPreset(preset.minutes)}
                  className="rounded-lg border px-2 py-0.5 text-[0.7em] font-semibold transition active:scale-95"
                  style={{
                    borderColor: active
                      ? resolvedTheme.accentColor
                      : 'rgba(255,255,255,0.12)',
                    backgroundColor: active
                      ? 'rgba(255,255,255,0.1)'
                      : 'rgba(255,255,255,0.03)',
                    color: active ? resolvedTheme.accentColor : resolvedTheme.mutedColor,
                  }}
                  title={
                    preset.minutes === 25
                      ? 'Pomodoro (25 minutos)'
                      : `${preset.minutes} minutos`
                  }
                >
                  {preset.label}
                  {preset.minutes === 25 ? ' · Pomodoro' : ''}
                </button>
              );
            })}
          </div>
        ) : null}

        <div className="flex items-center justify-center gap-2">
          <button
            type="button"
            onClick={handleToggleRun}
            className="flex h-9 items-center justify-center gap-1.5 rounded-xl px-4 text-[0.78em] font-semibold transition hover:brightness-110 active:scale-95"
            style={{
              backgroundColor: resolvedTheme.accentColor,
              color: '#09111a',
            }}
          >
            {isRunning ? (
              <>
                <Pause className="h-3.5 w-3.5 fill-current" />
                <span>Pausar</span>
              </>
            ) : (
              <>
                <Play className="h-3.5 w-3.5 fill-current" />
                <span>Iniciar</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleReset}
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/12 bg-white/[0.05] transition hover:bg-white/10 active:scale-95"
            style={{ color: resolvedTheme.textColor }}
            title="Reiniciar"
            aria-label="Reiniciar"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}

const timerDefinition: WidgetDefinition = {
  id: 'timer',
  name: 'Temporizador',
  description:
    'Temporizador con presets Pomodoro y cronómetro con anillo de progreso y aviso sonoro',
  icon: 'Timer',
  category: 'productividad',
  defaultSize: { w: 4, h: 4 },
  minSize: { w: 4, h: 3 },
  maxSize: { w: 12, h: 8 },
  settingsSchema: [
    {
      key: 'defaultMinutes',
      label: 'Duración predeterminada (min)',
      type: 'number',
      defaultValue: 25,
      min: 1,
      max: 180,
      step: 1,
    },
    {
      key: 'playSound',
      label: 'Sonido al finalizar',
      type: 'boolean',
      defaultValue: true,
    },
  ],
  component: TimerWidget,
};

export default timerDefinition;
