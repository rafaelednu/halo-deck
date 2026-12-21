import { useMemo, useState } from 'react';
import { AlertCircle, CheckCircle2, Code2, Plus, SlidersHorizontal, Trash2 } from 'lucide-react';
import {
  DEFAULT_RULES_DOCUMENT,
  RULE_OPERATOR_LABELS,
  parseRulesDocument,
  type DeclarativeRule,
  type RuleOperator,
  type RulesDocument,
} from '../core/rulesEngine.ts';

interface RulesEditorPanelProps {
  rulesJson: string;
  onChange: (nextJson: string) => void;
}

const OPERATORS: RuleOperator[] = [
  'eq',
  'neq',
  'gt',
  'lt',
  'includes',
  'anyMatch',
  'allMatch',
];

const SUB_OPERATORS: Exclude<RuleOperator, 'anyMatch' | 'allMatch'>[] = [
  'eq',
  'neq',
  'gt',
  'lt',
  'includes',
];

function coerceRuleValue(raw: string): unknown {
  const trimmed = raw.trim();
  if (trimmed === 'true') return true;
  if (trimmed === 'false') return false;
  if (trimmed !== '' && !Number.isNaN(Number(trimmed))) return Number(trimmed);
  return raw;
}

export function RulesEditorPanel({ rulesJson, onChange }: RulesEditorPanelProps) {
  const [mode, setMode] = useState<'visual' | 'json'>('visual');

  const parsed = useMemo(() => parseRulesDocument(rulesJson), [rulesJson]);
  const isGenericDeclarative = useMemo(() => {
    if (!rulesJson.trim()) return true;
    try {
      const obj = JSON.parse(rulesJson) as Record<string, unknown>;
      return Array.isArray(obj?.rules);
    } catch {
      return false;
    }
  }, [rulesJson]);

  const jsonSyntaxStatus = useMemo(() => {
    if (!rulesJson.trim()) return { ok: true, message: 'Usando reglas por defecto' };
    try {
      JSON.parse(rulesJson);
      if (isGenericDeclarative && parsed.error) {
        return { ok: false, message: parsed.error };
      }
      return { ok: true, message: 'JSON válido · aplicado al instante' };
    } catch (err) {
      return {
        ok: false,
        message: err instanceof Error ? err.message : 'Error de sintaxis JSON',
      };
    }
  }, [rulesJson, isGenericDeclarative, parsed.error]);

  const commitDoc = (nextDoc: RulesDocument) => {
    onChange(JSON.stringify(nextDoc, null, 2));
  };

  const handleAddRule = () => {
    const baseDoc = isGenericDeclarative ? parsed.doc : DEFAULT_RULES_DOCUMENT;
    const newRule: DeclarativeRule = {
      id: `rule-${Date.now().toString(36)}`,
      name: `Regla ${baseDoc.rules.length + 1}`,
      enabled: true,
      when: {
        field: 'status',
        op: 'eq',
        value: 'online',
      },
      then: {
        label: 'Condición cumplida',
        badge: 'INFO',
        color: '#38BDF8',
        reason: 'Regla personalizada',
      },
    };
    commitDoc({
      ...baseDoc,
      rules: [...baseDoc.rules, newRule],
    });
  };

  const handleUpdateRule = (index: number, patch: Partial<DeclarativeRule>) => {
    const nextRules = parsed.doc.rules.map((r, i) => (i === index ? { ...r, ...patch } : r));
    commitDoc({ ...parsed.doc, rules: nextRules });
  };

  const handleDeleteRule = (index: number) => {
    const nextRules = parsed.doc.rules.filter((_, i) => i !== index);
    commitDoc({ ...parsed.doc, rules: nextRules });
  };

  return (
    <div className="flex h-full flex-col gap-3">
      {/* Mode switcher */}
      <div className="flex items-center justify-between gap-2">
        <div className="grid flex-1 grid-cols-2 gap-1 rounded-xl border border-white/10 bg-slate-950/80 p-1">
          <button
            type="button"
            onClick={() => setMode('visual')}
            className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-[11px] font-medium transition ${
              mode === 'visual'
                ? 'bg-sky-500 text-slate-950'
                : 'text-slate-300 hover:bg-white/10'
            }`}
          >
            <SlidersHorizontal className="h-3 w-3" />
            <span>Visual (Si / Entonces)</span>
          </button>
          <button
            type="button"
            onClick={() => setMode('json')}
            className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-[11px] font-medium transition ${
              mode === 'json'
                ? 'bg-sky-500 text-slate-950'
                : 'text-slate-300 hover:bg-white/10'
            }`}
          >
            <Code2 className="h-3 w-3" />
            <span>Editor JSON</span>
          </button>
        </div>
      </div>

      {/* Live validation badge */}
      <div
        className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] ${
          jsonSyntaxStatus.ok
            ? 'border-emerald-500/25 bg-emerald-500/10 text-emerald-300'
            : 'border-rose-500/30 bg-rose-500/10 text-rose-300'
        }`}
      >
        {jsonSyntaxStatus.ok ? (
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
        ) : (
          <AlertCircle className="h-3.5 w-3.5 shrink-0" />
        )}
        <span className="truncate">{jsonSyntaxStatus.message}</span>
      </div>

      {mode === 'visual' ? (
        !isGenericDeclarative ? (
          <div className="space-y-2 rounded-xl border border-white/10 bg-white/[0.03] p-3 text-xs text-slate-300">
            <p>
              Este widget usa un esquema de reglas JSON especializado (por ejemplo, reglas situacionales de juego).
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setMode('json')}
                className="rounded-lg bg-sky-500 px-3 py-1.5 text-[11px] font-semibold text-slate-950 hover:bg-sky-400"
              >
                Abrir Editor JSON en vivo
              </button>
              <button
                type="button"
                onClick={() => commitDoc(DEFAULT_RULES_DOCUMENT)}
                className="rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-[11px] text-slate-300 hover:bg-white/10"
              >
                Usar reglas genéricas
              </button>
            </div>
          </div>
        ) : (
          <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto pr-0.5">
            {parsed.doc.rules.map((rule, idx) => {
              const isArrayOp = rule.when.op === 'anyMatch' || rule.when.op === 'allMatch';
              return (
                <div
                  key={rule.id}
                  className="space-y-2 rounded-xl border border-white/10 bg-white/[0.03] p-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <input
                      type="text"
                      value={rule.name}
                      onChange={(e) => handleUpdateRule(idx, { name: e.target.value })}
                      className="min-w-0 flex-1 bg-transparent text-xs font-semibold text-white focus:outline-none"
                      placeholder="Nombre de la regla"
                    />
                    <div className="flex shrink-0 items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={rule.enabled !== false}
                        onChange={(e) => handleUpdateRule(idx, { enabled: e.target.checked })}
                        className="h-3.5 w-3.5 accent-sky-400"
                        title="Activar / desactivar regla"
                      />
                      <button
                        type="button"
                        onClick={() => handleDeleteRule(idx)}
                        className="rounded p-1 text-slate-400 hover:bg-rose-500/20 hover:text-rose-300"
                        title="Eliminar regla"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* SI (WHEN) */}
                  <div className="space-y-1.5 rounded-lg border border-white/10 bg-slate-950/70 p-2">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-sky-300">
                      SI (Condición)
                    </div>
                    <input
                      type="text"
                      value={rule.when.field}
                      onChange={(e) =>
                        handleUpdateRule(idx, {
                          when: { ...rule.when, field: e.target.value },
                        })
                      }
                      placeholder="Campo JSON (ej. metrics.load o allPlayers)"
                      className="w-full rounded border border-white/10 bg-slate-900 px-2 py-1 text-[11px] text-white focus:border-sky-400 focus:outline-none"
                    />
                    <div className="grid grid-cols-2 gap-1.5">
                      <select
                        value={rule.when.op}
                        onChange={(e) =>
                          handleUpdateRule(idx, {
                            when: { ...rule.when, op: e.target.value as RuleOperator },
                          })
                        }
                        className="rounded border border-white/10 bg-slate-900 px-1.5 py-1 text-[11px] text-slate-200 focus:border-sky-400 focus:outline-none"
                      >
                        {OPERATORS.map((op) => (
                          <option key={op} value={op}>
                            {RULE_OPERATOR_LABELS[op]}
                          </option>
                        ))}
                      </select>
                      <input
                        type="text"
                        value={String(rule.when.value ?? '')}
                        onChange={(e) =>
                          handleUpdateRule(idx, {
                            when: { ...rule.when, value: coerceRuleValue(e.target.value) },
                          })
                        }
                        placeholder="Valor esperado"
                        className="rounded border border-white/10 bg-slate-900 px-2 py-1 text-[11px] text-white focus:border-sky-400 focus:outline-none"
                      />
                    </div>
                    {isArrayOp ? (
                      <div className="grid grid-cols-2 gap-1.5 pt-0.5">
                        <input
                          type="text"
                          value={rule.when.subField ?? ''}
                          onChange={(e) =>
                            handleUpdateRule(idx, {
                              when: { ...rule.when, subField: e.target.value || undefined },
                            })
                          }
                          placeholder="Sub-campo (ej. championName)"
                          className="rounded border border-white/10 bg-slate-900 px-2 py-1 text-[11px] text-white focus:border-sky-400 focus:outline-none"
                        />
                        <select
                          value={rule.when.subOp ?? 'eq'}
                          onChange={(e) =>
                            handleUpdateRule(idx, {
                              when: {
                                ...rule.when,
                                subOp: e.target.value as Exclude<
                                  RuleOperator,
                                  'anyMatch' | 'allMatch'
                                >,
                              },
                            })
                          }
                          className="rounded border border-white/10 bg-slate-900 px-1.5 py-1 text-[11px] text-slate-200 focus:border-sky-400 focus:outline-none"
                        >
                          {SUB_OPERATORS.map((op) => (
                            <option key={op} value={op}>
                              {RULE_OPERATOR_LABELS[op]}
                            </option>
                          ))}
                        </select>
                      </div>
                    ) : null}
                  </div>

                  {/* ENTONCES (THEN) */}
                  <div className="space-y-1.5 rounded-lg border border-white/10 bg-slate-950/70 p-2">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-emerald-300">
                      ENTONCES (Resultado)
                    </div>
                    <div className="grid grid-cols-[1fr_auto] gap-1.5">
                      <input
                        type="text"
                        value={rule.then.label}
                        onChange={(e) =>
                          handleUpdateRule(idx, {
                            then: { ...rule.then, label: e.target.value },
                          })
                        }
                        placeholder="Etiqueta visible"
                        className="rounded border border-white/10 bg-slate-900 px-2 py-1 text-[11px] text-white focus:border-sky-400 focus:outline-none"
                      />
                      <input
                        type="color"
                        value={rule.then.color || '#38BDF8'}
                        onChange={(e) =>
                          handleUpdateRule(idx, {
                            then: { ...rule.then, color: e.target.value },
                          })
                        }
                        className="h-7 w-8 cursor-pointer rounded border border-white/10 bg-transparent p-0.5"
                        title="Color del badge"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <input
                        type="text"
                        value={rule.then.badge ?? ''}
                        onChange={(e) =>
                          handleUpdateRule(idx, {
                            then: { ...rule.then, badge: e.target.value },
                          })
                        }
                        placeholder="Badge (ej. ALERTA)"
                        className="rounded border border-white/10 bg-slate-900 px-2 py-1 text-[11px] text-white focus:border-sky-400 focus:outline-none"
                      />
                      <input
                        type="text"
                        value={rule.then.reason ?? ''}
                        onChange={(e) =>
                          handleUpdateRule(idx, {
                            then: { ...rule.then, reason: e.target.value },
                          })
                        }
                        placeholder="Motivo / Tooltip"
                        className="rounded border border-white/10 bg-slate-900 px-2 py-1 text-[11px] text-white focus:border-sky-400 focus:outline-none"
                      />
                    </div>
                  </div>
                </div>
              );
            })}

            <button
              type="button"
              onClick={handleAddRule}
              className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-sky-400/40 bg-sky-500/10 py-2 text-xs font-semibold text-sky-200 transition hover:bg-sky-500/20"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Añadir regla Si / Entonces</span>
            </button>
          </div>
        )
      ) : (
        <textarea
          value={rulesJson}
          onChange={(e) => onChange(e.target.value)}
          spellCheck={false}
          placeholder={JSON.stringify(DEFAULT_RULES_DOCUMENT, null, 2)}
          className="min-h-[300px] flex-1 resize-none rounded-xl border border-white/15 bg-slate-950 p-3 font-mono text-[11px] leading-relaxed text-sky-100 placeholder-slate-600 focus:border-sky-400 focus:outline-none"
        />
      )}
    </div>
  );
}
