import { useCallback, useEffect, useMemo, useState } from 'react';
import { Activity, RefreshCw, Sparkles, WifiOff } from 'lucide-react';
import { platform } from '../../core/platform.ts';
import {
  DEFAULT_RULES_DOCUMENT,
  evaluateRules,
  getByPath,
  parseRulesDocument,
} from '../../core/rulesEngine.ts';
import { hexToRgba } from '../../core/theme.ts';
import type { WidgetComponentProps, WidgetDefinition } from '../../core/types.ts';

const SAMPLE_JSON_DATA = {
  status: 'online',
  service: 'API Demo',
  metrics: {
    load: 84,
    latencyMs: 28,
    playersOnline: 12,
  },
};

const DEFAULT_RULES_JSON = JSON.stringify(DEFAULT_RULES_DOCUMENT, null, 2);

function formatFieldValue(val: unknown): string {
  if (val === null || val === undefined) return '—';
  if (typeof val === 'number') return Number.isInteger(val) ? String(val) : val.toFixed(2);
  if (typeof val === 'boolean') return val ? 'Sí' : 'No';
  if (typeof val === 'string') return val;
  if (Array.isArray(val)) return `${val.length} elementos`;
  return JSON.stringify(val);
}

function ApiRulesCardWidget({
  instance,
  resolvedTheme,
  getSecret,
}: WidgetComponentProps) {
  const endpoint =
    typeof instance.settings.endpoint === 'string' ? instance.settings.endpoint.trim() : '';
  const fieldsCsv =
    typeof instance.settings.fieldsCsv === 'string' && instance.settings.fieldsCsv.trim()
      ? instance.settings.fieldsCsv
      : 'status, metrics.load, metrics.latencyMs, metrics.playersOnline';
  const rawRefresh = Number(instance.settings.refreshSeconds);
  const refreshSeconds = Number.isFinite(rawRefresh)
    ? Math.max(5, Math.min(600, Math.round(rawRefresh)))
    : 30;
  const bearerToken = getSecret('apiToken').trim();

  const { doc: rulesDoc, error: rulesError } = useMemo(
    () => parseRulesDocument(instance.settings.rulesJson),
    [instance.settings.rulesJson]
  );

  const [data, setData] = useState<unknown>(SAMPLE_JSON_DATA);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<string>('Demo');

  const fetchEndpoint = useCallback(async () => {
    if (!endpoint) {
      setData(SAMPLE_JSON_DATA);
      setError(null);
      setLastUpdated('Demo');
      return;
    }
    setLoading(true);
    try {
      const headers: Record<string, string> = { Accept: 'application/json' };
      if (bearerToken) {
        headers.Authorization = `Bearer ${bearerToken}`;
      }
      const res = await platform.httpFetch(endpoint, { method: 'GET', headers });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json: unknown = await res.json();
      setData(json);
      setError(null);
      setLastUpdated(
        new Date().toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error consultando API');
    } finally {
      setLoading(false);
    }
  }, [endpoint, bearerToken]);

  useEffect(() => {
    const initTimer = window.setTimeout(() => {
      void fetchEndpoint();
    }, 0);
    const id = window.setInterval(() => {
      void fetchEndpoint();
    }, refreshSeconds * 1000);
    return () => {
      window.clearTimeout(initTimer);
      window.clearInterval(id);
    };
  }, [fetchEndpoint, refreshSeconds]);

  const fieldPaths = useMemo(
    () =>
      fieldsCsv
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 8),
    [fieldsCsv]
  );

  const ruleMatches = useMemo(() => evaluateRules(data, rulesDoc), [data, rulesDoc]);

  const accent = resolvedTheme.accentColor || '#38BDF8';
  const subtleBorder = hexToRgba(
    resolvedTheme.borderColor,
    Math.max(0.08, resolvedTheme.borderOpacity)
  );
  const compact = resolvedTheme.visibility.compactMode;

  return (
    <div className="flex h-full w-full min-h-0 flex-col justify-between gap-2 overflow-hidden">
      {/* Evaluated Rule Badges */}
      {ruleMatches.length > 0 ? (
        <div className="flex shrink-0 flex-wrap items-center gap-1.5">
          {ruleMatches.map((m) => {
            const c = m.action.color || accent;
            return (
              <span
                key={m.ruleId}
                title={m.action.reason || m.name}
                className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[0.7em] font-semibold"
                style={{
                  borderColor: hexToRgba(c, 0.4),
                  backgroundColor: hexToRgba(c, 0.14),
                  color: c,
                }}
              >
                <Sparkles className="h-2.5 w-2.5" />
                <span>{m.action.badge ? `${m.action.badge}: ` : ''}{m.action.label}</span>
              </span>
            );
          })}
        </div>
      ) : null}

      {/* Extracted JSON Fields */}
      <div className="halo-no-drag min-h-0 flex-1 overflow-y-auto pr-0.5">
        <div className={`grid grid-cols-2 ${compact ? 'gap-1.5' : 'gap-2'}`}>
          {fieldPaths.map((path) => {
            const label = path.split('.').pop() || path;
            const value = getByPath(data, path);
            return (
              <div
                key={path}
                className="rounded-xl border px-2.5 py-2"
                style={{
                  backgroundColor: 'rgba(255, 255, 255, 0.03)',
                  borderColor: subtleBorder,
                }}
                title={`${path}: ${formatFieldValue(value)}`}
              >
                <div
                  className="truncate text-[0.68em] uppercase tracking-wider"
                  style={{ color: resolvedTheme.mutedColor }}
                >
                  {label}
                </div>
                <div
                  className="mt-0.5 truncate text-[0.95em] font-semibold tabular-nums"
                  style={{ color: resolvedTheme.textColor }}
                >
                  {formatFieldValue(value)}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Footer status */}
      <div
        className="halo-no-drag flex shrink-0 items-center justify-between gap-2 text-[0.68em]"
        style={{ color: resolvedTheme.mutedColor }}
      >
        <div className="flex min-w-0 items-center gap-1.5">
          {error ? (
            <>
              <WifiOff className="h-3 w-3 shrink-0 text-rose-400" />
              <span className="truncate text-rose-300">{error}</span>
            </>
          ) : rulesError ? (
            <span className="truncate text-amber-300">{rulesError}</span>
          ) : (
            <>
              <Activity className="h-3 w-3 shrink-0" style={{ color: accent }} />
              <span className="truncate">
                {endpoint ? `Sync ${lastUpdated}` : 'Datos demo · Configura una URL'}
              </span>
            </>
          )}
        </div>
        <button
          type="button"
          onClick={() => void fetchEndpoint()}
          disabled={loading}
          className="rounded p-1 transition hover:bg-white/10"
          title="Actualizar JSON ahora"
        >
          <RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>
    </div>
  );
}

const apiRulesCardDefinition: WidgetDefinition = {
  id: 'api-rules-card',
  name: 'Tarjeta API / JSON + Reglas',
  description:
    'Plantilla sin código: consulta cualquier API JSON, extrae campos y aplica reglas declarativas en vivo',
  icon: 'Braces',
  category: 'utilidades',
  defaultSize: { w: 8, h: 4 },
  minSize: { w: 4, h: 3 },
  maxSize: { w: 24, h: 12 },
  settingsSchema: [
    {
      key: 'endpoint',
      label: 'URL de la API JSON',
      type: 'url',
      defaultValue: '',
      placeholder: 'https://api.ejemplo.com/status',
      description: 'Déjalo vacío para previsualizar con datos de ejemplo.',
    },
    {
      key: 'fieldsCsv',
      label: 'Campos JSON a mostrar (separados por coma)',
      type: 'text',
      defaultValue: 'status, metrics.load, metrics.latencyMs, metrics.playersOnline',
      placeholder: 'status, price, metrics.cpu',
    },
    {
      key: 'refreshSeconds',
      label: 'Intervalo de refresco (segundos)',
      type: 'number',
      defaultValue: 30,
      min: 5,
      max: 600,
      step: 5,
    },
    {
      key: 'apiToken',
      label: 'Token Bearer opcional',
      type: 'text',
      defaultValue: '',
      secret: true,
      placeholder: 'Token secreto local...',
      description: 'Guardado exclusivamente en secrets.json (nunca se exporta).',
    },
    {
      key: 'rulesJson',
      label: 'Reglas declarativas (JSON)',
      type: 'text',
      defaultValue: DEFAULT_RULES_JSON,
      description: 'Edítalas visualmente o en JSON desde la pestaña Reglas del Widget Studio.',
    },
  ],
  component: ApiRulesCardWidget,
};

export default apiRulesCardDefinition;
