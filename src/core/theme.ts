import type { ThemePreset, ThemeTokens, WidgetStyleOverride, WidgetVisibilityOptions } from './types.ts';

export const DEFAULT_VISIBILITY: WidgetVisibilityOptions = {
  showHeader: true,
  showBorder: true,
  showShadow: true,
  showFooter: false,
  compactMode: false,
};

export const DEFAULT_THEME_TOKENS: ThemeTokens = {
  backgroundColor: '#12161c',
  opacity: 0.72,
  blur: 14,
  borderRadius: 16,
  borderColor: '#ffffff',
  borderOpacity: 0.08,
  borderWidth: 1,
  textColor: '#E2E8F0',
  mutedColor: '#94A3B8',
  accentColor: '#38BDF8',
  fontFamily: '"Segoe UI Variable", "Segoe UI", Inter, system-ui, sans-serif',
  fontSizeScale: 1,
  padding: 14,
  visibility: { ...DEFAULT_VISIBILITY },
};

export const BUILT_IN_PRESETS: ThemePreset[] = [
  {
    id: 'halo-dark',
    name: 'Halo Dark',
    builtIn: true,
    tokens: {
      ...DEFAULT_THEME_TOKENS,
      visibility: { ...DEFAULT_VISIBILITY },
    },
  },
  {
    id: 'xeneon-cyan',
    name: 'Xeneon Cyan',
    builtIn: true,
    tokens: {
      backgroundColor: '#091521',
      opacity: 0.78,
      blur: 16,
      borderRadius: 14,
      borderColor: '#22D3EE',
      borderOpacity: 0.24,
      borderWidth: 1,
      textColor: '#ECFEFF',
      mutedColor: '#7DD3FC',
      accentColor: '#06B6D4',
      fontFamily: '"Segoe UI Variable", "Segoe UI", Inter, system-ui, sans-serif',
      fontSizeScale: 1,
      padding: 14,
      visibility: { ...DEFAULT_VISIBILITY },
    },
  },
  {
    id: 'obsidian-minimal',
    name: 'Obsidian Minimal',
    builtIn: true,
    tokens: {
      backgroundColor: '#0B0D11',
      opacity: 0.88,
      blur: 10,
      borderRadius: 12,
      borderColor: '#CBD5E1',
      borderOpacity: 0.14,
      borderWidth: 1,
      textColor: '#F8FAFC',
      mutedColor: '#64748B',
      accentColor: '#A78BFA',
      fontFamily: '"Segoe UI Variable", "Segoe UI", Inter, system-ui, sans-serif',
      fontSizeScale: 1,
      padding: 14,
      visibility: { ...DEFAULT_VISIBILITY },
    },
  },
  {
    id: 'nord-glass',
    name: 'Nord Glass',
    builtIn: true,
    tokens: {
      backgroundColor: '#2E3440',
      opacity: 0.74,
      blur: 18,
      borderRadius: 16,
      borderColor: '#88C0D0',
      borderOpacity: 0.2,
      borderWidth: 1,
      textColor: '#ECEFF4',
      mutedColor: '#D8DEE9',
      accentColor: '#88C0D0',
      fontFamily: '"Segoe UI Variable", "Segoe UI", Inter, system-ui, sans-serif',
      fontSizeScale: 1,
      padding: 14,
      visibility: { ...DEFAULT_VISIBILITY },
    },
  },
  {
    id: 'amoled-pure',
    name: 'AMOLED Pure',
    builtIn: true,
    tokens: {
      backgroundColor: '#000000',
      opacity: 0.88,
      blur: 8,
      borderRadius: 14,
      borderColor: '#FFFFFF',
      borderOpacity: 0.12,
      borderWidth: 1,
      textColor: '#FFFFFF',
      mutedColor: '#9CA3AF',
      accentColor: '#38BDF8',
      fontFamily: '"Segoe UI Variable", "Segoe UI", Inter, system-ui, sans-serif',
      fontSizeScale: 1,
      padding: 14,
      visibility: { ...DEFAULT_VISIBILITY },
    },
  },
];

export const FONT_FAMILY_OPTIONS: { label: string; value: string }[] = [
  {
    label: 'Segoe UI Variable (Windows 11)',
    value: '"Segoe UI Variable", "Segoe UI", Inter, system-ui, sans-serif',
  },
  {
    label: 'Inter / Sistema',
    value: 'Inter, system-ui, -apple-system, sans-serif',
  },
  {
    label: 'JetBrains Mono / Consola',
    value: '"JetBrains Mono", "Cascadia Code", Consolas, monospace',
  },
  {
    label: 'SF Pro / Geométrica',
    value: '"Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif',
  },
];

export function resolveWidgetTheme(
  globalTheme: ThemeTokens,
  override?: WidgetStyleOverride
): ThemeTokens {
  if (!override) {
    return {
      ...globalTheme,
      visibility: { ...globalTheme.visibility },
    };
  }
  const { visibility: visOverride, ...rest } = override;
  const cleanRest = Object.fromEntries(
    Object.entries(rest).filter(([, value]) => value !== undefined)
  ) as Partial<Omit<ThemeTokens, 'visibility'>>;

  return {
    ...globalTheme,
    ...cleanRest,
    visibility: {
      ...globalTheme.visibility,
      ...(visOverride ?? {}),
    },
  };
}

export function hexToRgba(hex: string, alpha: number): string {
  const clampedAlpha = Math.max(0, Math.min(1, Number.isFinite(alpha) ? alpha : 1));
  const cleaned = hex.trim().replace(/^#/, '');
  let r = 18;
  let g = 22;
  let b = 28;

  if (/^[0-9a-fA-F]{3}$/.test(cleaned)) {
    r = parseInt(cleaned[0] + cleaned[0], 16);
    g = parseInt(cleaned[1] + cleaned[1], 16);
    b = parseInt(cleaned[2] + cleaned[2], 16);
  } else if (/^[0-9a-fA-F]{6}$/.test(cleaned)) {
    r = parseInt(cleaned.slice(0, 2), 16);
    g = parseInt(cleaned.slice(2, 4), 16);
    b = parseInt(cleaned.slice(4, 6), 16);
  } else if (/^[0-9a-fA-F]{8}$/.test(cleaned)) {
    r = parseInt(cleaned.slice(0, 2), 16);
    g = parseInt(cleaned.slice(2, 4), 16);
    b = parseInt(cleaned.slice(4, 6), 16);
  }

  return `rgba(${r}, ${g}, ${b}, ${clampedAlpha})`;
}

/**
 * Scopes user CSS to a single widget instance selector `[data-widget-instance="<id>"]`.
 * Replaces `:scope` with the instance selector and prefixes top-level rules cleanly.
 */
export function buildScopedCss(instanceId: string, customCss?: string): string {
  const raw = customCss?.trim();
  if (!raw) return '';

  const safeId = instanceId.replace(/[^a-zA-Z0-9_-]/g, '');
  const scopeSelector = `[data-widget-instance="${safeId}"]`;

  // Replace :scope references first
  const withScopeReplaced = raw.replace(/:scope\b/g, scopeSelector);

  // If the author wrote bare declarations without braces (e.g. `background: red;`), wrap them.
  if (!withScopeReplaced.includes('{')) {
    return `${scopeSelector} {\n${withScopeReplaced}\n}`;
  }

  // Parse blocks at brace depth 0 so selectors are prefixed with scopeSelector.
  let output = '';
  let i = 0;
  const len = withScopeReplaced.length;

  while (i < len) {
    // Skip whitespace/comments
    while (i < len && /\s/.test(withScopeReplaced[i])) {
      output += withScopeReplaced[i];
      i++;
    }
    if (i >= len) break;

    if (withScopeReplaced.slice(i, i + 2) === '/*') {
      const endComment = withScopeReplaced.indexOf('*/', i + 2);
      if (endComment === -1) break;
      output += withScopeReplaced.slice(i, endComment + 2);
      i = endComment + 2;
      continue;
    }

    const braceOpen = withScopeReplaced.indexOf('{', i);
    if (braceOpen === -1) break;

    const header = withScopeReplaced.slice(i, braceOpen).trim();
    let depth = 1;
    let j = braceOpen + 1;
    while (j < len && depth > 0) {
      if (withScopeReplaced[j] === '{') depth++;
      else if (withScopeReplaced[j] === '}') depth--;
      j++;
    }
    const body = withScopeReplaced.slice(braceOpen + 1, j - 1);

    if (header.startsWith('@keyframes') || header.startsWith('@-webkit-keyframes')) {
      output += `${header} {${body}}`;
    } else if (header.startsWith('@')) {
      // @media / @supports: recursively scope inner rules
      output += `${header} {\n${buildScopedCss(safeId, body)}\n}`;
    } else {
      const scopedSelectors = header
        .split(',')
        .map((sel) => {
          const trimmed = sel.trim();
          if (!trimmed) return '';
          if (trimmed.includes(scopeSelector)) return trimmed;
          return `${scopeSelector} ${trimmed}`;
        })
        .filter(Boolean)
        .join(', ');
      output += `${scopedSelectors} {${body}}`;
    }

    i = j;
  }

  return output;
}
