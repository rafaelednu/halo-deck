import type { RulesDocument } from '../core/rulesEngine.ts';
import type { ThemeTokens } from '../core/types.ts';
import {
  getAllowedNetworkHosts,
  resolvePackAssetPath,
} from './security.ts';
import type { ExternalThemeTokens, ExternalWidgetPack } from './types.ts';

const externalPackRegistry = new Map<string, ExternalWidgetPack>();

export function registerLoadedPackCache(pack: ExternalWidgetPack): void {
  externalPackRegistry.set(pack.manifest.id, pack);
}

export function unregisterLoadedPackCache(widgetId: string): void {
  externalPackRegistry.delete(widgetId);
}

export function getLoadedPackFromCache(widgetId: string): ExternalWidgetPack | undefined {
  return externalPackRegistry.get(widgetId);
}

export function createBridgeToken(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `halo-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function toExternalTheme(theme: ThemeTokens): ExternalThemeTokens {
  return {
    backgroundColor: theme.backgroundColor,
    opacity: theme.opacity,
    blur: theme.blur,
    borderRadius: theme.borderRadius,
    borderColor: theme.borderColor,
    borderOpacity: theme.borderOpacity,
    borderWidth: theme.borderWidth,
    textColor: theme.textColor,
    mutedColor: theme.mutedColor,
    accentColor: theme.accentColor,
    fontFamily: theme.fontFamily,
    fontSizeScale: theme.fontSizeScale,
    padding: theme.padding,
    compactMode: theme.visibility.compactMode,
    visibility: { ...theme.visibility },
  };
}

function escapeScriptClose(source: string): string {
  return source.replace(/<\/script/gi, '<\\/script');
}

function escapeStyleClose(source: string): string {
  return source.replace(/<\/style/gi, '<\\/style');
}

function safeJsonForInlineScript(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

function inlineCssAssetUrls(
  cssText: string,
  cssFilePath: string,
  assets: Record<string, string>
): string {
  return cssText.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/gi, (full, _q, ref) => {
    const resolved = resolvePackAssetPath(cssFilePath, ref);
    if (!resolved) return full;
    const asset = assets[resolved];
    if (!asset) return full;
    if (asset.startsWith('data:')) {
      return `url("${asset}")`;
    }
    if (resolved.toLowerCase().endsWith('.svg')) {
      return `url("data:image/svg+xml;charset=utf-8,${encodeURIComponent(asset)}")`;
    }
    return full;
  });
}

function buildBridgeBootstrapScript(
  bridgeToken: string,
  instanceId: string,
  widgetId: string,
  initialSettings: Record<string, unknown>,
  initialTheme: ExternalThemeTokens,
  initialRules: RulesDocument | null,
  permissions: { network: string[]; system: string[] }
): string {
  const payload = safeJsonForInlineScript({
    bridgeToken,
    instanceId,
    widgetId,
    settings: initialSettings,
    theme: initialTheme,
    rules: initialRules,
    permissions,
  });

  return `<script>
(function() {
  var BOOT = ${payload};
  var TOKEN = BOOT.bridgeToken;
  var currentSettings = BOOT.settings || {};
  var currentTheme = BOOT.theme || {};
  var currentRules = BOOT.rules || { version: 1, rules: [] };
  var settingsListeners = [];
  var themeListeners = [];
  var updateListeners = [];
  var metricsListeners = [];
  var pending = Object.create(null);
  var seq = 0;

  function emitUpdate() {
    var snapshot = {
      settings: Object.assign({}, currentSettings),
      theme: Object.assign({}, currentTheme),
      rules: currentRules
    };
    updateListeners.slice().forEach(function(fn) {
      try { fn(snapshot); } catch (e) {}
    });
  }

  function applyThemeVars(theme) {
    if (!theme) return;
    var root = document.documentElement;
    if (theme.accentColor) root.style.setProperty('--halo-accent', theme.accentColor);
    if (theme.textColor) root.style.setProperty('--halo-text', theme.textColor);
    if (theme.mutedColor) root.style.setProperty('--halo-muted', theme.mutedColor);
    if (theme.backgroundColor) root.style.setProperty('--halo-bg', theme.backgroundColor);
    if (typeof theme.borderRadius === 'number') root.style.setProperty('--halo-radius', theme.borderRadius + 'px');
    if (typeof theme.fontSizeScale === 'number') {
      root.style.setProperty('--halo-scale', String(theme.fontSizeScale));
      root.style.fontSize = (Math.round(14 * theme.fontSizeScale * 100) / 100) + 'px';
    }
    if (theme.fontFamily) root.style.setProperty('--halo-font', theme.fontFamily);
    root.dataset.haloCompact = theme.compactMode ? 'true' : 'false';
  }

  applyThemeVars(currentTheme);

  function rpc(type, payload) {
    return new Promise(function(resolve, reject) {
      var id = 'req-' + (++seq);
      pending[id] = { resolve: resolve, reject: reject };
      window.parent.postMessage({
        __haloBridge: TOKEN,
        type: type,
        requestId: id,
        payload: payload
      }, '*');
    });
  }

  window.addEventListener('message', function(ev) {
    var msg = ev.data;
    if (!msg || msg.__haloBridge !== TOKEN) return;

    if (msg.type === 'halo:rpc-result' && msg.requestId && pending[msg.requestId]) {
      var entry = pending[msg.requestId];
      delete pending[msg.requestId];
      if (msg.error) {
        entry.reject(new Error(String(msg.error)));
      } else {
        entry.resolve(msg.result);
      }
      return;
    }

    if (msg.type === 'halo:settings-update') {
      currentSettings = msg.settings || {};
      settingsListeners.slice().forEach(function(fn) {
        try { fn(currentSettings); } catch (e) {}
      });
      emitUpdate();
      return;
    }

    if (msg.type === 'halo:theme-update') {
      currentTheme = msg.theme || {};
      applyThemeVars(currentTheme);
      themeListeners.slice().forEach(function(fn) {
        try { fn(currentTheme); } catch (e) {}
      });
      emitUpdate();
      return;
    }

    if (msg.type === 'halo:rules-update') {
      currentRules = msg.rules || { version: 1, rules: [] };
      emitUpdate();
      return;
    }

    if (msg.type === 'halo:metrics') {
      metricsListeners.slice().forEach(function(fn) {
        try { fn(msg.metrics); } catch (e) {}
      });
    }
  });

  var haloApi = {
    instanceId: BOOT.instanceId,
    widgetId: BOOT.widgetId,
    permissions: BOOT.permissions,
    get theme() {
      return currentTheme;
    },
    getSettings: function() {
      return Promise.resolve(Object.assign({}, currentSettings));
    },
    getConfig: function() {
      return Promise.resolve({
        instanceId: BOOT.instanceId,
        widgetId: BOOT.widgetId,
        settings: Object.assign({}, currentSettings),
        theme: Object.assign({}, currentTheme),
        rules: currentRules
      });
    },
    getRules: function() {
      return Promise.resolve(currentRules);
    },
    onUpdate: function(cb) {
      if (typeof cb !== 'function') return function() {};
      updateListeners.push(cb);
      return function() {
        var idx = updateListeners.indexOf(cb);
        if (idx >= 0) updateListeners.splice(idx, 1);
      };
    },
    onSettingsChange: function(cb) {
      if (typeof cb !== 'function') return function() {};
      settingsListeners.push(cb);
      return function() {
        var idx = settingsListeners.indexOf(cb);
        if (idx >= 0) settingsListeners.splice(idx, 1);
      };
    },
    onThemeChange: function(cb) {
      if (typeof cb !== 'function') return function() {};
      themeListeners.push(cb);
      return function() {
        var idx = themeListeners.indexOf(cb);
        if (idx >= 0) themeListeners.splice(idx, 1);
      };
    },
    fetch: function(url, init) {
      return rpc('halo:fetch', {
        url: String(url || ''),
        init: init ? {
          method: init.method,
          headers: init.headers,
          body: init.body
        } : undefined
      }).then(function(res) {
        var headerMap = res.headers || {};
        return {
          ok: Boolean(res.ok),
          status: res.status,
          statusText: res.statusText || '',
          url: res.url || String(url || ''),
          headers: {
            get: function(name) {
              var key = String(name || '').toLowerCase();
              for (var k in headerMap) {
                if (k.toLowerCase() === key) return headerMap[k];
              }
              return null;
            }
          },
          text: function() { return Promise.resolve(res.bodyText || ''); },
          json: function() { return Promise.resolve(JSON.parse(res.bodyText || 'null')); }
        };
      });
    },
    system: {
      onMetrics: function(cb) {
        if (typeof cb !== 'function') return function() {};
        var wasEmpty = metricsListeners.length === 0;
        metricsListeners.push(cb);
        if (wasEmpty) {
          rpc('halo:metrics-subscribe', {}).catch(function(err) {
            console.warn('[Halo SDK]', err && err.message ? err.message : err);
          });
        }
        return function() {
          var idx = metricsListeners.indexOf(cb);
          if (idx >= 0) metricsListeners.splice(idx, 1);
          if (metricsListeners.length === 0) {
            rpc('halo:metrics-unsubscribe', {}).catch(function() {});
          }
        };
      }
    },
    media: {
      getSession: function() {
        return rpc('halo:media-get', {});
      },
      control: function(action) {
        return rpc('halo:media-control', { action: action });
      }
    },
    storage: {
      get: function(key) {
        return rpc('halo:storage-get', { key: String(key || '') });
      },
      set: function(key, val) {
        return rpc('halo:storage-set', { key: String(key || ''), value: val });
      }
    }
  };

  Object.defineProperty(window, 'halo', {
    value: haloApi,
    writable: false,
    configurable: false
  });
})();
</script>`;
}

export function buildWidgetSrcDoc(
  pack: ExternalWidgetPack,
  bridgeToken: string,
  instanceId: string,
  initialSettings: Record<string, unknown>,
  initialTheme: ExternalThemeTokens,
  initialRules: RulesDocument | null = null
): string {
  const entryPath = pack.manifest.entry || 'index.html';
  const assets = pack.assets ?? {};
  let html = pack.entryHtml || '<!doctype html><html><head></head><body></body></html>';

  // Inline local <link rel="stylesheet" href="...">
  html = html.replace(
    /<link\b([^>]*?)href\s*=\s*(?:"([^"]*)"|'([^']*)')([^>]*)>/gi,
    (full, before, dbl, sgl, after) => {
      const attrs = `${before} ${after}`;
      if (!/rel\s*=\s*(?:"stylesheet"|'stylesheet'|stylesheet)/i.test(attrs)) {
        return full;
      }
      const href = dbl ?? sgl ?? '';
      const resolved = resolvePackAssetPath(entryPath, href);
      if (!resolved || !(resolved in assets)) return full;
      const inlinedCss = inlineCssAssetUrls(assets[resolved], resolved, assets);
      return `<style data-halo-asset="${resolved}">\n${escapeStyleClose(inlinedCss)}\n</style>`;
    }
  );

  // Inline local <script src="..."></script>
  html = html.replace(
    /<script\b([^>]*?)src\s*=\s*(?:"([^"]*)"|'([^']*)')([^>]*)>\s*<\/script>/gi,
    (full, _before, dbl, sgl) => {
      const src = dbl ?? sgl ?? '';
      const resolved = resolvePackAssetPath(entryPath, src);
      if (!resolved || !(resolved in assets)) return full;
      return `<script data-halo-asset="${resolved}">\n${escapeScriptClose(assets[resolved])}\n</script>`;
    }
  );

  // Inline local <img src="...">
  html = html.replace(
    /<img\b([^>]*?)src\s*=\s*(?:"([^"]*)"|'([^']*)')([^>]*)>/gi,
    (full, before, dbl, sgl, after) => {
      const src = dbl ?? sgl ?? '';
      const resolved = resolvePackAssetPath(entryPath, src);
      if (!resolved || !(resolved in assets)) return full;
      const asset = assets[resolved];
      const dataUrl = asset.startsWith('data:')
        ? asset
        : resolved.toLowerCase().endsWith('.svg')
          ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(asset)}`
          : null;
      if (!dataUrl) return full;
      return `<img${before}src="${dataUrl}"${after}>`;
    }
  );

  const cspMeta =
    `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; connect-src 'none';">`;

  const baseStyle = `<style id="halo-sdk-base">
:root {
  color-scheme: dark;
  --halo-accent: ${initialTheme.accentColor};
  --halo-text: ${initialTheme.textColor};
  --halo-muted: ${initialTheme.mutedColor};
  --halo-bg: ${initialTheme.backgroundColor};
  --halo-radius: ${initialTheme.borderRadius}px;
  --halo-scale: ${initialTheme.fontSizeScale};
  --halo-font: ${initialTheme.fontFamily};
}
* { box-sizing: border-box; }
html, body {
  margin: 0;
  padding: 0;
  width: 100%;
  height: 100%;
  overflow: hidden;
  background: transparent;
  color: var(--halo-text);
  font-family: var(--halo-font);
}
</style>`;

  const bridgeScript = buildBridgeBootstrapScript(
    bridgeToken,
    instanceId,
    pack.manifest.id,
    initialSettings,
    initialTheme,
    initialRules ?? pack.rules ?? null,
    {
      network: getAllowedNetworkHosts(pack.manifest),
      system: pack.manifest.permissions?.system ?? [],
    }
  );

  const headInjection = `${cspMeta}\n${baseStyle}\n${bridgeScript}`;

  if (/<head[^>]*>/i.test(html)) {
    return html.replace(/<head([^>]*)>/i, `<head$1>\n${headInjection}\n`);
  }
  if (/<html[^>]*>/i.test(html)) {
    return html.replace(/<html([^>]*)>/i, `<html$1>\n<head>\n${headInjection}\n</head>`);
  }
  return `<!doctype html><html><head>${headInjection}</head><body>${html}</body></html>`;
}
