import { useEffect, useState } from 'react';
import {
  Braces,
  Code2,
  Download,
  FolderUp,
  LayoutGrid,
  Plus,
  Search,
  Sparkles,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import { getWidgetsByCategory } from '../core/registry.ts';
import { DEFAULT_RULES_DOCUMENT } from '../core/rulesEngine.ts';
import type { WidgetCategory, WidgetDefinition } from '../core/types.ts';
import {
  exportWidgetPack,
  installWidgetPack,
  listExternalWidgets,
  removeExternalWidget,
  saveCustomWidgetPack,
  type ExternalWidgetPack,
} from '../sdk/index.ts';

type AddPathTab = 'scratch' | 'templates' | 'import';
type ScratchMode = 'api-rules' | 'free-code' | 'blank';

interface AddWidgetModalProps {
  open: boolean;
  onClose: () => void;
  onAddTemplate: (
    widgetId: string,
    overrides?: {
      title?: string;
      layout?: { w: number; h: number };
      settings?: Record<string, unknown>;
    }
  ) => void;
  onNotify: (msg: string) => void;
}

const CATEGORY_LABELS: Record<WidgetCategory, string> = {
  sistema: 'Sistema',
  productividad: 'Productividad',
  homelab: 'Homelab',
  multimedia: 'Multimedia',
  utilidades: 'Utilidades',
  externos: 'Mis Widgets y Externos',
};

const DEFAULT_HTML_STARTER = `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <link rel="stylesheet" href="style.css" />
</head>
<body>
  <div class="card">
    <div class="title" id="title">Mi Widget Libre</div>
    <div class="value" id="value">--</div>
    <button id="refresh" class="btn">Actualizar</button>
  </div>
  <script src="main.js"></script>
</body>
</html>`;

const DEFAULT_CSS_STARTER = `.card {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  height: 100%;
  padding: 6px;
  gap: 8px;
}
.title {
  font-size: 0.85em;
  font-weight: 700;
  color: var(--halo-accent, #38BDF8);
  text-transform: uppercase;
  letter-spacing: 0.08em;
}
.value {
  font-size: 1.6em;
  font-weight: 700;
  color: var(--halo-text, #E2E8F0);
}
.btn {
  align-self: flex-start;
  border: 1px solid rgba(255,255,255,0.12);
  background: rgba(56, 189, 248, 0.16);
  color: var(--halo-accent, #38BDF8);
  border-radius: 8px;
  padding: 5px 10px;
  font-size: 0.78em;
  cursor: pointer;
}`;

const DEFAULT_JS_STARTER = `(async function () {
  const valueEl = document.getElementById('value');
  const btn = document.getElementById('refresh');

  async function render() {
    const cfg = await halo.getConfig();
    const count = ((await halo.storage.get('clicks')) || 0) + 1;
    await halo.storage.set('clicks', count);
    valueEl.textContent = 'Listo · #' + count + ' (' + (cfg.rules?.rules?.length || 0) + ' reglas)';
  }

  halo.onUpdate(function (snap) {
    if (snap.theme?.accentColor) {
      valueEl.style.color = snap.theme.accentColor;
    }
  });

  btn.addEventListener('click', render);
  render();
})();`;

function slugifyId(name: string): string {
  const clean = name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
  return clean ? `user-${clean}-${Date.now().toString(36).slice(-4)}` : `user-widget-${Date.now().toString(36)}`;
}

export function AddWidgetModal({
  open,
  onClose,
  onAddTemplate,
  onNotify,
}: AddWidgetModalProps) {
  const [activeTab, setActiveTab] = useState<AddPathTab>('templates');
  const [scratchMode, setScratchMode] = useState<ScratchMode>('api-rules');
  const [codeTab, setCodeTab] = useState<'html' | 'css' | 'js'>('html');

  // Common custom widget fields
  const [name, setName] = useState('Mi Widget Personalizado');
  const [category, setCategory] = useState<WidgetCategory>('externos');
  const [icon, setIcon] = useState('Sparkles');
  const [widthCols, setWidthCols] = useState(8);
  const [heightRows, setHeightRows] = useState(4);
  const [allowedHostsCsv, setAllowedHostsCsv] = useState('');

  // API + Rules fields
  const [apiUrl, setApiUrl] = useState('');
  const [apiFieldsCsv, setApiFieldsCsv] = useState(
    'status, metrics.load, metrics.latencyMs, metrics.playersOnline'
  );
  const [refreshSeconds, setRefreshSeconds] = useState(30);

  // Free HTML / CSS / JS fields
  const [htmlCode, setHtmlCode] = useState(DEFAULT_HTML_STARTER);
  const [cssCode, setCssCode] = useState(DEFAULT_CSS_STARTER);
  const [jsCode, setJsCode] = useState(DEFAULT_JS_STARTER);

  // Templates & External Packs
  const [templateQuery, setTemplateQuery] = useState('');
  const [installedPacks, setInstalledPacks] = useState<ExternalWidgetPack[]>([]);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    void listExternalWidgets().then(setInstalledPacks).catch(() => {});
  }, [open]);

  if (!open) return null;

  const widgetsByCategory = getWidgetsByCategory();

  const handleCreateFromScratch = async () => {
    setFormError(null);
    const cleanName = name.trim();
    if (!cleanName) {
      setFormError('Indica un nombre para tu widget.');
      return;
    }

    if (scratchMode === 'api-rules') {
      onAddTemplate('api-rules-card', {
        title: cleanName,
        layout: { w: widthCols, h: heightRows },
        settings: {
          endpoint: apiUrl.trim(),
          fieldsCsv: apiFieldsCsv.trim(),
          refreshSeconds,
          rulesJson: JSON.stringify(DEFAULT_RULES_DOCUMENT, null, 2),
        },
      });
      onNotify(`Widget "${cleanName}" creado (API / JSON + Reglas).`);
      onClose();
      return;
    }

    if (scratchMode === 'blank') {
      onAddTemplate('blank-canvas', {
        title: cleanName,
        layout: { w: widthCols, h: heightRows },
        settings: {
          headline: cleanName,
          body: '',
        },
      });
      onNotify(`Contenedor "${cleanName}" creado.`);
      onClose();
      return;
    }

    // Free HTML / CSS / JS widget -> persist as user-created .halowidget pack
    setSaving(true);
    try {
      const hosts = allowedHostsCsv
        .split(',')
        .map((h) => h.trim().toLowerCase())
        .filter(Boolean);

      const id = slugifyId(cleanName);
      const pack: ExternalWidgetPack = {
        manifest: {
          id,
          name: cleanName,
          version: '1.0.0',
          author: 'Usuario',
          description: 'Widget libre HTML/CSS/JS creado en Widget Studio',
          icon: icon.trim() || 'Sparkles',
          category,
          entry: 'index.html',
          defaultSize: { w: widthCols, h: heightRows },
          minSize: { w: 3, h: 2 },
          maxSize: { w: 24, h: 12 },
          permissions: {
            network: hosts,
            system: ['metrics'],
          },
          allowedHosts: hosts,
          settingsSchema: [
            {
              key: 'rulesJson',
              label: 'Reglas declarativas (JSON)',
              type: 'text',
              defaultValue: JSON.stringify(DEFAULT_RULES_DOCUMENT, null, 2),
            },
          ],
        },
        entryHtml: htmlCode,
        assets: {
          'style.css': cssCode,
          'main.js': jsCode,
        },
        rules: DEFAULT_RULES_DOCUMENT,
        isUserCreated: true,
        installedAt: new Date().toISOString(),
      };

      const saved = await saveCustomWidgetPack(pack);
      setInstalledPacks(await listExternalWidgets());
      onAddTemplate(saved.manifest.id, {
        title: cleanName,
        layout: { w: widthCols, h: heightRows },
      });
      onNotify(`Widget libre "${cleanName}" guardado y abierto en vista previa.`);
      onClose();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Error guardando widget libre.');
    } finally {
      setSaving(false);
    }
  };

  const handleImportPackFile = async () => {
    setFormError(null);
    try {
      const pack = await installWidgetPack();
      if (!pack) return;
      setInstalledPacks(await listExternalWidgets());
      onAddTemplate(pack.manifest.id, { title: pack.manifest.name });
      onNotify(`Paquete "${pack.manifest.name}" importado y añadido.`);
      onClose();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'No se pudo importar el .halowidget.');
    }
  };

  const filterTemplate = (def: WidgetDefinition) => {
    const q = templateQuery.trim().toLowerCase();
    if (!q) return true;
    return `${def.name} ${def.description} ${def.id}`.toLowerCase().includes(q);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="flex max-h-[86vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-white/15 bg-slate-900/95 text-slate-100 shadow-2xl">
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between border-b border-white/10 px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-sky-500/15 text-sky-400">
              <Plus className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-white">Añadir o Crear Widget</h2>
              <p className="text-[11px] text-slate-400">
                Crea widgets sin código, con HTML/CSS/JS libre, desde plantillas o importando .halowidget
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* 3 Main Paths */}
        <div className="grid shrink-0 grid-cols-3 gap-2 border-b border-white/10 bg-slate-950/60 p-3">
          {(
            [
              {
                id: 'scratch',
                label: 'Desde cero (Personalizado)',
                desc: 'API + Reglas, HTML/JS o en blanco',
                icon: Sparkles,
              },
              {
                id: 'templates',
                label: 'Plantillas registradas',
                desc: 'Catálogo integrado y base editable',
                icon: LayoutGrid,
              },
              {
                id: 'import',
                label: 'Importar .halowidget',
                desc: 'Cargar o gestionar paquetes ZIP',
                icon: FolderUp,
              },
            ] as const
          ).map(({ id, label, desc, icon: Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => {
                  setActiveTab(id);
                  setFormError(null);
                }}
                className={`flex items-start gap-2.5 rounded-xl border p-2.5 text-left transition ${
                  active
                    ? 'border-sky-400/60 bg-sky-500/15 text-white'
                    : 'border-white/10 bg-white/[0.02] text-slate-300 hover:bg-white/[0.06]'
                }`}
              >
                <Icon
                  className={`mt-0.5 h-4 w-4 shrink-0 ${
                    active ? 'text-sky-400' : 'text-slate-400'
                  }`}
                />
                <div className="min-w-0">
                  <div className="truncate text-xs font-semibold">{label}</div>
                  <div className="truncate text-[10px] text-slate-400">{desc}</div>
                </div>
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="min-h-0 flex-1 overflow-y-auto p-5">
          {formError ? (
            <div className="mb-3 rounded-xl border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
              {formError}
            </div>
          ) : null}

          {/* PATH A: FROM SCRATCH */}
          {activeTab === 'scratch' ? (
            <div className="space-y-4">
              {/* Base Mode Selector */}
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    {
                      id: 'api-rules',
                      label: 'Tarjeta API / JSON + Reglas',
                      desc: 'Sin código: URL, campos y rules.json',
                      icon: Braces,
                    },
                    {
                      id: 'free-code',
                      label: 'Widget libre (HTML/CSS/JS)',
                      desc: 'Sandbox iframe con window.halo.*',
                      icon: Code2,
                    },
                    {
                      id: 'blank',
                      label: 'En blanco',
                      desc: 'Contenedor vacío para Diseño / CSS',
                      icon: Square,
                    },
                  ] as const
                ).map(({ id, label, desc, icon: Icon }) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setScratchMode(id)}
                    className={`rounded-xl border p-2.5 text-left transition ${
                      scratchMode === id
                        ? 'border-cyan-400/60 bg-cyan-500/15 text-white'
                        : 'border-white/10 bg-white/[0.02] text-slate-300 hover:bg-white/[0.05]'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 text-xs font-semibold">
                      <Icon className="h-3.5 w-3.5 text-cyan-400" />
                      <span className="truncate">{label}</span>
                    </div>
                    <div className="mt-1 text-[10px] text-slate-400">{desc}</div>
                  </button>
                ))}
              </div>

              {/* Metadata */}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <label className="col-span-2 space-y-1 text-xs">
                  <span className="text-[11px] text-slate-400">Nombre del widget</span>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full rounded-lg border border-white/10 bg-slate-950 px-2.5 py-1.5 text-xs text-white focus:border-sky-400 focus:outline-none"
                  />
                </label>

                <label className="space-y-1 text-xs">
                  <span className="text-[11px] text-slate-400">Categoría</span>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as WidgetCategory)}
                    className="w-full rounded-lg border border-white/10 bg-slate-950 px-2 py-1.5 text-xs text-white focus:border-sky-400 focus:outline-none"
                  >
                    {(Object.keys(CATEGORY_LABELS) as WidgetCategory[]).map((cat) => (
                      <option key={cat} value={cat}>
                        {CATEGORY_LABELS[cat]}
                      </option>
                    ))}
                  </select>
                </label>

                <div className="grid grid-cols-2 gap-1.5">
                  <label className="space-y-1 text-xs">
                    <span className="text-[11px] text-slate-400">Ancho</span>
                    <input
                      type="number"
                      min={3}
                      max={24}
                      value={widthCols}
                      onChange={(e) => setWidthCols(Number(e.target.value) || 6)}
                      className="w-full rounded-lg border border-white/10 bg-slate-950 px-2 py-1.5 text-xs text-white focus:border-sky-400 focus:outline-none"
                    />
                  </label>
                  <label className="space-y-1 text-xs">
                    <span className="text-[11px] text-slate-400">Alto</span>
                    <input
                      type="number"
                      min={2}
                      max={12}
                      value={heightRows}
                      onChange={(e) => setHeightRows(Number(e.target.value) || 4)}
                      className="w-full rounded-lg border border-white/10 bg-slate-950 px-2 py-1.5 text-xs text-white focus:border-sky-400 focus:outline-none"
                    />
                  </label>
                </div>
              </div>

              {/* Mode-specific fields */}
              {scratchMode === 'api-rules' ? (
                <div className="space-y-3 rounded-xl border border-white/10 bg-white/[0.02] p-3">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <label className="space-y-1 sm:col-span-2">
                      <span className="text-[11px] text-slate-400">URL del endpoint JSON</span>
                      <input
                        type="url"
                        value={apiUrl}
                        onChange={(e) => setApiUrl(e.target.value)}
                        placeholder="https://api.ejemplo.com/v1/status (vacío = datos demo)"
                        className="w-full rounded-lg border border-white/10 bg-slate-950 px-2.5 py-1.5 text-xs text-white focus:border-sky-400 focus:outline-none"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[11px] text-slate-400">Refresco (seg)</span>
                      <input
                        type="number"
                        min={5}
                        max={600}
                        value={refreshSeconds}
                        onChange={(e) => setRefreshSeconds(Number(e.target.value) || 30)}
                        className="w-full rounded-lg border border-white/10 bg-slate-950 px-2.5 py-1.5 text-xs text-white focus:border-sky-400 focus:outline-none"
                      />
                    </label>
                  </div>
                  <label className="block space-y-1">
                    <span className="text-[11px] text-slate-400">
                      Campos JSON a mostrar (dot-path separados por coma)
                    </span>
                    <input
                      type="text"
                      value={apiFieldsCsv}
                      onChange={(e) => setApiFieldsCsv(e.target.value)}
                      className="w-full rounded-lg border border-white/10 bg-slate-950 px-2.5 py-1.5 text-xs text-white focus:border-sky-400 focus:outline-none"
                    />
                  </label>
                  <p className="text-[11px] text-slate-400">
                    Al crearlo podrás editar las reglas en vivo (Visual Si/Entonces o JSON) desde la pestaña <strong>Reglas</strong> del inspector.
                  </p>
                </div>
              ) : null}

              {scratchMode === 'free-code' ? (
                <div className="space-y-3 rounded-xl border border-white/10 bg-white/[0.02] p-3">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <label className="space-y-1">
                      <span className="text-[11px] text-slate-400">
                        Permisos de hosts permitidos (separados por coma)
                      </span>
                      <input
                        type="text"
                        value={allowedHostsCsv}
                        onChange={(e) => setAllowedHostsCsv(e.target.value)}
                        placeholder="Ej. api.open-meteo.com, api.coingecko.com"
                        className="w-full rounded-lg border border-white/10 bg-slate-950 px-2.5 py-1.5 text-xs text-white focus:border-sky-400 focus:outline-none"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[11px] text-slate-400">Icono (Lucide)</span>
                      <input
                        type="text"
                        value={icon}
                        onChange={(e) => setIcon(e.target.value)}
                        placeholder="Sparkles, Gamepad2, Cpu..."
                        className="w-full rounded-lg border border-white/10 bg-slate-950 px-2.5 py-1.5 text-xs text-white focus:border-sky-400 focus:outline-none"
                      />
                    </label>
                  </div>

                  <div className="flex items-center gap-1.5">
                    {(['html', 'css', 'js'] as const).map((tab) => (
                      <button
                        key={tab}
                        type="button"
                        onClick={() => setCodeTab(tab)}
                        className={`rounded-lg px-3 py-1 text-[11px] font-semibold uppercase transition ${
                          codeTab === tab
                            ? 'bg-sky-500 text-slate-950'
                            : 'bg-white/5 text-slate-300 hover:bg-white/10'
                        }`}
                      >
                        {tab === 'html' ? 'index.html' : tab === 'css' ? 'style.css' : 'main.js'}
                      </button>
                    ))}
                  </div>

                  <textarea
                    value={codeTab === 'html' ? htmlCode : codeTab === 'css' ? cssCode : jsCode}
                    onChange={(e) => {
                      if (codeTab === 'html') setHtmlCode(e.target.value);
                      else if (codeTab === 'css') setCssCode(e.target.value);
                      else setJsCode(e.target.value);
                    }}
                    spellCheck={false}
                    className="h-44 w-full resize-none rounded-xl border border-white/15 bg-slate-950 p-3 font-mono text-[11px] leading-relaxed text-sky-100 focus:border-sky-400 focus:outline-none"
                  />
                </div>
              ) : null}

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-xl border border-white/10 px-4 py-2 text-xs text-slate-300 hover:bg-white/10"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleCreateFromScratch()}
                  className="flex items-center gap-1.5 rounded-xl bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-sky-400 disabled:opacity-50"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>{saving ? 'Guardando...' : 'Crear y abrir en vista previa'}</span>
                </button>
              </div>
            </div>
          ) : null}

          {/* PATH B: REGISTERED TEMPLATES */}
          {activeTab === 'templates' ? (
            <div className="space-y-4">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
                <input
                  type="text"
                  value={templateQuery}
                  onChange={(e) => setTemplateQuery(e.target.value)}
                  placeholder="Buscar plantilla (Discord, LoL, API, Clima, Memos...)..."
                  className="w-full rounded-xl border border-white/10 bg-slate-950 py-2 pl-9 pr-3 text-xs text-white placeholder-slate-500 focus:border-sky-400 focus:outline-none"
                />
              </div>

              {(Object.keys(widgetsByCategory) as WidgetCategory[]).map((cat) => {
                const defs = widgetsByCategory[cat].filter(filterTemplate);
                if (defs.length === 0) return null;
                return (
                  <div key={cat} className="space-y-2">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      {CATEGORY_LABELS[cat]}
                    </div>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {defs.map((def) => (
                        <button
                          key={def.id}
                          type="button"
                          onClick={() => {
                            onAddTemplate(def.id);
                            onClose();
                          }}
                          className="flex items-start justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.03] p-3 text-left transition hover:border-sky-400/50 hover:bg-sky-500/10"
                        >
                          <div className="min-w-0">
                            <div className="truncate text-xs font-semibold text-white">
                              {def.name}
                            </div>
                            <div className="mt-0.5 line-clamp-2 text-[11px] text-slate-400">
                              {def.description}
                            </div>
                          </div>
                          <Plus className="mt-0.5 h-4 w-4 shrink-0 text-sky-400" />
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : null}

          {/* PATH C: IMPORT .HALOWIDGET */}
          {activeTab === 'import' ? (
            <div className="space-y-4">
              <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-sky-400/35 bg-sky-500/[0.06] p-6 text-center">
                <FolderUp className="h-8 w-8 text-sky-400" />
                <div>
                  <div className="text-sm font-semibold text-white">
                    Importar paquete externo (.halowidget / .zip)
                  </div>
                  <p className="mt-1 max-w-md text-xs text-slate-400">
                    Valida automáticamente <code>manifest.json</code>, hosts permitidos,{' '}
                    <code>settingsSchema</code>, <code>secretFields</code> (aislados en{' '}
                    <code>secrets.json</code>) y <code>rules.json</code> opcional.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleImportPackFile()}
                  className="rounded-xl bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-sky-400"
                >
                  Seleccionar archivo .halowidget
                </button>
              </div>

              <div className="space-y-2">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Paquetes locales instalados ({installedPacks.length})
                </div>
                {installedPacks.length === 0 ? (
                  <div className="rounded-xl border border-white/10 bg-white/[0.02] p-4 text-center text-xs text-slate-400">
                    Aún no has creado ni importado paquetes .halowidget locales.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {installedPacks.map((pack) => (
                      <div
                        key={pack.manifest.id}
                        className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="truncate text-xs font-semibold text-white">
                              {pack.manifest.name}
                            </span>
                            <span className="rounded-full bg-white/10 px-1.5 py-0.5 text-[10px] text-sky-300">
                              v{pack.manifest.version}
                            </span>
                            {pack.isUserCreated ? (
                              <span className="rounded-full bg-cyan-500/15 px-1.5 py-0.5 text-[10px] text-cyan-300">
                                Propio
                              </span>
                            ) : null}
                          </div>
                          <div className="truncate text-[11px] text-slate-400">
                            {pack.manifest.description}
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              onAddTemplate(pack.manifest.id);
                              onClose();
                            }}
                            className="rounded-lg bg-sky-500/20 px-2.5 py-1 text-[11px] font-medium text-sky-200 hover:bg-sky-500/30"
                          >
                            Añadir
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              const ok = await exportWidgetPack(pack.manifest.id);
                              if (ok) onNotify(`Exportado ${pack.manifest.id}.halowidget`);
                            }}
                            className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10 hover:text-emerald-300"
                            title="Exportar como .halowidget"
                          >
                            <Download className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await removeExternalWidget(pack.manifest.id);
                              setInstalledPacks(await listExternalWidgets());
                              onNotify(`Paquete "${pack.manifest.name}" eliminado.`);
                            }}
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-500/20 hover:text-rose-300"
                            title="Desinstalar paquete"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
