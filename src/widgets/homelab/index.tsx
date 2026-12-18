import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Box,
  Cpu,
  ExternalLink,
  HardDrive,
  RefreshCw,
  Server,
} from 'lucide-react';
import { platform } from '../../core/platform.ts';
import { hexToRgba } from '../../core/theme.ts';
import type { WidgetComponentProps, WidgetDefinition } from '../../core/types.ts';

const DEFAULT_STATUS_URL = 'https://servidores.rafaelednu.duckdns.org/api/status';

interface NormalizedService {
  id: string;
  name: string;
  url: string;
  online: boolean;
  type?: string;
  latencyMs?: number;
}

interface NormalizedHomelabStatus {
  nodeName: string;
  cpuPct: number | null;
  ramPct: number | null;
  ramDetail: string | null;
  vmOnline: number | null;
  vmTotal: number | null;
  dockerOnline: number | null;
  dockerTotal: number | null;
  onlineCount: number;
  totalServices: number;
  healthPct: number;
  services: NormalizedService[];
}

interface HomelabCachePayload {
  status: NormalizedHomelabStatus;
  updatedAt: number;
}

const PRIORITY_SLUGS = [
  'memos',
  'proxmox',
  'ha',
  'homeassistant',
  'home-assistant',
  'adguard',
  'n8n',
  'fitsync',
];

function asRecord(val: unknown): Record<string, unknown> | null {
  return val && typeof val === 'object' && !Array.isArray(val)
    ? (val as Record<string, unknown>)
    : null;
}

function asNumber(val: unknown): number | null {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string' && val.trim() !== '') {
    const parsed = Number(val);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

function clampPct(val: number | null): number | null {
  if (val === null) return null;
  return Math.max(0, Math.min(100, Math.round(val * 10) / 10));
}

function pickNumber(obj: Record<string, unknown> | null, keys: string[]): number | null {
  if (!obj) return null;
  for (const key of keys) {
    const num = asNumber(obj[key]);
    if (num !== null) return num;
  }
  return null;
}

function pickString(obj: Record<string, unknown> | null, keys: string[]): string | null {
  if (!obj) return null;
  for (const key of keys) {
    const val = obj[key];
    if (typeof val === 'string' && val.trim()) return val.trim();
  }
  return null;
}

function isServiceOnline(obj: Record<string, unknown>): boolean {
  if (typeof obj.online === 'boolean') return obj.online;
  if (typeof obj.up === 'boolean') return obj.up;
  if (typeof obj.healthy === 'boolean') return obj.healthy;
  const rawState = String(obj.status ?? obj.state ?? '').toLowerCase().trim();
  if (['online', 'up', 'ok', 'healthy', 'running', 'active'].includes(rawState)) return true;
  if (['offline', 'down', 'error', 'dead', 'stopped', 'unhealthy'].includes(rawState)) return false;
  return false;
}

function resolveServiceUrl(rawUrl: string | null, statusOrigin: string): string {
  if (!rawUrl) return '';
  if (/^https?:\/\//i.test(rawUrl)) return rawUrl;
  if (rawUrl.startsWith('/') && statusOrigin) return `${statusOrigin}${rawUrl}`;
  return '';
}

function normalizeServices(
  raw: Record<string, unknown>,
  statusOrigin: string
): NormalizedService[] {
  const candidates =
    raw.services ?? raw.web_services ?? raw.webServices ?? raw.apps ?? raw.endpoints ?? null;

  const list: NormalizedService[] = [];

  if (Array.isArray(candidates)) {
    candidates.forEach((entry, idx) => {
      const obj = asRecord(entry);
      if (!obj) return;
      const id =
        pickString(obj, ['id', 'slug', 'key', 'name']) ?? `svc-${idx}`;
      const name =
        pickString(obj, ['name', 'label', 'title', 'id', 'slug']) ?? id;
      const rawUrl = pickString(obj, ['url', 'href', 'link', 'target']);
      list.push({
        id,
        name,
        url: resolveServiceUrl(rawUrl, statusOrigin),
        online: isServiceOnline(obj),
        type: pickString(obj, ['type', 'category', 'kind']) ?? undefined,
        latencyMs: pickNumber(obj, ['latency_ms', 'latencyMs', 'latency', 'ping_ms']) ?? undefined,
      });
    });
  } else {
    const mapObj = asRecord(candidates);
    if (mapObj) {
      for (const [key, entry] of Object.entries(mapObj)) {
        const obj = asRecord(entry);
        if (!obj) continue;
        const name = pickString(obj, ['name', 'label', 'title']) ?? key;
        const rawUrl = pickString(obj, ['url', 'href', 'link', 'target']);
        list.push({
          id: key,
          name,
          url: resolveServiceUrl(rawUrl, statusOrigin),
          online: isServiceOnline(obj),
          type: pickString(obj, ['type', 'category', 'kind']) ?? undefined,
          latencyMs: pickNumber(obj, ['latency_ms', 'latencyMs', 'latency', 'ping_ms']) ?? undefined,
        });
      }
    }
  }

  return list.sort((a, b) => {
    const aKey = a.id.toLowerCase();
    const bKey = b.id.toLowerCase();
    const aIdx = PRIORITY_SLUGS.findIndex((p) => aKey.includes(p) || a.name.toLowerCase().includes(p));
    const bIdx = PRIORITY_SLUGS.findIndex((p) => bKey.includes(p) || b.name.toLowerCase().includes(p));
    if (aIdx !== -1 && bIdx !== -1) return aIdx - bIdx;
    if (aIdx !== -1) return -1;
    if (bIdx !== -1) return 1;
    if (Boolean(a.url) !== Boolean(b.url)) return a.url ? -1 : 1;
    return a.name.localeCompare(b.name);
  });
}

function normalizeHomelabPayload(data: unknown, statusUrl: string): NormalizedHomelabStatus {
  const root = asRecord(data) ?? {};
  let statusOrigin = '';
  try {
    statusOrigin = new URL(statusUrl).origin;
  } catch {
    statusOrigin = '';
  }

  const nodesArr = Array.isArray(root.nodes) ? root.nodes : [];
  const firstNode = nodesArr.length > 0 ? asRecord(nodesArr[0]) : null;
  const proxmoxObj =
    asRecord(root.proxmox) ??
    asRecord(root.node) ??
    asRecord(root.host) ??
    asRecord(root.server) ??
    asRecord(root.system) ??
    firstNode;

  const nodeName =
    pickString(proxmoxObj, ['name', 'node', 'hostname']) ??
    pickString(root, ['node_name', 'nodeName', 'hostname']) ??
    'Proxmox';

  const cpuPct = clampPct(
    pickNumber(proxmoxObj, ['cpu_pct', 'cpu_percent', 'cpuPercent', 'cpu']) ??
      pickNumber(root, ['cpu_pct', 'cpu_percent', 'cpuPercent', 'cpu'])
  );

  let ramPct = clampPct(
    pickNumber(proxmoxObj, ['ram_pct', 'mem_pct', 'memory_pct', 'memory_percent', 'ramPercent', 'ram']) ??
      pickNumber(root, ['ram_pct', 'mem_pct', 'memory_pct', 'memory_percent', 'ramPercent'])
  );

  const memUsedGb = pickNumber(proxmoxObj, ['mem_used_gb', 'ram_used_gb']) ?? pickNumber(root, ['mem_used_gb', 'ram_used_gb']);
  const memTotalGb = pickNumber(proxmoxObj, ['mem_total_gb', 'ram_total_gb']) ?? pickNumber(root, ['mem_total_gb', 'ram_total_gb']);
  if (ramPct === null && memUsedGb !== null && memTotalGb !== null && memTotalGb > 0) {
    ramPct = clampPct((memUsedGb / memTotalGb) * 100);
  }
  const ramDetail =
    memUsedGb !== null && memTotalGb !== null
      ? `${memUsedGb.toFixed(1)} / ${memTotalGb.toFixed(0)} GB`
      : null;

  const services = normalizeServices(root, statusOrigin);

  const onlineCount =
    pickNumber(root, ['online_count', 'onlineCount']) ??
    services.filter((s) => s.online).length;
  const totalServices =
    pickNumber(root, ['total_services', 'totalServices']) ??
    services.length;
  const healthPct =
    clampPct(pickNumber(root, ['health_pct', 'healthPct', 'health'])) ??
    (totalServices > 0 ? Math.round((onlineCount / totalServices) * 100) : 0);

  const vmsObj = asRecord(root.vms) ?? asRecord(proxmoxObj?.vms);
  const vmsArr = Array.isArray(root.vms) ? root.vms : Array.isArray(proxmoxObj?.vms) ? proxmoxObj.vms : null;
  const vmServices = services.filter((s) =>
    ['vm', 'qemu', 'lxc'].includes((s.type ?? '').toLowerCase())
  );

  const vmOnline =
    pickNumber(proxmoxObj, ['vms_running', 'vms_online', 'vm_online']) ??
    pickNumber(root, ['vms_running', 'vms_online', 'vm_online']) ??
    pickNumber(vmsObj, ['running', 'online']) ??
    (vmsArr ? vmsArr.filter((v) => asRecord(v) && isServiceOnline(asRecord(v)!)).length : null) ??
    (vmServices.length > 0 ? vmServices.filter((s) => s.online).length : null);

  const vmTotal =
    pickNumber(proxmoxObj, ['vms_total', 'vm_total']) ??
    pickNumber(root, ['vms_total', 'vm_total']) ??
    pickNumber(vmsObj, ['total']) ??
    (vmsArr ? vmsArr.length : null) ??
    (vmServices.length > 0 ? vmServices.length : null);

  const dockerObj = asRecord(root.docker) ?? asRecord(root.containers) ?? asRecord(proxmoxObj?.docker);
  const dockerArr = Array.isArray(root.docker)
    ? root.docker
    : Array.isArray(root.containers)
    ? root.containers
    : null;
  const dockerServices = services.filter((s) =>
    ['docker', 'container', 'containers'].includes((s.type ?? '').toLowerCase())
  );

  const dockerOnline =
    pickNumber(proxmoxObj, ['docker_running', 'containers_running', 'docker_online']) ??
    pickNumber(root, ['docker_running', 'containers_running', 'docker_online']) ??
    pickNumber(dockerObj, ['running', 'online']) ??
    (dockerArr ? dockerArr.filter((d) => asRecord(d) && isServiceOnline(asRecord(d)!)).length : null) ??
    (dockerServices.length > 0 ? dockerServices.filter((s) => s.online).length : null);

  const dockerTotal =
    pickNumber(proxmoxObj, ['docker_total', 'containers_total']) ??
    pickNumber(root, ['docker_total', 'containers_total']) ??
    pickNumber(dockerObj, ['total']) ??
    (dockerArr ? dockerArr.length : null) ??
    (dockerServices.length > 0 ? dockerServices.length : null);

  return {
    nodeName,
    cpuPct,
    ramPct,
    ramDetail,
    vmOnline,
    vmTotal,
    dockerOnline,
    dockerTotal,
    onlineCount,
    totalServices,
    healthPct,
    services,
  };
}

function readCache(cacheKey: string): HomelabCachePayload | null {
  try {
    const raw = window.localStorage.getItem(cacheKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as HomelabCachePayload;
    if (!parsed || !parsed.status) return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeCache(cacheKey: string, payload: HomelabCachePayload): void {
  try {
    window.localStorage.setItem(cacheKey, JSON.stringify(payload));
  } catch {
    // Ignore storage quota errors
  }
}

function getBarColor(pct: number | null, accent: string): string {
  if (pct === null) return accent;
  if (pct >= 85) return '#F43F5E';
  if (pct >= 70) return '#F59E0B';
  return accent;
}

function HomelabWidget({ instance, resolvedTheme }: WidgetComponentProps) {
  const rawUrl =
    (typeof instance.settings.statusUrl === 'string' && instance.settings.statusUrl.trim()) ||
    (typeof instance.settings.endpoint === 'string' && instance.settings.endpoint.trim()) ||
    DEFAULT_STATUS_URL;

  const rawRefresh = Number(instance.settings.refreshSeconds);
  const refreshSeconds = Number.isFinite(rawRefresh)
    ? Math.max(10, Math.min(300, rawRefresh))
    : 30;

  const cacheKey = `halo-homelab-cache-${instance.instanceId}`;

  const [status, setStatus] = useState<NormalizedHomelabStatus | null>(
    () => readCache(cacheKey)?.status ?? null
  );
  const [lastUpdated, setLastUpdated] = useState<number | null>(
    () => readCache(cacheKey)?.updatedAt ?? null
  );
  const [isOnline, setIsOnline] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(false);

  const compact = resolvedTheme.visibility.compactMode;
  const subtleBorder = hexToRgba(resolvedTheme.borderColor, Math.max(0.08, resolvedTheme.borderOpacity));

  const fetchStatus = useCallback(async () => {
    setLoading(true);
    try {
      const res = await platform.httpFetch(rawUrl, { method: 'GET' });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const json: unknown = await res.json();
      const normalized = normalizeHomelabPayload(json, rawUrl);
      const now = Date.now();
      setStatus(normalized);
      setLastUpdated(now);
      setIsOnline(true);
      writeCache(cacheKey, { status: normalized, updatedAt: now });
    } catch {
      const cached = readCache(cacheKey);
      if (cached) {
        setStatus(cached.status);
        setLastUpdated(cached.updatedAt);
      }
      setIsOnline(false);
    } finally {
      setLoading(false);
    }
  }, [cacheKey, rawUrl]);

  useEffect(() => {
    void fetchStatus();
    const timer = window.setInterval(() => {
      void fetchStatus();
    }, refreshSeconds * 1000);
    return () => window.clearInterval(timer);
  }, [fetchStatus, refreshSeconds]);

  const topServices = useMemo(() => {
    if (!status) return [];
    const withUrl = status.services.filter((s) => Boolean(s.url));
    return (withUrl.length > 0 ? withUrl : status.services).slice(0, 12);
  }, [status]);

  const healthColor =
    !status
      ? resolvedTheme.mutedColor
      : status.healthPct >= 90
      ? '#10B981'
      : status.healthPct >= 60
      ? '#F59E0B'
      : '#F43F5E';

  const lastTimeLabel = lastUpdated
    ? new Date(lastUpdated).toLocaleTimeString('es-ES', {
        hour: '2-digit',
        minute: '2-digit',
      })
    : '—';

  return (
    <div className="flex h-full w-full min-h-0 flex-col">
      {!status ? (
        <div
          className="flex flex-1 flex-col items-center justify-center gap-2 rounded-xl border border-dashed p-3 text-center"
          style={{ borderColor: subtleBorder }}
        >
          <Server className="h-5 w-5 opacity-60" style={{ color: resolvedTheme.mutedColor }} />
          <span className="text-[0.82em]" style={{ color: resolvedTheme.mutedColor }}>
            {loading ? 'Consultando estado del homelab...' : 'Sin datos del homelab.'}
          </span>
        </div>
      ) : (
        <>
          {/* Summary KPI & Node Resource Bars */}
          <div className={`grid shrink-0 grid-cols-12 ${compact ? 'gap-1.5 mb-2' : 'gap-2 mb-2.5'}`}>
            {/* Health + Counts */}
            <div
              className="col-span-5 flex flex-col justify-between rounded-xl border px-2.5 py-2"
              style={{
                backgroundColor: 'rgba(255,255,255,0.03)',
                borderColor: subtleBorder,
              }}
            >
              <div className="flex items-center justify-between gap-1">
                <span
                  className="inline-flex items-center gap-1 text-[0.72em] font-semibold uppercase tracking-wider"
                  style={{ color: resolvedTheme.mutedColor }}
                >
                  <Activity className="h-3 w-3" style={{ color: healthColor }} />
                  Salud
                </span>
                <span
                  className="text-[1.05em] font-bold tabular-nums"
                  style={{ color: healthColor }}
                >
                  {status.healthPct}%
                </span>
              </div>

              <div className="mt-1 flex items-baseline justify-between gap-1">
                <span className="text-[0.76em]" style={{ color: resolvedTheme.mutedColor }}>
                  Servicios
                </span>
                <span
                  className="text-[0.86em] font-semibold tabular-nums"
                  style={{ color: resolvedTheme.textColor }}
                >
                  {status.onlineCount}/{status.totalServices}
                </span>
              </div>

              {(status.vmOnline !== null || status.dockerOnline !== null) ? (
                <div className="mt-1 flex flex-wrap items-center gap-2 text-[0.7em] tabular-nums" style={{ color: resolvedTheme.mutedColor }}>
                  {status.vmOnline !== null ? (
                    <span className="inline-flex items-center gap-1">
                      <Server className="h-2.5 w-2.5" style={{ color: resolvedTheme.accentColor }} />
                      VM {status.vmOnline}{status.vmTotal !== null ? `/${status.vmTotal}` : ''}
                    </span>
                  ) : null}
                  {status.dockerOnline !== null ? (
                    <span className="inline-flex items-center gap-1">
                      <Box className="h-2.5 w-2.5" style={{ color: resolvedTheme.accentColor }} />
                      Docker {status.dockerOnline}{status.dockerTotal !== null ? `/${status.dockerTotal}` : ''}
                    </span>
                  ) : null}
                </div>
              ) : null}
            </div>

            {/* Proxmox CPU / RAM bars */}
            <div
              className="col-span-7 flex flex-col justify-between rounded-xl border px-2.5 py-2"
              style={{
                backgroundColor: 'rgba(255,255,255,0.03)',
                borderColor: subtleBorder,
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className="truncate text-[0.72em] font-semibold uppercase tracking-wider"
                  style={{ color: resolvedTheme.mutedColor }}
                >
                  {status.nodeName}
                </span>
                {status.ramDetail ? (
                  <span
                    className="shrink-0 text-[0.68em] tabular-nums"
                    style={{ color: resolvedTheme.mutedColor }}
                  >
                    {status.ramDetail}
                  </span>
                ) : null}
              </div>

              <div className="mt-1.5 space-y-1.5">
                {/* CPU Bar */}
                <div>
                  <div className="mb-0.5 flex items-center justify-between text-[0.72em] tabular-nums">
                    <span className="inline-flex items-center gap-1" style={{ color: resolvedTheme.mutedColor }}>
                      <Cpu className="h-3 w-3" />
                      CPU
                    </span>
                    <span style={{ color: resolvedTheme.textColor }}>
                      {status.cpuPct !== null ? `${status.cpuPct}%` : '—'}
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                    <div
                      className="h-full rounded-full transition-all duration-500"
                      style={{
                        width: `${status.cpuPct ?? 0}%`,
                        backgroundColor: getBarColor(status.cpuPct, resolvedTheme.accentColor),
                      }}
                    />
                  </div>
                </div>

                {/* RAM Bar */}
                <div>
                  <div className="mb-0.5 flex items-center justify-between text-[0.72em] tabular-nums">
                    <span className="inline-flex items-center gap-1" style={{ color: resolvedTheme.mutedColor }}>
                      <HardDrive className="h-3 w-3" />
                      RAM
                    </span>
                    <span style={{ color: resolvedTheme.textColor }}>
                      {status.ramPct !== null ? `${status.ramPct}%` : '—'}
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                    <div
                      className="h-full rounded-full transition-all duration-500"
                      style={{
                        width: `${status.ramPct ?? 0}%`,
                        backgroundColor: getBarColor(status.ramPct, '#22D3EE'),
                      }}
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Web Services Grid */}
          <div className="halo-no-drag min-h-0 flex-1 overflow-y-auto pr-1">
            {topServices.length === 0 ? (
              <div className="py-3 text-center text-[0.78em]" style={{ color: resolvedTheme.mutedColor }}>
                No se reportaron servicios web.
              </div>
            ) : (
              <div className={`grid grid-cols-2 sm:grid-cols-3 ${compact ? 'gap-1.5' : 'gap-2'}`}>
                {topServices.map((svc) => {
                  const clickable = Boolean(svc.url);
                  return (
                    <button
                      key={svc.id}
                      type="button"
                      disabled={!clickable}
                      onClick={() => {
                        if (svc.url) void platform.launchTarget(svc.url);
                      }}
                      className={`group flex items-center justify-between gap-1.5 rounded-xl border px-2.5 py-1.5 text-left transition ${
                        clickable
                          ? 'hover:bg-white/[0.08] cursor-pointer'
                          : 'opacity-80 cursor-default'
                      }`}
                      style={{
                        backgroundColor: 'rgba(255,255,255,0.03)',
                        borderColor: subtleBorder,
                      }}
                      title={svc.url || svc.name}
                    >
                      <div className="flex min-w-0 items-center gap-1.5">
                        <span
                          className="h-2 w-2 shrink-0 rounded-full"
                          style={{
                            backgroundColor: svc.online ? '#10B981' : '#F43F5E',
                          }}
                        />
                        <span
                          className="truncate text-[0.78em] font-medium"
                          style={{ color: resolvedTheme.textColor }}
                        >
                          {svc.name}
                        </span>
                      </div>
                      {clickable ? (
                        <ExternalLink
                          className="h-3 w-3 shrink-0 opacity-0 transition group-hover:opacity-80"
                          style={{ color: resolvedTheme.accentColor }}
                        />
                      ) : null}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </>
      )}

      {/* Subtle footer */}
      <div
        className="halo-no-drag mt-1.5 flex shrink-0 items-center justify-between gap-2 text-[0.7em]"
        style={{ color: resolvedTheme.mutedColor }}
      >
        <div className="flex items-center gap-1.5">
          <span
            className="h-2 w-2 shrink-0 rounded-full"
            style={{ backgroundColor: isOnline ? '#10B981' : '#F59E0B' }}
          />
          <span>
            {isOnline ? 'En línea' : 'Sin conexión (caché)'} · {lastTimeLabel}
          </span>
        </div>
        <button
          type="button"
          onClick={() => void fetchStatus()}
          disabled={loading}
          className="inline-flex items-center justify-center rounded p-1 transition hover:bg-white/10"
          style={{ color: resolvedTheme.mutedColor }}
          title="Actualizar estado"
        >
          <RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>
    </div>
  );
}

const homelabDefinition: WidgetDefinition = {
  id: 'homelab',
  name: 'Homelab Status',
  description: 'Estado en vivo de Proxmox, Docker, VMs y accesos directos a servicios',
  icon: 'Server',
  category: 'homelab',
  defaultSize: { w: 8, h: 4 },
  minSize: { w: 5, h: 3 },
  maxSize: { w: 24, h: 12 },
  settingsSchema: [
    {
      key: 'statusUrl',
      label: 'URL de estado JSON',
      type: 'url',
      defaultValue: DEFAULT_STATUS_URL,
      placeholder: DEFAULT_STATUS_URL,
    },
    {
      key: 'refreshSeconds',
      label: 'Intervalo de actualización (segundos)',
      type: 'number',
      defaultValue: 30,
      min: 10,
      max: 300,
    },
  ],
  component: HomelabWidget,
};

export default homelabDefinition;
