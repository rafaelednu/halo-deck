import { useState } from 'react';
import { Eye, EyeOff, KeyRound, ShieldCheck, X } from 'lucide-react';
import { useHaloStore } from '../core/store.ts';

export function SecretPromptModal() {
  const missingSecretsQueue = useHaloStore((s) => s.missingSecretsQueue);
  const setSecretValue = useHaloStore((s) => s.setSecretValue);
  const dismissMissingSecrets = useHaloStore((s) => s.dismissMissingSecrets);

  const [values, setValues] = useState<Record<string, string>>({});
  const [revealed, setRevealed] = useState<Record<string, boolean>>({});
  const [saving, setSaving] = useState(false);

  if (missingSecretsQueue.length === 0) return null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      for (const entry of missingSecretsQueue) {
        for (const field of entry.fields) {
          const val = values[`${entry.instanceId}:${field.key}`]?.trim();
          if (val) {
            await setSecretValue(entry.instanceId, field.key, val);
          }
        }
      }
      setValues({});
      dismissMissingSecrets();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <form
        onSubmit={handleSave}
        className="w-full max-w-lg rounded-2xl border border-white/15 bg-slate-900/95 p-5 text-slate-100 shadow-2xl"
      >
        <div className="mb-3 flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-500/15 text-sky-400">
              <KeyRound className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-white">Credenciales locales requeridas</h2>
              <p className="text-xs text-slate-400">
                El layout importado incluye widgets que usan tokens o secretos privados.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={dismissMissingSecrets}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mb-4 flex items-center gap-2 rounded-xl border border-emerald-500/20 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300">
          <ShieldCheck className="h-4 w-4 shrink-0" />
          <span>Guardado solo localmente en secrets.json (nunca se exporta en layouts).</span>
        </div>

        <div className="max-h-72 space-y-4 overflow-y-auto pr-1">
          {missingSecretsQueue.map((entry) => (
            <div
              key={entry.instanceId}
              className="space-y-2.5 rounded-xl border border-white/10 bg-white/[0.03] p-3"
            >
              <div className="text-xs font-semibold uppercase tracking-wider text-sky-300">
                {entry.widgetName}
              </div>
              {entry.fields.map((field) => {
                const k = `${entry.instanceId}:${field.key}`;
                const isShown = Boolean(revealed[k]);
                return (
                  <div key={k} className="space-y-1">
                    <label className="block text-xs font-medium text-slate-300">
                      {field.label}
                    </label>
                    <div className="relative">
                      <input
                        type={isShown ? 'text' : 'password'}
                        value={values[k] ?? ''}
                        onChange={(ev) =>
                          setValues((prev) => ({ ...prev, [k]: ev.target.value }))
                        }
                        placeholder={field.placeholder ?? 'Introduce el secreto local...'}
                        className="w-full rounded-lg border border-white/15 bg-slate-950/80 px-3 py-2 pr-9 text-sm text-white placeholder-slate-500 focus:border-sky-400 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setRevealed((prev) => ({ ...prev, [k]: !prev[k] }))
                        }
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                      >
                        {isShown ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          ))}
        </div>

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={dismissMissingSecrets}
            className="rounded-xl border border-white/10 px-4 py-2 text-xs font-medium text-slate-300 hover:bg-white/10"
          >
            Omitir por ahora
          </button>
          <button
            type="submit"
            disabled={saving}
            className="rounded-xl bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-sky-400 disabled:opacity-50"
          >
            {saving ? 'Guardando...' : 'Guardar secretos localmente'}
          </button>
        </div>
      </form>
    </div>
  );
}
