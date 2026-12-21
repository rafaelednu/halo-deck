export type RuleOperator =
  | 'eq'
  | 'neq'
  | 'gt'
  | 'lt'
  | 'includes'
  | 'anyMatch'
  | 'allMatch';

export interface RuleCondition {
  field: string;
  op: RuleOperator;
  value: unknown;
  /** Optional nested condition used by anyMatch / allMatch over object arrays */
  subField?: string;
  subOp?: Exclude<RuleOperator, 'anyMatch' | 'allMatch'>;
}

export interface RuleAction {
  label: string;
  badge?: string;
  color?: string;
  reason?: string;
}

export interface DeclarativeRule {
  id: string;
  name: string;
  enabled?: boolean;
  when: RuleCondition;
  then: RuleAction;
}

export interface RulesDocument {
  version: number;
  rules: DeclarativeRule[];
}

export interface EvaluatedRuleMatch {
  ruleId: string;
  name: string;
  action: RuleAction;
}

export const RULE_OPERATOR_LABELS: Record<RuleOperator, string> = {
  eq: 'es igual a (=)',
  neq: 'es distinto de (≠)',
  gt: 'mayor que (>)',
  lt: 'menor que (<)',
  includes: 'contiene',
  anyMatch: 'alguno cumple (anyMatch)',
  allMatch: 'todos cumplen (allMatch)',
};

export const DEFAULT_RULES_DOCUMENT: RulesDocument = {
  version: 1,
  rules: [
    {
      id: 'rule-high-value',
      name: 'Alerta de valor alto',
      enabled: true,
      when: {
        field: 'metrics.load',
        op: 'gt',
        value: 80,
      },
      then: {
        label: 'Carga elevada',
        badge: 'ALERTA',
        color: '#F59E0B',
        reason: 'Superó el umbral de 80%',
      },
    },
    {
      id: 'rule-online',
      name: 'Estado operativo',
      enabled: true,
      when: {
        field: 'status',
        op: 'eq',
        value: 'online',
      },
      then: {
        label: 'Servicio en línea',
        badge: 'OK',
        color: '#34D399',
        reason: 'Respuesta correcta del endpoint',
      },
    },
  ],
};

/**
 * Resolves a dot-separated path (e.g. "player.stats.kda" or "items.0.name") on any JSON object.
 */
export function getByPath(data: unknown, path: string): unknown {
  const clean = path.trim();
  if (!clean) return data;
  const parts = clean.split('.').filter(Boolean);
  let current: unknown = data;
  for (const part of parts) {
    if (current === null || current === undefined) return undefined;
    if (Array.isArray(current)) {
      const idx = Number(part);
      if (Number.isInteger(idx) && idx >= 0 && idx < current.length) {
        current = current[idx];
      } else {
        // Project property across array items for convenience
        current = current.map((item) =>
          item && typeof item === 'object' ? (item as Record<string, unknown>)[part] : undefined
        );
      }
    } else if (typeof current === 'object') {
      current = (current as Record<string, unknown>)[part];
    } else {
      return undefined;
    }
  }
  return current;
}

function toComparableNumber(val: unknown): number | null {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string' && val.trim() !== '') {
    const parsed = Number(val);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

function evaluateLeafOp(
  actual: unknown,
  op: Exclude<RuleOperator, 'anyMatch' | 'allMatch'>,
  expected: unknown
): boolean {
  switch (op) {
    case 'eq': {
      const aNum = toComparableNumber(actual);
      const bNum = toComparableNumber(expected);
      if (aNum !== null && bNum !== null) return aNum === bNum;
      return String(actual ?? '').toLowerCase() === String(expected ?? '').toLowerCase();
    }
    case 'neq': {
      const aNum = toComparableNumber(actual);
      const bNum = toComparableNumber(expected);
      if (aNum !== null && bNum !== null) return aNum !== bNum;
      return String(actual ?? '').toLowerCase() !== String(expected ?? '').toLowerCase();
    }
    case 'gt': {
      const aNum = toComparableNumber(actual);
      const bNum = toComparableNumber(expected);
      return aNum !== null && bNum !== null && aNum > bNum;
    }
    case 'lt': {
      const aNum = toComparableNumber(actual);
      const bNum = toComparableNumber(expected);
      return aNum !== null && bNum !== null && aNum < bNum;
    }
    case 'includes': {
      if (Array.isArray(actual)) {
        const needle = String(expected ?? '').toLowerCase();
        return actual.some((item) => String(item ?? '').toLowerCase().includes(needle));
      }
      if (typeof actual === 'string') {
        return actual.toLowerCase().includes(String(expected ?? '').toLowerCase());
      }
      return false;
    }
  }
}

export function evaluateCondition(data: unknown, condition: RuleCondition): boolean {
  const actual = getByPath(data, condition.field);
  if (condition.op === 'anyMatch' || condition.op === 'allMatch') {
    if (!Array.isArray(actual) || actual.length === 0) return false;
    const subOp = condition.subOp ?? 'eq';
    const checkItem = (item: unknown) => {
      const target = condition.subField ? getByPath(item, condition.subField) : item;
      return evaluateLeafOp(target, subOp, condition.value);
    };
    return condition.op === 'anyMatch' ? actual.some(checkItem) : actual.every(checkItem);
  }
  return evaluateLeafOp(actual, condition.op, condition.value);
}

export function evaluateRules(data: unknown, doc: RulesDocument): EvaluatedRuleMatch[] {
  if (!doc || !Array.isArray(doc.rules)) return [];
  const matches: EvaluatedRuleMatch[] = [];
  for (const rule of doc.rules) {
    if (rule.enabled === false) continue;
    if (!rule.when || typeof rule.when.field !== 'string') continue;
    try {
      if (evaluateCondition(data, rule.when)) {
        matches.push({
          ruleId: rule.id,
          name: rule.name,
          action: rule.then,
        });
      }
    } catch {
      // Ignore malformed single rule without crashing evaluation
    }
  }
  return matches;
}

const VALID_OPS = new Set<RuleOperator>([
  'eq',
  'neq',
  'gt',
  'lt',
  'includes',
  'anyMatch',
  'allMatch',
]);

export function parseRulesDocument(raw: unknown): {
  doc: RulesDocument;
  error: string | null;
} {
  if (raw === undefined || raw === null || raw === '') {
    return { doc: DEFAULT_RULES_DOCUMENT, error: null };
  }
  let parsed: unknown = raw;
  if (typeof raw === 'string') {
    try {
      parsed = JSON.parse(raw);
    } catch (err) {
      return {
        doc: DEFAULT_RULES_DOCUMENT,
        error: err instanceof Error ? `JSON inválido: ${err.message}` : 'JSON de reglas inválido.',
      };
    }
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return {
      doc: DEFAULT_RULES_DOCUMENT,
      error: 'El documento de reglas debe ser un objeto JSON con "rules": [...].',
    };
  }
  const obj = parsed as Record<string, unknown>;
  if (!Array.isArray(obj.rules)) {
    return {
      doc: DEFAULT_RULES_DOCUMENT,
      error: 'Falta el arreglo "rules" en el JSON.',
    };
  }

  const normalized: DeclarativeRule[] = [];
  for (let i = 0; i < obj.rules.length; i++) {
    const r = obj.rules[i];
    if (!r || typeof r !== 'object') continue;
    const rec = r as Record<string, unknown>;
    const when = rec.when as Record<string, unknown> | undefined;
    const then = rec.then as Record<string, unknown> | undefined;
    if (!when || typeof when.field !== 'string' || !VALID_OPS.has(when.op as RuleOperator)) {
      return {
        doc: DEFAULT_RULES_DOCUMENT,
        error: `Regla #${i + 1}: "when" requiere field y op válido (${Array.from(VALID_OPS).join(', ')}).`,
      };
    }
    if (!then || typeof then.label !== 'string') {
      return {
        doc: DEFAULT_RULES_DOCUMENT,
        error: `Regla #${i + 1}: "then.label" es obligatorio.`,
      };
    }
    normalized.push({
      id: typeof rec.id === 'string' && rec.id.trim() ? rec.id.trim() : `rule-${i + 1}`,
      name: typeof rec.name === 'string' && rec.name.trim() ? rec.name.trim() : `Regla ${i + 1}`,
      enabled: rec.enabled !== false,
      when: {
        field: when.field,
        op: when.op as RuleOperator,
        value: when.value,
        subField: typeof when.subField === 'string' ? when.subField : undefined,
        subOp:
          typeof when.subOp === 'string' &&
          VALID_OPS.has(when.subOp as RuleOperator) &&
          when.subOp !== 'anyMatch' &&
          when.subOp !== 'allMatch'
            ? (when.subOp as Exclude<RuleOperator, 'anyMatch' | 'allMatch'>)
            : undefined,
      },
      then: {
        label: then.label,
        badge: typeof then.badge === 'string' ? then.badge : undefined,
        color: typeof then.color === 'string' ? then.color : undefined,
        reason: typeof then.reason === 'string' ? then.reason : undefined,
      },
    });
  }

  return {
    doc: {
      version: typeof obj.version === 'number' ? obj.version : 1,
      rules: normalized,
    },
    error: null,
  };
}
