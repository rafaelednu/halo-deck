import { useEffect, useId, useState } from 'react';
import { Clock, Cpu, HardDrive, MemoryStick } from 'lucide-react';
import { platform } from '../../core/platform.ts';
import { hexToRgba } from '../../core/theme.ts';
import type { SystemMetrics, WidgetComponentProps, WidgetDefinition } from '../../core/types.ts';

const HISTORY_LIMIT = 30;
const GB_BYTES = 1024 * 1024 * 1024;

function getThresholdColor(percent: number): string {
  if (percent >= 85) return '#F43F5E';
  if (percent >= 60) return '#F59E0B';
  return '#34D399';
}

function formatGb(bytes: number): string {
  const gb = bytes / GB_BYTES;
  return gb >= 100 ? `${Math.round(gb)}` : gb.toFixed(1);
}

function formatUptimeEs(totalSeconds: number): string {
  const seconds = Math.max(0, Math.floor(totalSeconds));
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;

  if (days > 0) return `${days}d ${hours}h ${minutes}m`;
  if (hours > 0) return `${hours}h ${minutes}m`;
  if (minutes > 0) return `${minutes}m ${secs}s`;
  return `${secs}s`;
}

interface SparklineProps {
  values: number[];
  color: string;
  gradientId: string;
  height?: number;
}

function MetricSparkline({ values, color, gradientId, height = 34 }: SparklineProps) {
  const width = 160;
  const paddingY = 3;
  const usableHeight = height - paddingY * 2;
  const points = values.length > 1 ? values : [values[0] ?? 0, values[0] ?? 0];

  const coords = points.map((val, idx) => {
    const x = (idx / Math.max(1, points.length - 1)) * width;
    const clamped = Math.max(0, Math.min(100, val));
    const y = paddingY + usableHeight * (1 - clamped / 100);
    return { x, y };
  });

  const linePath = coords
    .map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`)
    .join(' ');
  const areaPath = `${linePath} L ${width} ${height} L 0 ${height} Z`;

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      className="h-full w-full overflow-visible"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.35" />
          <stop offset="100%" stopColor={color} stopOpacity="0.02" />
        </linearGradient>
      </defs>
      <path d={areaPath} fill={`url(#${gradientId})`} />
      <path
        d={linePath}
        fill="none"
        stroke={color}
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function SystemMonitorWidget({ instance, resolvedTheme }: WidgetComponentProps) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const rawInterval = Number(instance.settings.intervalMs ?? instance.settings.refreshMs);
  const intervalMs =
    Number.isFinite(rawInterval) && rawInterval >= 1000
      ? Math.min(10000, rawInterval)
      : 2000;
  const showDisk = instance.settings.showDisk !== false;
  const compact = resolvedTheme.visibility.compactMode;

  const [metrics, setMetrics] = useState<SystemMetrics | null>(null);
  const [cpuHistory, setCpuHistory] = useState<number[]>([]);
  const [ramHistory, setRamHistory] = useState<number[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    let inFlight = false;

    const poll = async () => {
      if (inFlight) return;
      inFlight = true;
      try {
        const next = await platform.systemMetrics();
        if (!active) return;
        setMetrics(next);
        setError(null);
        setCpuHistory((prev) => [...prev.slice(-(HISTORY_LIMIT - 1)), next.cpuUsage]);
        setRamHistory((prev) => [...prev.slice(-(HISTORY_LIMIT - 1)), next.memoryPercent]);
      } catch (err) {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Error al leer métricas');
      } finally {
        inFlight = false;
      }
    };

    void poll();
    const id = setInterval(() => {
      void poll();
    }, intervalMs);

    return () => {
      active = false;
      clearInterval(id);
    };
  }, [intervalMs]);

  if (!metrics && error) {
    return (
      <div className="flex h-full w-full min-h-0 flex-col items-center justify-center gap-1 text-center">
        <span className="text-[0.82em] font-medium text-rose-400">
          Sin datos del sistema
        </span>
        <span className="text-[0.74em]" style={{ color: resolvedTheme.mutedColor }}>
          {error}
        </span>
      </div>
    );
  }

  if (!metrics) {
    return (
      <div className="flex h-full w-full min-h-0 items-center justify-center">
        <span className="text-[0.82em]" style={{ color: resolvedTheme.mutedColor }}>
          Cargando métricas del sistema…
        </span>
      </div>
    );
  }

  const cpuColor = getThresholdColor(metrics.cpuUsage);
  const ramColor = getThresholdColor(metrics.memoryPercent);
  const visibleDisks = showDisk ? metrics.disks.slice(0, compact ? 1 : 2) : [];

  return (
    <div className="flex h-full w-full min-h-0 flex-col justify-between gap-2">
      {/* Cabecera: Hostname y tiempo activo */}
      <div className="flex shrink-0 items-center justify-between gap-2 text-[0.74em]">
        <span
          className="truncate font-semibold tracking-wide"
          style={{ color: resolvedTheme.textColor }}
        >
          {metrics.hostname || 'Equipo local'}
        </span>
        <span
          className="inline-flex shrink-0 items-center gap-1 tabular-nums"
          style={{ color: resolvedTheme.mutedColor }}
          title="Tiempo activo del sistema"
        >
          <Clock className="h-3 w-3" style={{ color: resolvedTheme.accentColor }} />
          {formatUptimeEs(metrics.uptimeSeconds)}
        </span>
      </div>

      {/* Tarjetas de CPU y RAM con sparklines */}
      <div className="grid min-h-0 flex-1 grid-cols-2 gap-2">
        {/* CPU */}
        <div
          className="flex min-h-0 flex-col justify-between rounded-xl border border-white/10 p-2"
          style={{ backgroundColor: 'rgba(255, 255, 255, 0.035)' }}
        >
          <div className="flex items-center justify-between gap-1">
            <span
              className="inline-flex items-center gap-1 text-[0.74em] font-medium"
              style={{ color: resolvedTheme.mutedColor }}
            >
              <Cpu className="h-3.5 w-3.5" style={{ color: cpuColor }} />
              CPU
            </span>
            <span
              className="text-[1.05em] font-semibold tabular-nums"
              style={{ color: cpuColor }}
            >
              {metrics.cpuUsage.toFixed(1)}%
            </span>
          </div>
          <div className="mt-1 min-h-0 flex-1">
            <MetricSparkline
              values={cpuHistory}
              color={cpuColor}
              gradientId={`cpu-spark-${uid}`}
            />
          </div>
          {!compact ? (
            <div className="mt-1 text-[0.68em] tabular-nums" style={{ color: resolvedTheme.mutedColor }}>
              {metrics.cpuCores.length} núcleos activos
            </div>
          ) : null}
        </div>

        {/* RAM */}
        <div
          className="flex min-h-0 flex-col justify-between rounded-xl border border-white/10 p-2"
          style={{ backgroundColor: 'rgba(255, 255, 255, 0.035)' }}
        >
          <div className="flex items-center justify-between gap-1">
            <span
              className="inline-flex items-center gap-1 text-[0.74em] font-medium"
              style={{ color: resolvedTheme.mutedColor }}
            >
              <MemoryStick className="h-3.5 w-3.5" style={{ color: ramColor }} />
              RAM
            </span>
            <span
              className="text-[1.05em] font-semibold tabular-nums"
              style={{ color: ramColor }}
            >
              {metrics.memoryPercent.toFixed(0)}%
            </span>
          </div>
          <div className="mt-1 min-h-0 flex-1">
            <MetricSparkline
              values={ramHistory}
              color={ramColor}
              gradientId={`ram-spark-${uid}`}
            />
          </div>
          {!compact ? (
            <div className="mt-1 truncate text-[0.68em] tabular-nums" style={{ color: resolvedTheme.mutedColor }}>
              {formatGb(metrics.memoryUsedBytes)} / {formatGb(metrics.memoryTotalBytes)} GB
            </div>
          ) : null}
        </div>
      </div>

      {/* Almacenamiento */}
      {visibleDisks.length > 0 ? (
        <div className="flex shrink-0 flex-col gap-1.5 border-t border-white/10 pt-1.5">
          {visibleDisks.map((disk) => {
            const diskColor = getThresholdColor(disk.percent);
            const clampedPercent = Math.max(0, Math.min(100, disk.percent));
            return (
              <div key={`${disk.mountPoint}-${disk.name}`} className="flex flex-col gap-1">
                <div className="flex items-center justify-between gap-2 text-[0.72em]">
                  <span
                    className="inline-flex min-w-0 items-center gap-1 truncate"
                    style={{ color: resolvedTheme.textColor }}
                    title={`${disk.name} (${disk.mountPoint})`}
                  >
                    <HardDrive className="h-3 w-3 shrink-0" style={{ color: diskColor }} />
                    <span className="truncate">
                      {disk.mountPoint} {disk.name ? `· ${disk.name}` : ''}
                    </span>
                  </span>
                  <span
                    className="shrink-0 tabular-nums"
                    style={{ color: resolvedTheme.mutedColor }}
                  >
                    {formatGb(disk.usedBytes)} / {formatGb(disk.totalBytes)} GB
                  </span>
                </div>
                <div
                  className="h-1.5 w-full overflow-hidden rounded-full"
                  style={{ backgroundColor: hexToRgba(resolvedTheme.mutedColor, 0.16) }}
                >
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{
                      width: `${clampedPercent}%`,
                      backgroundColor: diskColor,
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

const systemMonitorDefinition: WidgetDefinition = {
  id: 'system-monitor',
  name: 'Monitor del Sistema',
  description: 'CPU, memoria RAM, almacenamiento y tiempo activo con historial en vivo',
  icon: 'Cpu',
  category: 'sistema',
  defaultSize: { w: 6, h: 4 },
  minSize: { w: 4, h: 3 },
  maxSize: { w: 12, h: 8 },
  settingsSchema: [
    {
      key: 'intervalMs',
      label: 'Intervalo de sondeo (ms)',
      type: 'number',
      defaultValue: 2000,
      min: 1000,
      max: 10000,
      step: 500,
    },
    {
      key: 'showDisk',
      label: 'Mostrar discos',
      type: 'boolean',
      defaultValue: true,
    },
  ],
  component: SystemMonitorWidget,
};

export default systemMonitorDefinition;
