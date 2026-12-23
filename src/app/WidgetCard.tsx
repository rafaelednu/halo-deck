import { useMemo } from 'react';
import { Copy, ExternalLink, GripHorizontal, Sliders, Trash2 } from 'lucide-react';
import { getWidgetDefinition } from '../core/registry.ts';
import { platform } from '../core/platform.ts';
import { useHaloStore } from '../core/store.ts';
import { buildScopedCss, hexToRgba, resolveWidgetTheme } from '../core/theme.ts';
import type { ThemeTokens, WidgetInstance } from '../core/types.ts';

interface WidgetCardProps {
  instance: WidgetInstance;
  globalTheme: ThemeTokens;
  isEditMode: boolean;
  isPoppedOut?: boolean;
  showEditOverlay?: boolean;
  onSelectInStudio?: (instanceId: string) => void;
}

export function WidgetCard({
  instance,
  globalTheme,
  isEditMode,
  isPoppedOut = false,
  showEditOverlay = true,
  onSelectInStudio,
}: WidgetCardProps) {
  const updateWidgetSettings = useHaloStore((s) => s.updateWidgetSettings);
  const duplicateWidget = useHaloStore((s) => s.duplicateWidget);
  const removeWidget = useHaloStore((s) => s.removeWidget);
  const popOutWidget = useHaloStore((s) => s.popOutWidget);
  const secretsCache = useHaloStore((s) => s.secretsCache);
  const setSecretValue = useHaloStore((s) => s.setSecretValue);

  const definition = getWidgetDefinition(instance.widgetId);
  const resolvedTheme = useMemo(
    () => resolveWidgetTheme(globalTheme, instance.styleOverride),
    [globalTheme, instance.styleOverride]
  );

  const scopedCss = useMemo(
    () => buildScopedCss(instance.instanceId, instance.customCss),
    [instance.instanceId, instance.customCss]
  );

  const openStudio = (targetId?: string) => {
    const id = targetId ?? instance.instanceId;
    if (onSelectInStudio) {
      onSelectInStudio(id);
      return;
    }
    void platform.windows.openStudio(id);
  };

  const paddingPx = resolvedTheme.visibility.compactMode
    ? Math.max(6, Math.round(resolvedTheme.padding * 0.65))
    : resolvedTheme.padding;

  const cardStyle: React.CSSProperties & Record<`--${string}`, string> = {
    backgroundColor: hexToRgba(resolvedTheme.backgroundColor, resolvedTheme.opacity),
    backdropFilter: resolvedTheme.blur > 0 ? `blur(${resolvedTheme.blur}px)` : 'none',
    WebkitBackdropFilter: resolvedTheme.blur > 0 ? `blur(${resolvedTheme.blur}px)` : 'none',
    borderRadius: `${resolvedTheme.borderRadius}px`,
    border:
      resolvedTheme.visibility.showBorder && resolvedTheme.borderWidth > 0
        ? `${resolvedTheme.borderWidth}px solid ${hexToRgba(
            resolvedTheme.borderColor,
            resolvedTheme.borderOpacity
          )}`
        : '1px solid transparent',
    boxShadow: resolvedTheme.visibility.showShadow
      ? '0 14px 36px rgba(0, 0, 0, 0.36), inset 0 1px 0 rgba(255, 255, 255, 0.06)'
      : 'none',
    color: resolvedTheme.textColor,
    fontFamily: resolvedTheme.fontFamily,
    fontSize: `${Math.round(14 * resolvedTheme.fontSizeScale * 100) / 100}px`,
    padding: `${paddingPx}px`,
    '--halo-accent': resolvedTheme.accentColor,
    '--halo-text': resolvedTheme.textColor,
    '--halo-muted': resolvedTheme.mutedColor,
    '--halo-bg': resolvedTheme.backgroundColor,
    '--halo-radius': `${resolvedTheme.borderRadius}px`,
    '--halo-scale': String(resolvedTheme.fontSizeScale),
  };

  const displayTitle = instance.title || definition?.name || instance.widgetId;
  const WidgetComponent = definition?.component;

  return (
    <div
      data-widget-instance={instance.instanceId}
      data-widget-type={instance.widgetId}
      style={cardStyle}
      className={`group relative flex h-full w-full flex-col overflow-hidden transition-shadow duration-200 ${
        isEditMode && showEditOverlay ? 'ring-1 ring-sky-400/35 hover:ring-sky-400/75' : ''
      }`}
    >
      {scopedCss ? <style data-halo-custom-css={instance.instanceId}>{scopedCss}</style> : null}

      {/* Edit mode floating controls */}
      {isEditMode && showEditOverlay ? (
        <div className="halo-no-drag absolute right-2 top-2 z-30 flex items-center gap-1 rounded-full border border-white/15 bg-slate-950/85 px-1.5 py-1 shadow-lg backdrop-blur-md">
          <span
            className="halo-drag-handle flex cursor-grab items-center justify-center rounded-full p-1 text-slate-300 hover:bg-white/10 hover:text-sky-300 active:cursor-grabbing"
            title="Arrastrar widget"
          >
            <GripHorizontal className="h-3.5 w-3.5" />
          </span>
          <button
            type="button"
            onClick={() => openStudio(instance.instanceId)}
            className="rounded-full p-1 text-slate-300 transition hover:bg-white/10 hover:text-sky-300"
            title="Configurar en Widget Studio"
          >
            <Sliders className="h-3.5 w-3.5" />
          </button>
          {!isPoppedOut ? (
            <button
              type="button"
              onClick={() => void popOutWidget(instance.instanceId)}
              className="rounded-full p-1 text-slate-300 transition hover:bg-white/10 hover:text-cyan-300"
              title="Desprender al escritorio"
            >
              <ExternalLink className="h-3.5 w-3.5" />
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => duplicateWidget(instance.instanceId)}
            className="rounded-full p-1 text-slate-300 transition hover:bg-white/10 hover:text-emerald-300"
            title="Duplicar widget"
          >
            <Copy className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => removeWidget(instance.instanceId)}
            className="rounded-full p-1 text-slate-300 transition hover:bg-rose-500/20 hover:text-rose-300"
            title="Eliminar widget"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : null}

      {/* Widget Header */}
      {resolvedTheme.visibility.showHeader ? (
        <div
          className={`flex shrink-0 items-center justify-between gap-2 ${
            resolvedTheme.visibility.compactMode ? 'mb-1.5' : 'mb-2.5'
          } ${isEditMode ? 'halo-drag-handle cursor-grab active:cursor-grabbing' : ''}`}
        >
          <div className="flex min-w-0 items-center gap-2">
            <span
              className="h-2 w-2 shrink-0 rounded-full"
              style={{ backgroundColor: resolvedTheme.accentColor }}
            />
            <span
              className="truncate text-[0.78em] font-semibold uppercase tracking-wider"
              style={{ color: resolvedTheme.mutedColor }}
            >
              {displayTitle}
            </span>
          </div>
          {!isEditMode && !isPoppedOut && showEditOverlay ? (
            <button
              type="button"
              onClick={() => openStudio(instance.instanceId)}
              className="halo-no-drag rounded-md p-1 opacity-0 transition group-hover:opacity-70 hover:!opacity-100 hover:bg-white/10"
              style={{ color: resolvedTheme.mutedColor }}
              title="Editar en Widget Studio"
            >
              <Sliders className="h-3.5 w-3.5" />
            </button>
          ) : null}
        </div>
      ) : null}

      {/* Widget Body */}
      <div className="min-h-0 flex-1 overflow-hidden">
        {WidgetComponent ? (
          <WidgetComponent
            instance={instance}
            resolvedTheme={resolvedTheme}
            isEditMode={isEditMode}
            isPoppedOut={isPoppedOut}
            updateSettings={(patch) => updateWidgetSettings(instance.instanceId, patch)}
            getSecret={(key) => secretsCache[`${instance.instanceId}:${key}`] ?? ''}
            setSecret={(key, value) => setSecretValue(instance.instanceId, key, value)}
            openStudio={openStudio}
          />
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-white/10 bg-white/[0.02] p-3 text-center">
            <span className="text-xs font-semibold tracking-wide" style={{ color: resolvedTheme.accentColor }}>
              {displayTitle}
            </span>
            <span className="text-[11px]" style={{ color: resolvedTheme.mutedColor }}>
              Módulo <code className="rounded bg-white/10 px-1 py-0.5">{instance.widgetId}</code> pendiente de registro
            </span>
          </div>
        )}
      </div>

      {/* Optional Footer */}
      {resolvedTheme.visibility.showFooter ? (
        <div
          className="mt-2 flex shrink-0 items-center justify-between border-t pt-1.5 text-[0.72em]"
          style={{
            borderColor: hexToRgba(resolvedTheme.borderColor, resolvedTheme.borderOpacity),
            color: resolvedTheme.mutedColor,
          }}
        >
          <span>{definition?.category ?? 'widget'}</span>
          <span>{instance.monitorId}</span>
        </div>
      ) : null}
    </div>
  );
}
