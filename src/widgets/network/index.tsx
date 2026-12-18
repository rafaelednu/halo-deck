import { useEffect, useId, useState } from 'react';
import { ArrowDown, ArrowUp, Network } from 'lucide-react';
import { platform } from '../../core/platform.ts';
import { hexToRgba } from '../../core/theme.ts';
import type { SystemMetrics, WidgetComponentProps, WidgetDefinition } from '../../core/types.ts';

const HISTORY_LIMIT = 32;
const RX_COLOR = '#38BDF8';
const TX_COLOR = '#34D399';

interface RateSample {
  rxKbps: number;
  txKbps: number;
}

function formatRateFromKbps(kbps: number): { value: string; unit: string } {
  if (kbps >= 1024) {
    const mbps = kbps / 1024;
    return {
      value: mbps >= 100 ? mbps.toFixed(0) : mbps.toFixed(1),
      unit: 'MB/s',
    };
  }
  return {
    value: kbps >= 100 ? kbps.toFixed(0) : kbps.toFixed(1),
    unit: 'KB/s',
  };
}

function formatBytesTotal(bytes: number): string {
  const mb = bytes / (1024 * 1024);
  if (mb >= 1024) {
    return `${(mb / 1024).toFixed(2)} GB`;
  }
  return `${mb.toFixed(0)} MB`;
}

function buildPolylinePath(values: number[], maxVal: number, width: number, height: number): string {
  const paddingY = 4;
  const usableHeight = height - paddingY * 2;
  const points = values.length > 1 ? values : [values[0] ?? 0, values[0] ?? 0];

  return points
    .map((val, idx) => {
      const x = (idx / Math.max(1, points.length - 1)) * width;
      const ratio = maxVal > 0 ? Math.max(0, Math.min(1, val / maxVal)) : 0;
      const y = paddingY + usableHeight * (1 - ratio);
      return `${idx === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
    })
    .join(' ');
}

function NetworkWidget({ instance, resolvedTheme }: WidgetComponentProps) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const rawInterval = Number(instance.settings.intervalMs);
  const intervalMs =
    Number.isFinite(rawInterval) && rawInterval >= 1000
      ? Math.min(10000, rawInterval)
      : 2000;
  const showInterfaces = instance.settings.showInterfaces !== false;
  const compact = resolvedTheme.visibility.compactMode;

  const [metrics, setMetrics] = useState<SystemMetrics | null>(null);
  const [history, setHistory] = useState<RateSample[]>([]);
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
        const rxKbps = Math.max(0, next.network.rxBytesPerSec / 1024);
        const txKbps = Math.max(0, next.network.txBytesPerSec / 1024);
        setMetrics(next);
        setError(null);
        setHistory((prev) => [...prev.slice(-(HISTORY_LIMIT - 1)), { rxKbps, txKbps }]);
      } catch (err) {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Error al leer tráfico de red');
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
          Sin datos de red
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
          Midiendo tráfico de red…
        </span>
      </div>
    );
  }

  const latest = history[history.length - 1] ?? {
    rxKbps: metrics.network.rxBytesPerSec / 1024,
    txKbps: metrics.network.txBytesPerSec / 1024,
  };
  const rxFormatted = formatRateFromKbps(latest.rxKbps);
  const txFormatted = formatRateFromKbps(latest.txKbps);

  const rxValues = history.map((h) => h.rxKbps);
  const txValues = history.map((h) => h.txKbps);
  const maxScaleKbps = Math.max(64, ...rxValues, ...txValues);

  const svgWidth = 240;
  const svgHeight = 56;
  const rxLine = buildPolylinePath(rxValues, maxScaleKbps, svgWidth, svgHeight);
  const txLine = buildPolylinePath(txValues, maxScaleKbps, svgWidth, svgHeight);
  const rxArea = `${rxLine} L ${svgWidth} ${svgHeight} L 0 ${svgHeight} Z`;

  const interfaces = metrics.network.interfaces ?? [];
  const activeInterface =
    interfaces.find((iface) => iface.rxBytesPerSec > 0 || iface.txBytesPerSec > 0) ??
    [...interfaces].sort(
      (a, b) => b.totalRxBytes + b.totalTxBytes - (a.totalRxBytes + a.totalTxBytes)
    )[0];

  const peakLabel = formatRateFromKbps(maxScaleKbps);

  return (
    <div className="flex h-full w-full min-h-0 flex-col justify-between gap-2">
      {/* Tasas actuales Descarga / Subida */}
      <div className="grid shrink-0 grid-cols-2 gap-2">
        <div
          className="flex items-center justify-between gap-2 rounded-xl border border-white/10 px-2.5 py-1.5"
          style={{ backgroundColor: hexToRgba(RX_COLOR, 0.08) }}
        >
          <div className="flex items-center gap-1.5">
            <ArrowDown className="h-3.5 w-3.5 shrink-0" style={{ color: RX_COLOR }} />
            <span className="text-[0.72em] font-medium" style={{ color: resolvedTheme.mutedColor }}>
              Bajada
            </span>
          </div>
          <div className="flex items-baseline gap-1 tabular-nums">
            <span className="text-[1.05em] font-semibold" style={{ color: resolvedTheme.textColor }}>
              {rxFormatted.value}
            </span>
            <span className="text-[0.7em]" style={{ color: RX_COLOR }}>
              {rxFormatted.unit}
            </span>
          </div>
        </div>

        <div
          className="flex items-center justify-between gap-2 rounded-xl border border-white/10 px-2.5 py-1.5"
          style={{ backgroundColor: hexToRgba(TX_COLOR, 0.08) }}
        >
          <div className="flex items-center gap-1.5">
            <ArrowUp className="h-3.5 w-3.5 shrink-0" style={{ color: TX_COLOR }} />
            <span className="text-[0.72em] font-medium" style={{ color: resolvedTheme.mutedColor }}>
              Subida
            </span>
          </div>
          <div className="flex items-baseline gap-1 tabular-nums">
            <span className="text-[1.05em] font-semibold" style={{ color: resolvedTheme.textColor }}>
              {txFormatted.value}
            </span>
            <span className="text-[0.7em]" style={{ color: TX_COLOR }}>
              {txFormatted.unit}
            </span>
          </div>
        </div>
      </div>

      {/* Sparkline dual */}
      <div
        className="relative min-h-0 flex-1 rounded-xl border border-white/10 px-2 py-1.5"
        style={{ backgroundColor: 'rgba(255, 255, 255, 0.03)' }}
      >
        <span
          className="pointer-events-none absolute right-2 top-1 text-[0.64em] tabular-nums"
          style={{ color: hexToRgba(resolvedTheme.mutedColor, 0.7) }}
        >
          pico {peakLabel.value} {peakLabel.unit}
        </span>
        <svg
          viewBox={`0 0 ${svgWidth} ${svgHeight}`}
          preserveAspectRatio="none"
          className="h-full w-full overflow-visible"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id={`net-rx-${uid}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={RX_COLOR} stopOpacity="0.28" />
              <stop offset="100%" stopColor={RX_COLOR} stopOpacity="0.02" />
            </linearGradient>
          </defs>
          <line
            x1="0"
            y1={svgHeight / 2}
            x2={svgWidth}
            y2={svgHeight / 2}
            stroke="rgba(255,255,255,0.08)"
            strokeDasharray="3 3"
            strokeWidth="1"
          />
          <path d={rxArea} fill={`url(#net-rx-${uid})`} />
          <path
            d={rxLine}
            fill="none"
            stroke={RX_COLOR}
            strokeWidth="1.9"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d={txLine}
            fill="none"
            stroke={TX_COLOR}
            strokeWidth="1.7"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </div>

      {/* Píldora de interfaz activa y acumulados */}
      {showInterfaces ? (
        <div className="flex shrink-0 items-center justify-between gap-2 text-[0.72em]">
          <span
            className="inline-flex min-w-0 items-center gap-1.5 rounded-full border border-white/10 px-2 py-0.5 font-medium"
            style={{
              backgroundColor: hexToRgba(resolvedTheme.accentColor, 0.1),
              color: resolvedTheme.textColor,
            }}
          >
            <Network className="h-3 w-3 shrink-0" style={{ color: resolvedTheme.accentColor }} />
            <span className="truncate">
              {activeInterface ? activeInterface.name : 'Interfaz activa'}
            </span>
          </span>

          {!compact ? (
            <span
              className="shrink-0 truncate tabular-nums"
              style={{ color: resolvedTheme.mutedColor }}
            >
              ↓ {formatBytesTotal(metrics.network.totalRxBytes)} · ↑{' '}
              {formatBytesTotal(metrics.network.totalTxBytes)}
            </span>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

const networkDefinition: WidgetDefinition = {
  id: 'network',
  name: 'Red en Vivo',
  description: 'Velocidad de descarga y subida en tiempo real con historial e interfaz activa',
  icon: 'Network',
  category: 'sistema',
  defaultSize: { w: 6, h: 3 },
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
      key: 'showInterfaces',
      label: 'Mostrar interfaz activa',
      type: 'boolean',
      defaultValue: true,
    },
  ],
  component: NetworkWidget,
};

export default networkDefinition;
