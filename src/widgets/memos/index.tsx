import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckSquare,
  KeyRound,
  RefreshCw,
  Send,
  Square,
  Star,
  StickyNote,
} from 'lucide-react';
import { platform } from '../../core/platform.ts';
import { hexToRgba } from '../../core/theme.ts';
import type { WidgetComponentProps, WidgetDefinition } from '../../core/types.ts';

type ApiVersionMode = 'auto' | 'v2' | 'v1';
type ApiPrefix = '/api' | '/api/v1';
type SyncState = 'https' | 'lan' | 'offline' | 'missing-token';

interface RawMemo {
  name?: string;
  id?: string | number;
  uid?: string;
  content?: string;
  pinned?: boolean;
  state?: string;
  rowStatus?: string;
  createTime?: string;
  updateTime?: string;
  displayTime?: string;
  createdTs?: number;
  updatedTs?: number;
  tags?: string[];
}

interface MemoItem {
  name: string;
  content: string;
  pinned: boolean;
  updatedAtMs: number;
  updatedLabel: string;
  tags: string[];
}

interface MemosCachePayload {
  memos: MemoItem[];
  updatedAt: number;
  source?: 'https' | 'lan';
}

const DEFAULT_BASE_URL = 'https://memos.rafaelednu.duckdns.org';
const DEFAULT_FALLBACK_URL = 'http://192.168.1.26:5230';
const PAGE_SIZE = 20;

// Remember working API prefix per origin during the current session.
const sessionPrefixByOrigin = new Map<string, ApiPrefix>();

function normalizeBaseUrl(raw: unknown, fallback: string): string {
  const val = typeof raw === 'string' ? raw.trim() : '';
  const chosen = val || fallback;
  return chosen.replace(/\/+$/, '');
}

function normalizeMemoName(raw: RawMemo): string {
  const rawName = typeof raw.name === 'string' ? raw.name.trim().replace(/^\/+/, '') : '';
  if (rawName) {
    return rawName.startsWith('memos/') ? rawName : `memos/${rawName}`;
  }
  if (raw.uid) {
    return `memos/${String(raw.uid).replace(/^\/+/, '')}`;
  }
  if (raw.id !== undefined && raw.id !== null) {
    return `memos/${String(raw.id)}`;
  }
  return '';
}

function parseTimestampMs(raw: RawMemo): number {
  const iso = raw.updateTime || raw.displayTime || raw.createTime;
  if (iso) {
    const parsed = Date.parse(iso);
    if (Number.isFinite(parsed)) return parsed;
  }
  if (typeof raw.updatedTs === 'number' && Number.isFinite(raw.updatedTs)) {
    return raw.updatedTs * 1000;
  }
  if (typeof raw.createdTs === 'number' && Number.isFinite(raw.createdTs)) {
    return raw.createdTs * 1000;
  }
  return 0;
}

function formatRelativeTime(ms: number): string {
  if (!ms) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (diffSec < 60) return 'ahora';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 30) return `${diffDay}d`;
  return new Date(ms).toLocaleDateString('es-ES', { day: '2-digit', month: 'short' });
}

function extractTags(content: string, apiTags?: string[]): string[] {
  const found = new Set<string>();
  if (Array.isArray(apiTags)) {
    for (const tag of apiTags) {
      if (typeof tag === 'string' && tag.trim()) {
        found.add(tag.trim().replace(/^#/, ''));
      }
    }
  }
  const tagRegex = /(?:^|\s)#([^\s#.,;:!?()[\]{}"']+)/g;
  let match: RegExpExecArray | null;
  while ((match = tagRegex.exec(content)) !== null) {
    if (match[1]) {
      found.add(match[1]);
    }
  }
  return Array.from(found);
}

function normalizeMemo(raw: RawMemo): MemoItem | null {
  const name = normalizeMemoName(raw);
  if (!name) return null;
  const status = (raw.state ?? raw.rowStatus ?? 'NORMAL').toUpperCase();
  if (status === 'ARCHIVED' || status === 'DELETED') return null;

  const content = typeof raw.content === 'string' ? raw.content : '';
  const updatedAtMs = parseTimestampMs(raw);
  return {
    name,
    content,
    pinned: Boolean(raw.pinned),
    updatedAtMs,
    updatedLabel: formatRelativeTime(updatedAtMs),
    tags: extractTags(content, raw.tags),
  };
}

function sortMemos(items: MemoItem[]): MemoItem[] {
  return [...items].sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    return b.updatedAtMs - a.updatedAtMs;
  });
}

function buildListUrl(origin: string, prefix: ApiPrefix): string {
  if (prefix === '/api') {
    return `${origin}/api/memos?pageSize=${PAGE_SIZE}&state=NORMAL&orderBy=pinned+desc,+update_time+desc`;
  }
  return `${origin}/api/v1/memos?pageSize=${PAGE_SIZE}&state=NORMAL`;
}

function buildAuthHeaders(token: string, json = false): Record<string, string> {
  const headers: Record<string, string> = {};
  if (json) {
    headers['Content-Type'] = 'application/json';
  }
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  return headers;
}

class AuthError extends Error {
  status: number;
  constructor(status: number) {
    super(`HTTP ${status}`);
    this.status = status;
  }
}

class HttpStatusError extends Error {
  status: number;
  constructor(status: number) {
    super(`HTTP ${status}`);
    this.status = status;
  }
}

const CHECKLIST_LINE_RE = /^(\s*[-*]\s+)\[([ xX])\](?:\s+(.*)|$)/;

function toggleChecklistLine(content: string, targetLineIndex: number): string {
  const lines = content.split('\n');
  if (targetLineIndex < 0 || targetLineIndex >= lines.length) return content;
  const line = lines[targetLineIndex];
  const match = CHECKLIST_LINE_RE.exec(line);
  if (!match) return content;

  const prefix = match[1];
  const currentCheck = match[2];
  const rest = match[3] ?? '';
  const nextMark = currentCheck === ' ' ? 'x' : ' ';
  lines[targetLineIndex] = rest ? `${prefix}[${nextMark}] ${rest}` : `${prefix}[${nextMark}]`;
  return lines.join('\n');
}

function readCache(cacheKey: string): MemosCachePayload | null {
  try {
    const raw = window.localStorage.getItem(cacheKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as MemosCachePayload;
    if (!parsed || !Array.isArray(parsed.memos)) return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeCache(cacheKey: string, payload: MemosCachePayload): void {
  try {
    window.localStorage.setItem(cacheKey, JSON.stringify(payload));
  } catch {
    // Ignore storage quota errors
  }
}

function MemosWidget({
  instance,
  resolvedTheme,
  getSecret,
  openStudio,
}: WidgetComponentProps) {
  const baseUrl = normalizeBaseUrl(instance.settings.baseUrl, DEFAULT_BASE_URL);
  const fallbackUrl = normalizeBaseUrl(instance.settings.fallbackUrl, DEFAULT_FALLBACK_URL);
  const apiVersion: ApiVersionMode =
    instance.settings.apiVersion === 'v2' || instance.settings.apiVersion === 'v1'
      ? instance.settings.apiVersion
      : 'auto';
  const rawRefresh = Number(instance.settings.refreshSeconds);
  const refreshSeconds = Number.isFinite(rawRefresh)
    ? Math.max(15, Math.min(300, rawRefresh))
    : 45;
  const token = getSecret('accessToken').trim();
  const cacheKey = `halo-memos-cache-${instance.instanceId}`;

  const [memos, setMemos] = useState<MemoItem[]>(() => readCache(cacheKey)?.memos ?? []);
  const [selectedTag, setSelectedTag] = useState<string>('Todos');
  const [syncState, setSyncState] = useState<SyncState>(() =>
    token ? 'offline' : 'missing-token'
  );
  const [loading, setLoading] = useState<boolean>(false);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [draft, setDraft] = useState<string>('');
  const [actionError, setActionError] = useState<string | null>(null);

  const activeOriginRef = useRef<string>(baseUrl);
  const activePrefixRef = useRef<ApiPrefix>(
    apiVersion === 'v1' ? '/api/v1' : sessionPrefixByOrigin.get(baseUrl) ?? '/api'
  );

  const compact = resolvedTheme.visibility.compactMode;

  const fetchFromOrigin = useCallback(
    async (origin: string): Promise<{ items: MemoItem[]; prefix: ApiPrefix }> => {
      const candidatePrefixes: ApiPrefix[] =
        apiVersion === 'v2'
          ? ['/api']
          : apiVersion === 'v1'
          ? ['/api/v1']
          : sessionPrefixByOrigin.get(origin) === '/api/v1'
          ? ['/api/v1', '/api']
          : ['/api', '/api/v1'];

      let lastStatusError: HttpStatusError | null = null;

      for (let idx = 0; idx < candidatePrefixes.length; idx++) {
        const prefix = candidatePrefixes[idx];
        const url = buildListUrl(origin, prefix);
        const res = await platform.httpFetch(url, {
          method: 'GET',
          headers: buildAuthHeaders(token),
        });

        if (res.status === 401 || res.status === 403) {
          throw new AuthError(res.status);
        }

        if ((res.status === 404 || res.status === 410) && idx < candidatePrefixes.length - 1) {
          lastStatusError = new HttpStatusError(res.status);
          continue;
        }

        if (!res.ok) {
          throw new HttpStatusError(res.status);
        }

        const data = (await res.json()) as { memos?: RawMemo[] } | RawMemo[];
        const rawList = Array.isArray(data)
          ? data
          : Array.isArray(data?.memos)
          ? data.memos
          : [];

        const normalized = sortMemos(
          rawList.map(normalizeMemo).filter((item): item is MemoItem => item !== null)
        );

        sessionPrefixByOrigin.set(origin, prefix);
        return { items: normalized, prefix };
      }

      throw lastStatusError ?? new HttpStatusError(404);
    },
    [apiVersion, token]
  );

  const refreshMemos = useCallback(async () => {
    setLoading(true);
    setActionError(null);

    const tryOrigin = async (origin: string) => {
      const result = await fetchFromOrigin(origin);
      activeOriginRef.current = origin;
      activePrefixRef.current = result.prefix;

      const source: 'https' | 'lan' =
        origin === fallbackUrl || !origin.startsWith('https://') ? 'lan' : 'https';

      setMemos(result.items);
      writeCache(cacheKey, {
        memos: result.items,
        updatedAt: Date.now(),
        source,
      });

      if (!token && result.items.length === 0) {
        setSyncState('missing-token');
      } else {
        setSyncState(source);
      }
    };

    try {
      await tryOrigin(baseUrl);
    } catch (err) {
      if (err instanceof AuthError) {
        setSyncState('missing-token');
        setLoading(false);
        return;
      }

      // Retry fallbackUrl only on network-level error (or non-auth failure when fallback differs)
      if (!(err instanceof HttpStatusError) && fallbackUrl && fallbackUrl !== baseUrl) {
        try {
          await tryOrigin(fallbackUrl);
          setLoading(false);
          return;
        } catch (fallbackErr) {
          if (fallbackErr instanceof AuthError) {
            setSyncState('missing-token');
            setLoading(false);
            return;
          }
        }
      }

      const cached = readCache(cacheKey);
      if (cached) {
        setMemos(cached.memos);
      }
      setSyncState(token ? 'offline' : 'missing-token');
    } finally {
      setLoading(false);
    }
  }, [baseUrl, fallbackUrl, cacheKey, fetchFromOrigin, token]);

  useEffect(() => {
    void refreshMemos();
    const timer = window.setInterval(() => {
      void refreshMemos();
    }, refreshSeconds * 1000);
    return () => window.clearInterval(timer);
  }, [refreshMemos, refreshSeconds]);

  const allTags = useMemo(() => {
    const counts = new Map<string, number>();
    for (const memo of memos) {
      for (const tag of memo.tags) {
        counts.set(tag, (counts.get(tag) ?? 0) + 1);
      }
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([tag]) => tag);
  }, [memos]);

  const activeTag = selectedTag !== 'Todos' && allTags.includes(selectedTag) ? selectedTag : 'Todos';

  const visibleMemos = useMemo(() => {
    if (activeTag === 'Todos') return memos;
    return memos.filter((m) => m.tags.includes(activeTag));
  }, [memos, activeTag]);

  const handleToggleCheckbox = async (memo: MemoItem, lineIndex: number) => {
    const updatedContent = toggleChecklistLine(memo.content, lineIndex);
    if (updatedContent === memo.content) return;

    const previousMemos = memos;
    const optimistic = memos.map((m) =>
      m.name === memo.name ? { ...m, content: updatedContent } : m
    );
    setMemos(optimistic);
    writeCache(cacheKey, {
      memos: optimistic,
      updatedAt: Date.now(),
      source: syncState === 'lan' ? 'lan' : 'https',
    });
    setActionError(null);

    const origin = activeOriginRef.current || baseUrl;
    const prefix =
      apiVersion === 'v1'
        ? '/api/v1'
        : apiVersion === 'v2'
        ? '/api'
        : activePrefixRef.current;

    const patchUrl = `${origin}${prefix}/${memo.name}?updateMask=content`;

    try {
      const res = await platform.httpFetch(patchUrl, {
        method: 'PATCH',
        headers: buildAuthHeaders(token, true),
        body: JSON.stringify({
          name: memo.name,
          content: updatedContent,
        }),
      });

      if (res.status === 401 || res.status === 403) {
        setMemos(previousMemos);
        setSyncState('missing-token');
        setActionError('Token requerido para editar');
        return;
      }

      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
    } catch {
      setMemos(previousMemos);
      writeCache(cacheKey, {
        memos: previousMemos,
        updatedAt: Date.now(),
      });
      setActionError('No se pudo actualizar la tarea');
    }
  };

  const handleCreateMemo = async () => {
    const content = draft.trim();
    if (!content || submitting) return;
    if (!token) {
      setSyncState('missing-token');
      setActionError('Configura tu token primero');
      return;
    }

    setSubmitting(true);
    setActionError(null);

    const origin = activeOriginRef.current || baseUrl;
    const prefix =
      apiVersion === 'v1'
        ? '/api/v1'
        : apiVersion === 'v2'
        ? '/api'
        : activePrefixRef.current;

    const postMemo = async (targetOrigin: string, targetPrefix: ApiPrefix) => {
      return platform.httpFetch(`${targetOrigin}${targetPrefix}/memos`, {
        method: 'POST',
        headers: buildAuthHeaders(token, true),
        body: JSON.stringify({
          content,
          visibility: 'PRIVATE',
        }),
      });
    };

    try {
      let res = await postMemo(origin, prefix);
      if ((res.status === 404 || res.status === 410) && apiVersion === 'auto') {
        const altPrefix: ApiPrefix = prefix === '/api' ? '/api/v1' : '/api';
        res = await postMemo(origin, altPrefix);
        if (res.ok) {
          activePrefixRef.current = altPrefix;
          sessionPrefixByOrigin.set(origin, altPrefix);
        }
      }

      if (res.status === 401 || res.status === 403) {
        setSyncState('missing-token');
        setActionError('Token inválido (401)');
        return;
      }

      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }

      setDraft('');
      await refreshMemos();
    } catch {
      setActionError('Error al guardar nota');
    } finally {
      setSubmitting(false);
    }
  };

  const statusMeta = useMemo(() => {
    switch (syncState) {
      case 'https':
        return { dot: '#10B981', label: 'Sincronizado (HTTPS)' };
      case 'lan':
        return { dot: '#38BDF8', label: 'Sincronizado (LAN)' };
      case 'missing-token':
        return { dot: '#F59E0B', label: 'Falta Token' };
      default:
        return { dot: '#F59E0B', label: 'Sin conexión (caché)' };
    }
  }, [syncState]);

  const subtleBorder = hexToRgba(resolvedTheme.borderColor, Math.max(0.08, resolvedTheme.borderOpacity));

  return (
    <div className="flex h-full w-full min-h-0 flex-col">
      {/* Tag filter chips */}
      {allTags.length > 0 ? (
        <div className="halo-no-drag mb-2 flex shrink-0 items-center gap-1.5 overflow-x-auto pb-0.5">
          {['Todos', ...allTags].map((tag) => {
            const label = tag === 'Todos' ? 'Todos' : `#${tag}`;
            const active = activeTag === tag;
            return (
              <button
                key={tag}
                type="button"
                onClick={() => setSelectedTag(tag)}
                className="shrink-0 rounded-full px-2 py-0.5 text-[0.72em] font-medium transition"
                style={{
                  backgroundColor: active
                    ? hexToRgba(resolvedTheme.accentColor, 0.22)
                    : 'rgba(255,255,255,0.05)',
                  color: active ? resolvedTheme.accentColor : resolvedTheme.mutedColor,
                  border: `1px solid ${
                    active ? hexToRgba(resolvedTheme.accentColor, 0.45) : subtleBorder
                  }`,
                }}
              >
                {label}
              </button>
            );
          })}
        </div>
      ) : null}

      {/* Scrollable memos list */}
      <div
        className={`halo-no-drag min-h-0 flex-1 overflow-y-auto pr-1 ${
          compact ? 'space-y-1.5' : 'space-y-2'
        }`}
      >
        {visibleMemos.length === 0 ? (
          <div
            className="flex h-full min-h-[84px] flex-col items-center justify-center gap-2 rounded-xl border border-dashed p-3 text-center"
            style={{ borderColor: subtleBorder }}
          >
            <StickyNote className="h-5 w-5 opacity-60" style={{ color: resolvedTheme.mutedColor }} />
            <div className="text-[0.82em]" style={{ color: resolvedTheme.mutedColor }}>
              {syncState === 'missing-token'
                ? 'Configura tu token de Memos para ver y crear notas.'
                : activeTag !== 'Todos'
                ? `No hay notas con #${activeTag}.`
                : 'Sin notas recientes.'}
            </div>
            {syncState === 'missing-token' ? (
              <button
                type="button"
                onClick={() => openStudio(instance.instanceId)}
                className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[0.76em] font-medium transition hover:brightness-110"
                style={{
                  backgroundColor: hexToRgba(resolvedTheme.accentColor, 0.18),
                  color: resolvedTheme.accentColor,
                }}
              >
                <KeyRound className="h-3.5 w-3.5" />
                Abrir Widget Studio
              </button>
            ) : null}
          </div>
        ) : (
          visibleMemos.map((memo) => {
            const lines = memo.content.split('\n');
            return (
              <div
                key={memo.name}
                className={`rounded-xl border transition ${compact ? 'px-2.5 py-1.5' : 'px-3 py-2'}`}
                style={{
                  backgroundColor: 'rgba(255, 255, 255, 0.03)',
                  borderColor: memo.pinned
                    ? hexToRgba(resolvedTheme.accentColor, 0.35)
                    : subtleBorder,
                }}
              >
                <div className="mb-1 flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-1.5">
                    {memo.pinned ? (
                      <span
                        className="inline-flex items-center gap-0.5 text-[0.74em] font-semibold"
                        style={{ color: resolvedTheme.accentColor }}
                        title="Nota fijada"
                      >
                        <Star className="h-3 w-3 fill-current" />
                        ★
                      </span>
                    ) : null}
                    {memo.tags.slice(0, 3).map((tag) => (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => setSelectedTag(tag)}
                        className="rounded px-1 py-0.2 text-[0.68em] transition hover:opacity-100 opacity-80"
                        style={{
                          backgroundColor: hexToRgba(resolvedTheme.accentColor, 0.14),
                          color: resolvedTheme.accentColor,
                        }}
                      >
                        #{tag}
                      </button>
                    ))}
                  </div>
                  {memo.updatedLabel ? (
                    <span
                      className="shrink-0 text-[0.68em] tabular-nums"
                      style={{ color: resolvedTheme.mutedColor }}
                    >
                      {memo.updatedLabel}
                    </span>
                  ) : null}
                </div>

                <div className="space-y-1 text-[0.84em] leading-snug">
                  {lines.map((line, lineIdx) => {
                    const checkMatch = CHECKLIST_LINE_RE.exec(line);
                    if (checkMatch) {
                      const checked = checkMatch[2].toLowerCase() === 'x';
                      const itemText = checkMatch[3] ?? '';
                      return (
                        <button
                          key={`${memo.name}-${lineIdx}`}
                          type="button"
                          onClick={() => void handleToggleCheckbox(memo, lineIdx)}
                          className="flex w-full items-start gap-1.5 text-left transition hover:opacity-90"
                        >
                          {checked ? (
                            <CheckSquare
                              className="mt-0.5 h-3.5 w-3.5 shrink-0"
                              style={{ color: resolvedTheme.accentColor }}
                            />
                          ) : (
                            <Square
                              className="mt-0.5 h-3.5 w-3.5 shrink-0"
                              style={{ color: resolvedTheme.mutedColor }}
                            />
                          )}
                          <span
                            className={`break-words ${checked ? 'line-through opacity-55' : ''}`}
                            style={{ color: resolvedTheme.textColor }}
                          >
                            {itemText || '(sin texto)'}
                          </span>
                        </button>
                      );
                    }

                    if (!line.trim()) {
                      return <div key={`${memo.name}-${lineIdx}`} className="h-1" />;
                    }

                    return (
                      <p
                        key={`${memo.name}-${lineIdx}`}
                        className="break-words whitespace-pre-wrap"
                        style={{ color: resolvedTheme.textColor }}
                      >
                        {line}
                      </p>
                    );
                  })}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Quick create input bar */}
      <div className="halo-no-drag mt-2 flex shrink-0 items-center gap-1.5">
        <input
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              void handleCreateMemo();
            }
          }}
          placeholder="Nueva nota privada (#etiqueta, - [ ] tarea)..."
          disabled={submitting}
          className="min-w-0 flex-1 rounded-lg border bg-black/25 px-2.5 py-1.5 text-[0.8em] placeholder:opacity-55 focus:outline-none"
          style={{
            borderColor: subtleBorder,
            color: resolvedTheme.textColor,
          }}
        />
        <button
          type="button"
          onClick={() => void handleCreateMemo()}
          disabled={submitting || !draft.trim()}
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg transition disabled:opacity-40 hover:brightness-110"
          style={{
            backgroundColor: hexToRgba(resolvedTheme.accentColor, 0.22),
            color: resolvedTheme.accentColor,
          }}
          title="Crear nota privada (Enter)"
        >
          <Send className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Subtle status footer */}
      <div
        className="halo-no-drag mt-1.5 flex shrink-0 items-center justify-between gap-2 text-[0.7em]"
        style={{ color: resolvedTheme.mutedColor }}
      >
        <div className="flex min-w-0 items-center gap-1.5">
          <span
            className="h-2 w-2 shrink-0 rounded-full"
            style={{ backgroundColor: statusMeta.dot }}
          />
          <span className="truncate">{actionError ?? statusMeta.label}</span>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {syncState === 'missing-token' ? (
            <button
              type="button"
              onClick={() => openStudio(instance.instanceId)}
              className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[0.95em] font-medium transition hover:bg-white/10"
              style={{ color: resolvedTheme.accentColor }}
              title="Configurar token en Widget Studio"
            >
              <KeyRound className="h-3 w-3" />
              Token
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => void refreshMemos()}
            disabled={loading}
            className="inline-flex items-center justify-center rounded p-1 transition hover:bg-white/10"
            style={{ color: resolvedTheme.mutedColor }}
            title="Actualizar notas"
          >
            <RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>
    </div>
  );
}

const memosDefinition: WidgetDefinition = {
  id: 'memos',
  name: 'Notas Memos',
  description: 'Notas rápidas, checklists interactivas y filtros #tag con caché offline',
  icon: 'StickyNote',
  category: 'productividad',
  defaultSize: { w: 8, h: 4 },
  minSize: { w: 4, h: 3 },
  maxSize: { w: 24, h: 12 },
  settingsSchema: [
    {
      key: 'baseUrl',
      label: 'URL principal (HTTPS)',
      type: 'url',
      defaultValue: DEFAULT_BASE_URL,
      placeholder: DEFAULT_BASE_URL,
    },
    {
      key: 'fallbackUrl',
      label: 'URL respaldo LAN',
      type: 'url',
      defaultValue: DEFAULT_FALLBACK_URL,
      placeholder: DEFAULT_FALLBACK_URL,
    },
    {
      key: 'apiVersion',
      label: 'Versión de API Memos',
      type: 'select',
      defaultValue: 'auto',
      options: [
        { label: 'Auto-detectar v26.11+ / v1', value: 'auto' },
        { label: '/api/memos (v26.11+)', value: 'v2' },
        { label: '/api/v1/memos', value: 'v1' },
      ],
    },
    {
      key: 'refreshSeconds',
      label: 'Intervalo de actualización (segundos)',
      type: 'number',
      defaultValue: 45,
      min: 15,
      max: 300,
    },
    {
      key: 'accessToken',
      label: 'Access Token de Memos',
      type: 'text',
      defaultValue: '',
      secret: true,
      placeholder: 'Pega tu token de Memos',
      description: 'Se guarda cifrado/aislado localmente y nunca se exporta.',
    },
  ],
  component: MemosWidget,
};

export default memosDefinition;
