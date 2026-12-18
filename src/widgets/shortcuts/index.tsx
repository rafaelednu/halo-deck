import { useMemo, useState } from 'react';
import {
  AppWindow,
  Check,
  Code2,
  ExternalLink,
  FolderOpen,
  Globe,
  Pencil,
  Plus,
  Server,
  StickyNote,
  Terminal,
  Trash2,
  Workflow,
  X,
} from 'lucide-react';
import { platform } from '../../core/platform.ts';
import { hexToRgba } from '../../core/theme.ts';
import type { WidgetComponentProps, WidgetDefinition } from '../../core/types.ts';

interface ShortcutItem {
  id: string;
  label: string;
  target: string;
  icon?: string;
}

const DEFAULT_SHORTCUTS: ShortcutItem[] = [
  {
    id: 'sc-memos',
    label: 'Memos HTTPS',
    target: 'https://memos.rafaelednu.duckdns.org',
    icon: 'note',
  },
  {
    id: 'sc-servers',
    label: 'Centro Servidores',
    target: 'https://servidores.rafaelednu.duckdns.org',
    icon: 'server',
  },
  {
    id: 'sc-n8n',
    label: 'n8n',
    target: 'https://n8n.rafaelednu.duckdns.org',
    icon: 'workflow',
  },
  {
    id: 'sc-github',
    label: 'GitHub',
    target: 'https://github.com',
    icon: 'code',
  },
  {
    id: 'sc-terminal',
    label: 'Terminal',
    target: 'wt.exe',
    icon: 'terminal',
  },
  {
    id: 'sc-explorer',
    label: 'Explorador',
    target: 'explorer.exe',
    icon: 'folder',
  },
];

const DEFAULT_ITEMS_JSON = JSON.stringify(DEFAULT_SHORTCUTS, null, 2);

const ICON_OPTIONS = [
  { value: 'globe', label: 'Web' },
  { value: 'note', label: 'Notas' },
  { value: 'server', label: 'Servidor' },
  { value: 'workflow', label: 'Automatización' },
  { value: 'code', label: 'Código' },
  { value: 'terminal', label: 'Terminal' },
  { value: 'folder', label: 'Carpeta' },
  { value: 'app', label: 'App' },
];

function inferIconKey(target: string, explicit?: string): string {
  if (explicit) return explicit;
  const lower = target.toLowerCase();
  if (lower.includes('wt.exe') || lower.includes('cmd') || lower.includes('powershell')) {
    return 'terminal';
  }
  if (lower.includes('explorer')) return 'folder';
  if (lower.includes('memos')) return 'note';
  if (lower.includes('servidor') || lower.includes('proxmox')) return 'server';
  if (lower.includes('n8n')) return 'workflow';
  if (lower.includes('github') || lower.includes('gitlab')) return 'code';
  if (/^https?:\/\//i.test(target)) return 'globe';
  return 'app';
}

function renderShortcutIcon(iconKey: string, color: string) {
  const cls = 'h-4 w-4 shrink-0';
  switch (iconKey) {
    case 'note':
      return <StickyNote className={cls} style={{ color }} />;
    case 'server':
      return <Server className={cls} style={{ color }} />;
    case 'workflow':
      return <Workflow className={cls} style={{ color }} />;
    case 'code':
      return <Code2 className={cls} style={{ color }} />;
    case 'terminal':
      return <Terminal className={cls} style={{ color }} />;
    case 'folder':
      return <FolderOpen className={cls} style={{ color }} />;
    case 'app':
      return <AppWindow className={cls} style={{ color }} />;
    default:
      return <Globe className={cls} style={{ color }} />;
  }
}

function parseItemsJson(raw: unknown): { items: ShortcutItem[]; parseError: boolean } {
  if (typeof raw !== 'string' || !raw.trim()) {
    return { items: DEFAULT_SHORTCUTS, parseError: false };
  }
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) {
      return { items: DEFAULT_SHORTCUTS, parseError: true };
    }
    const items: ShortcutItem[] = [];
    parsed.forEach((entry, idx) => {
      if (!entry || typeof entry !== 'object') return;
      const rec = entry as Record<string, unknown>;
      const label = typeof rec.label === 'string' ? rec.label.trim() : '';
      const target = typeof rec.target === 'string' ? rec.target.trim() : '';
      if (!label || !target) return;
      items.push({
        id: typeof rec.id === 'string' && rec.id ? rec.id : `sc-${idx}-${label}`,
        label,
        target,
        icon: typeof rec.icon === 'string' ? rec.icon : undefined,
      });
    });
    return { items, parseError: false };
  } catch {
    return { items: DEFAULT_SHORTCUTS, parseError: true };
  }
}

function getSubtitle(target: string): string {
  if (/^https?:\/\//i.test(target)) {
    try {
      return new URL(target).hostname.replace(/^www\./, '');
    } catch {
      return target;
    }
  }
  return target;
}

function ShortcutsWidget({ instance, resolvedTheme, updateSettings }: WidgetComponentProps) {
  const { items, parseError } = useMemo(
    () => parseItemsJson(instance.settings.itemsJson),
    [instance.settings.itemsJson]
  );

  const rawCols = Number(instance.settings.columns);
  const columns = Number.isFinite(rawCols) ? Math.max(1, Math.min(6, Math.round(rawCols))) : 3;

  const [editing, setEditing] = useState(false);
  const [adding, setAdding] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formLabel, setFormLabel] = useState('');
  const [formTarget, setFormTarget] = useState('');
  const [formIcon, setFormIcon] = useState('globe');

  const compact = resolvedTheme.visibility.compactMode;
  const subtleBorder = hexToRgba(resolvedTheme.borderColor, Math.max(0.08, resolvedTheme.borderOpacity));

  const persistItems = (next: ShortcutItem[]) => {
    updateSettings({ itemsJson: JSON.stringify(next, null, 2) });
  };

  const openAddForm = () => {
    setEditingId(null);
    setFormLabel('');
    setFormTarget('');
    setFormIcon('globe');
    setAdding(true);
  };

  const openEditForm = (item: ShortcutItem) => {
    setAdding(true);
    setEditingId(item.id);
    setFormLabel(item.label);
    setFormTarget(item.target);
    setFormIcon(inferIconKey(item.target, item.icon));
  };

  const handleSaveForm = () => {
    const label = formLabel.trim();
    const target = formTarget.trim();
    if (!label || !target) return;

    if (editingId) {
      const next = items.map((item) =>
        item.id === editingId ? { ...item, label, target, icon: formIcon } : item
      );
      persistItems(next);
    } else {
      const next: ShortcutItem[] = [
        ...items,
        {
          id: `sc-${Date.now().toString(36)}`,
          label,
          target,
          icon: formIcon,
        },
      ];
      persistItems(next);
    }
    setAdding(false);
    setEditingId(null);
    setFormLabel('');
    setFormTarget('');
  };

  const handleDeleteItem = (id: string) => {
    const next = items.filter((item) => item.id !== id);
    persistItems(next);
    if (editingId === id) {
      setAdding(false);
      setEditingId(null);
    }
  };

  return (
    <div className="flex h-full w-full min-h-0 flex-col">
      {/* Inline quick-add / quick-edit helper */}
      {adding ? (
        <div
          className="halo-no-drag mb-2 shrink-0 rounded-xl border p-2"
          style={{
            backgroundColor: 'rgba(255,255,255,0.04)',
            borderColor: hexToRgba(resolvedTheme.accentColor, 0.35),
          }}
        >
          <div className="mb-1.5 flex items-center justify-between text-[0.74em] font-semibold">
            <span style={{ color: resolvedTheme.accentColor }}>
              {editingId ? 'Editar acceso' : 'Nuevo acceso rápido'}
            </span>
            <button
              type="button"
              onClick={() => {
                setAdding(false);
                setEditingId(null);
              }}
              className="rounded p-0.5 hover:bg-white/10"
              style={{ color: resolvedTheme.mutedColor }}
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="grid grid-cols-12 gap-1.5">
            <input
              type="text"
              value={formLabel}
              onChange={(e) => setFormLabel(e.target.value)}
              placeholder="Nombre"
              className="col-span-5 rounded-lg border bg-black/30 px-2 py-1 text-[0.78em] focus:outline-none"
              style={{ borderColor: subtleBorder, color: resolvedTheme.textColor }}
            />
            <input
              type="text"
              value={formTarget}
              onChange={(e) => setFormTarget(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleSaveForm();
                }
              }}
              placeholder="https://... o wt.exe"
              className="col-span-5 rounded-lg border bg-black/30 px-2 py-1 text-[0.78em] focus:outline-none"
              style={{ borderColor: subtleBorder, color: resolvedTheme.textColor }}
            />
            <select
              value={formIcon}
              onChange={(e) => setFormIcon(e.target.value)}
              className="col-span-2 rounded-lg border bg-slate-950 px-1 py-1 text-[0.74em] focus:outline-none"
              style={{ borderColor: subtleBorder, color: resolvedTheme.textColor }}
            >
              {ICON_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
          <div className="mt-1.5 flex justify-end gap-1.5">
            <button
              type="button"
              onClick={handleSaveForm}
              disabled={!formLabel.trim() || !formTarget.trim()}
              className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[0.74em] font-medium transition disabled:opacity-40 hover:brightness-110"
              style={{
                backgroundColor: hexToRgba(resolvedTheme.accentColor, 0.22),
                color: resolvedTheme.accentColor,
              }}
            >
              <Check className="h-3 w-3" />
              Guardar
            </button>
          </div>
        </div>
      ) : null}

      {parseError ? (
        <div className="halo-no-drag mb-1.5 flex shrink-0 items-center justify-between rounded-lg bg-amber-500/15 px-2.5 py-1 text-[0.72em] text-amber-200">
          <span>JSON inválido en ajustes; mostrando predeterminados.</span>
          <button
            type="button"
            onClick={() => persistItems(DEFAULT_SHORTCUTS)}
            className="underline hover:text-white"
          >
            Restaurar
          </button>
        </div>
      ) : null}

      {/* Bento grid */}
      <div className="halo-no-drag min-h-0 flex-1 overflow-y-auto pr-0.5">
        <div
          className={`grid ${compact ? 'gap-1.5' : 'gap-2'}`}
          style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
        >
          {items.map((item) => {
            const iconKey = inferIconKey(item.target, item.icon);
            return (
              <div
                key={item.id}
                className="group relative flex min-w-0"
              >
                <button
                  type="button"
                  onClick={() => {
                    if (editing) {
                      openEditForm(item);
                    } else {
                      void platform.launchTarget(item.target);
                    }
                  }}
                  className={`flex w-full min-w-0 flex-col justify-between rounded-xl border text-left transition hover:bg-white/[0.08] active:scale-[0.99] ${
                    compact ? 'px-2.5 py-2' : 'px-3 py-2.5'
                  }`}
                  style={{
                    backgroundColor: 'rgba(255,255,255,0.035)',
                    borderColor: editing
                      ? hexToRgba(resolvedTheme.accentColor, 0.35)
                      : subtleBorder,
                  }}
                  title={editing ? `Editar ${item.label}` : `Abrir ${item.target}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div
                      className="flex h-7 w-7 items-center justify-center rounded-lg"
                      style={{
                        backgroundColor: hexToRgba(resolvedTheme.accentColor, 0.14),
                      }}
                    >
                      {renderShortcutIcon(iconKey, resolvedTheme.accentColor)}
                    </div>
                    {!editing ? (
                      <ExternalLink
                        className="h-3 w-3 shrink-0 opacity-0 transition group-hover:opacity-75"
                        style={{ color: resolvedTheme.mutedColor }}
                      />
                    ) : null}
                  </div>
                  <div className="mt-2 min-w-0">
                    <div
                      className="truncate text-[0.84em] font-semibold"
                      style={{ color: resolvedTheme.textColor }}
                    >
                      {item.label}
                    </div>
                    <div
                      className="truncate text-[0.7em]"
                      style={{ color: resolvedTheme.mutedColor }}
                    >
                      {getSubtitle(item.target)}
                    </div>
                  </div>
                </button>

                {editing ? (
                  <button
                    type="button"
                    onClick={() => handleDeleteItem(item.id)}
                    className="absolute right-1.5 top-1.5 rounded-md bg-rose-500/20 p-1 text-rose-300 transition hover:bg-rose-500/35"
                    title="Eliminar acceso"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                ) : null}
              </div>
            );
          })}
        </div>
      </div>

      {/* Subtle inline actions bar */}
      <div
        className="halo-no-drag mt-1.5 flex shrink-0 items-center justify-between text-[0.7em]"
        style={{ color: resolvedTheme.mutedColor }}
      >
        <span>{items.length} accesos</span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={openAddForm}
            className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 transition hover:bg-white/10"
            style={{ color: resolvedTheme.accentColor }}
            title="Añadir acceso rápido"
          >
            <Plus className="h-3 w-3" />
            Añadir
          </button>
          <button
            type="button"
            onClick={() => setEditing((v) => !v)}
            className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 transition hover:bg-white/10"
            style={{
              color: editing ? resolvedTheme.accentColor : resolvedTheme.mutedColor,
              backgroundColor: editing ? hexToRgba(resolvedTheme.accentColor, 0.14) : 'transparent',
            }}
            title="Editar o eliminar accesos"
          >
            <Pencil className="h-3 w-3" />
            {editing ? 'Listo' : 'Editar'}
          </button>
        </div>
      </div>
    </div>
  );
}

const shortcutsDefinition: WidgetDefinition = {
  id: 'shortcuts',
  name: 'Accesos rápidos',
  description: 'Mosaicos bento para abrir webs, servicios homelab y apps locales',
  icon: 'LayoutGrid',
  category: 'utilidades',
  defaultSize: { w: 8, h: 4 },
  minSize: { w: 4, h: 3 },
  maxSize: { w: 24, h: 10 },
  settingsSchema: [
    {
      key: 'itemsJson',
      label: 'Accesos (JSON)',
      type: 'text',
      defaultValue: DEFAULT_ITEMS_JSON,
      description: 'Lista JSON con { label, target, icon }.',
    },
    {
      key: 'columns',
      label: 'Columnas',
      type: 'number',
      defaultValue: 3,
      min: 1,
      max: 6,
    },
  ],
  component: ShortcutsWidget,
};

export default shortcutsDefinition;
