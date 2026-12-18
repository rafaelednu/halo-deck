import { useMemo, useState } from 'react';
import { ExternalLink, Globe, RotateCw } from 'lucide-react';
import { platform } from '../../core/platform.ts';
import { hexToRgba } from '../../core/theme.ts';
import type { WidgetComponentProps, WidgetDefinition } from '../../core/types.ts';

const DEFAULT_EMBED_URL = 'https://servidores.rafaelednu.duckdns.org';
const DEFAULT_EMBED_TITLE = 'Panel Web';

function normalizeHttpUrl(raw: unknown): string | null {
  const val = typeof raw === 'string' ? raw.trim() : '';
  if (!val) return null;
  try {
    const parsed = new URL(val);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

function WebEmbedWidget({ instance, resolvedTheme }: WidgetComponentProps) {
  const rawUrl =
    typeof instance.settings.url === 'string' && instance.settings.url.trim()
      ? instance.settings.url.trim()
      : DEFAULT_EMBED_URL;
  const title =
    typeof instance.settings.title === 'string' && instance.settings.title.trim()
      ? instance.settings.title.trim()
      : DEFAULT_EMBED_TITLE;

  const validUrl = useMemo(() => normalizeHttpUrl(rawUrl), [rawUrl]);
  const [reloadTick, setReloadTick] = useState(0);

  const compact = resolvedTheme.visibility.compactMode;
  const subtleBorder = hexToRgba(resolvedTheme.borderColor, Math.max(0.08, resolvedTheme.borderOpacity));

  const hostLabel = useMemo(() => {
    if (!validUrl) return 'URL inválida';
    try {
      return new URL(validUrl).hostname;
    } catch {
      return validUrl;
    }
  }, [validUrl]);

  return (
    <div className="flex h-full w-full min-h-0 flex-col">
      {/* Subtle top bar */}
      <div
        className={`halo-no-drag flex shrink-0 items-center justify-between gap-2 rounded-t-xl border border-b-0 px-2.5 ${
          compact ? 'py-1' : 'py-1.5'
        }`}
        style={{
          backgroundColor: 'rgba(255, 255, 255, 0.04)',
          borderColor: subtleBorder,
        }}
      >
        <div className="flex min-w-0 items-center gap-1.5">
          <Globe className="h-3.5 w-3.5 shrink-0" style={{ color: resolvedTheme.accentColor }} />
          <span
            className="truncate text-[0.78em] font-semibold"
            style={{ color: resolvedTheme.textColor }}
          >
            {title}
          </span>
          <span
            className="hidden truncate text-[0.7em] sm:inline"
            style={{ color: resolvedTheme.mutedColor }}
          >
            · {hostLabel}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            disabled={!validUrl}
            onClick={() => setReloadTick((n) => n + 1)}
            className="inline-flex items-center justify-center rounded-md p-1 transition hover:bg-white/10 disabled:opacity-40"
            style={{ color: resolvedTheme.mutedColor }}
            title="Recargar vista"
          >
            <RotateCw className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={!validUrl}
            onClick={() => {
              if (validUrl) void platform.launchTarget(validUrl);
            }}
            className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[0.72em] font-medium transition hover:bg-white/10 disabled:opacity-40"
            style={{
              backgroundColor: hexToRgba(resolvedTheme.accentColor, 0.14),
              color: resolvedTheme.accentColor,
            }}
            title="Abrir en navegador externo"
          >
            <ExternalLink className="h-3 w-3" />
            Abrir externo
          </button>
        </div>
      </div>

      {/* Responsive iframe container */}
      <div
        className="halo-no-drag min-h-0 flex-1 overflow-hidden rounded-b-xl border bg-black/25"
        style={{ borderColor: subtleBorder }}
      >
        {validUrl ? (
          <iframe
            key={`${validUrl}-${reloadTick}`}
            src={validUrl}
            title={title}
            className="h-full w-full border-0"
            loading="lazy"
            referrerPolicy="no-referrer"
          />
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-2 p-4 text-center">
            <Globe className="h-6 w-6 opacity-50" style={{ color: resolvedTheme.mutedColor }} />
            <p className="text-[0.82em]" style={{ color: resolvedTheme.mutedColor }}>
              Configura una URL válida (http:// o https://) en los ajustes del widget.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

const webEmbedDefinition: WidgetDefinition = {
  id: 'web-embed',
  name: 'Panel Web Embebido',
  description: 'Incrusta cualquier panel web o servicio en un iframe con recarga rápida',
  icon: 'Globe',
  category: 'utilidades',
  defaultSize: { w: 8, h: 5 },
  minSize: { w: 4, h: 3 },
  maxSize: { w: 24, h: 12 },
  settingsSchema: [
    {
      key: 'url',
      label: 'URL del panel',
      type: 'url',
      defaultValue: DEFAULT_EMBED_URL,
      placeholder: DEFAULT_EMBED_URL,
    },
    {
      key: 'title',
      label: 'Título de la barra',
      type: 'text',
      defaultValue: DEFAULT_EMBED_TITLE,
      placeholder: DEFAULT_EMBED_TITLE,
    },
  ],
  component: WebEmbedWidget,
};

export default webEmbedDefinition;
