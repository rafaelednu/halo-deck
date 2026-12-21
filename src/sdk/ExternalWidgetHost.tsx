import { useEffect, useMemo, useRef, useState } from 'react';
import { platform } from '../core/platform.ts';
import { parseRulesDocument } from '../core/rulesEngine.ts';
import {
  buildWidgetSrcDoc,
  createBridgeToken,
  getLoadedPackFromCache,
  toExternalTheme,
} from './hostHelpers.ts';
import {
  getAllowedNetworkHosts,
  hasSystemPermission,
  isUrlAllowedForNetwork,
  stripSecretFieldsFromSettings,
} from './security.ts';
import type { ExternalHostProps } from './types.ts';

export function ExternalWidgetHost(props: ExternalHostProps) {
  const { instance, resolvedTheme, pack: propPack } = props;
  const pack = propPack ?? getLoadedPackFromCache(instance.widgetId);

  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const metricsTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const sanitizedSettings = useMemo(
    () =>
      stripSecretFieldsFromSettings(
        instance.widgetId,
        instance.settings ?? {},
        pack?.manifest.settingsSchema
      ),
    [instance.widgetId, instance.settings, pack?.manifest.settingsSchema]
  );

  const externalTheme = useMemo(() => toExternalTheme(resolvedTheme), [resolvedTheme]);

  const resolvedRules = useMemo(() => {
    if (typeof instance.settings?.rulesJson === 'string' && instance.settings.rulesJson.trim()) {
      return parseRulesDocument(instance.settings.rulesJson).doc;
    }
    return pack?.rules ?? { version: 1, rules: [] };
  }, [instance.settings?.rulesJson, pack?.rules]);

  const [bootstrap] = useState(() => ({
    token: createBridgeToken(),
    initialSettings: sanitizedSettings,
    initialTheme: externalTheme,
    initialRules: resolvedRules,
  }));

  const srcDoc = useMemo(() => {
    if (!pack) return '';
    return buildWidgetSrcDoc(
      pack,
      bootstrap.token,
      instance.instanceId,
      bootstrap.initialSettings,
      bootstrap.initialTheme,
      bootstrap.initialRules
    );
  }, [pack, bootstrap, instance.instanceId]);

  const settingsJson = JSON.stringify(sanitizedSettings);
  const themeJson = JSON.stringify(externalTheme);
  const rulesJsonStr = JSON.stringify(resolvedRules);

  useEffect(() => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    win.postMessage(
      {
        __haloBridge: bootstrap.token,
        type: 'halo:settings-update',
        settings: JSON.parse(settingsJson),
      },
      '*'
    );
  }, [settingsJson, bootstrap.token]);

  useEffect(() => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    win.postMessage(
      {
        __haloBridge: bootstrap.token,
        type: 'halo:theme-update',
        theme: JSON.parse(themeJson),
      },
      '*'
    );
  }, [themeJson, bootstrap.token]);

  useEffect(() => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    win.postMessage(
      {
        __haloBridge: bootstrap.token,
        type: 'halo:rules-update',
        rules: JSON.parse(rulesJsonStr),
      },
      '*'
    );
  }, [rulesJsonStr, bootstrap.token]);

  useEffect(() => {
    if (!pack) return;
    const allowedHosts = getAllowedNetworkHosts(pack.manifest);
    const allowMetrics = hasSystemPermission(pack.manifest, 'metrics');
    const allowMedia = hasSystemPermission(pack.manifest, 'media');
    const token = bootstrap.token;
    const instanceId = instance.instanceId;

    const reply = (requestId: string | undefined, result?: unknown, error?: string) => {
      const win = iframeRef.current?.contentWindow;
      if (!win || !requestId) return;
      win.postMessage(
        {
          __haloBridge: token,
          type: 'halo:rpc-result',
          requestId,
          result,
          error,
        },
        '*'
      );
    };

    const stopMetricsPolling = () => {
      if (metricsTimerRef.current) {
        clearInterval(metricsTimerRef.current);
        metricsTimerRef.current = null;
      }
    };

    const pushMetrics = async () => {
      try {
        const metrics = await platform.systemMetrics();
        const win = iframeRef.current?.contentWindow;
        if (!win) return;
        win.postMessage(
          {
            __haloBridge: token,
            type: 'halo:metrics',
            metrics,
          },
          '*'
        );
      } catch {
        // Ignore transient metrics read errors
      }
    };

    const onMessage = async (event: MessageEvent) => {
      if (event.source !== iframeRef.current?.contentWindow) return;
      const msg = event.data as
        | {
            __haloBridge?: string;
            type?: string;
            requestId?: string;
            payload?: Record<string, unknown>;
          }
        | undefined;

      if (!msg || msg.__haloBridge !== token || typeof msg.type !== 'string') {
        return;
      }

      const { type, requestId, payload } = msg;

      try {
        if (type === 'halo:fetch') {
          const url = typeof payload?.url === 'string' ? payload.url : '';
          const check = isUrlAllowedForNetwork(url, allowedHosts);
          if (!check.allowed || !check.normalizedUrl) {
            reply(requestId, undefined, check.reason ?? 'Host no permitido.');
            return;
          }

          const rawInit =
            payload?.init && typeof payload.init === 'object'
              ? (payload.init as Record<string, unknown>)
              : undefined;
          const fetchInit: RequestInit = {};
          if (rawInit?.method && typeof rawInit.method === 'string') {
            fetchInit.method = rawInit.method;
          }
          if (rawInit?.headers && typeof rawInit.headers === 'object') {
            fetchInit.headers = rawInit.headers as Record<string, string>;
          }
          if (typeof rawInit?.body === 'string') {
            fetchInit.body = rawInit.body;
          }

          const response = await platform.httpFetch(check.normalizedUrl, fetchInit);
          const bodyText = await response.text();
          const headersObj: Record<string, string> = {};
          response.headers.forEach((v, k) => {
            headersObj[k] = v;
          });
          reply(requestId, {
            ok: response.ok,
            status: response.status,
            statusText: response.statusText,
            url: response.url,
            headers: headersObj,
            bodyText,
          });
          return;
        }

        if (type === 'halo:metrics-subscribe') {
          if (!allowMetrics) {
            reply(
              requestId,
              undefined,
              'Permiso "metrics" no declarado en manifest.permissions.system.'
            );
            return;
          }
          stopMetricsPolling();
          void pushMetrics();
          metricsTimerRef.current = setInterval(() => {
            void pushMetrics();
          }, 2000);
          reply(requestId, { subscribed: true });
          return;
        }

        if (type === 'halo:metrics-unsubscribe') {
          stopMetricsPolling();
          reply(requestId, { subscribed: false });
          return;
        }

        if (type === 'halo:media-get') {
          if (!allowMedia) {
            reply(
              requestId,
              undefined,
              'Permiso "media" no declarado en manifest.permissions.system.'
            );
            return;
          }
          const session = await platform.mediaSession();
          reply(requestId, session);
          return;
        }

        if (type === 'halo:media-control') {
          if (!allowMedia) {
            reply(
              requestId,
              undefined,
              'Permiso "media" no declarado en manifest.permissions.system.'
            );
            return;
          }
          const action = payload?.action;
          if (action !== 'play_pause' && action !== 'next' && action !== 'previous') {
            reply(requestId, undefined, 'Acción multimedia no válida.');
            return;
          }
          await platform.mediaControl(action);
          reply(requestId, { ok: true });
          return;
        }

        if (type === 'halo:storage-get') {
          const key = typeof payload?.key === 'string' ? payload.key.trim() : '';
          if (!key || key.length > 128) {
            reply(requestId, undefined, 'Clave de almacenamiento inválida.');
            return;
          }
          const scopedKey = `ext:${instanceId}:${key}`;
          const value = await platform.store.get<unknown>(scopedKey);
          reply(requestId, value ?? null);
          return;
        }

        if (type === 'halo:storage-set') {
          const key = typeof payload?.key === 'string' ? payload.key.trim() : '';
          if (!key || key.length > 128) {
            reply(requestId, undefined, 'Clave de almacenamiento inválida.');
            return;
          }
          const scopedKey = `ext:${instanceId}:${key}`;
          await platform.store.set(scopedKey, payload?.value ?? null);
          reply(requestId, { ok: true });
          return;
        }

        reply(requestId, undefined, `Mensaje de puente desconocido: ${type}`);
      } catch (err) {
        reply(
          requestId,
          undefined,
          err instanceof Error ? err.message : 'Error ejecutando operación del SDK.'
        );
      }
    };

    window.addEventListener('message', onMessage);
    return () => {
      window.removeEventListener('message', onMessage);
      stopMetricsPolling();
    };
  }, [pack, bootstrap.token, instance.instanceId]);

  if (!pack) {
    return (
      <div
        className="flex h-full w-full flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-white/15 p-3 text-center text-xs"
        style={{ color: resolvedTheme.mutedColor }}
      >
        <span className="font-semibold" style={{ color: resolvedTheme.accentColor }}>
          {instance.title || instance.widgetId}
        </span>
        <span>Paquete externo no instalado ({instance.widgetId}).</span>
      </div>
    );
  }

  return (
    <iframe
      ref={iframeRef}
      title={pack.manifest.name}
      sandbox="allow-scripts"
      srcDoc={srcDoc}
      style={{ colorScheme: 'dark', backgroundColor: 'transparent' }}
      className="h-full w-full border-0 bg-transparent"
    />
  );
}
