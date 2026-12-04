import { createHash } from 'node:crypto';
import { checkTokens, type CheckResult } from './design-contrast';
import {
  REGISTRY,
  generateCss,
  kindOf,
  typeOf,
  type TokenDefinition,
  type TokenKind,
  type TokenType,
} from './design-tokens.registry';

const KIND_NAMES: Record<TokenKind, string> = {
  color: 'un color',
  dimension: 'una medida',
  font: 'una tipografía',
};

/**
 * DSM-WAPSELL-001 Stage 3 — pure rules of a draft: which changes are allowed, the effective
 * values of a version and whether it may be published. No database here.
 */

const COLOR_TYPES: readonly TokenType[] = ['color', 'color-mix', 'alias'];
const BY_VAR = new Map(REGISTRY.map((t) => [t.cssVar, t]));
export const MAX_CHANGES = 200;
export const MAX_VALUE_LENGTH = 120;

export class DraftError extends Error {
  constructor(
    message: string,
    readonly cssVar?: string,
  ) {
    super(message);
  }
}

/** The types a token may take: a color stays a color (hex, mix or reference to a color); a size
 *  stays a size (px or reference to a size); a font list stays a font list. */
function allowedTypes(def: TokenDefinition): readonly TokenType[] {
  if (def.kind === 'color') return COLOR_TYPES;
  if (def.kind === 'dimension') return ['dimension', 'alias'];
  return ['font-family'];
}

/** Effective values of a stored version: registry baseline, overlaid with the stored values. */
export function effectiveValues(
  stored: Readonly<Record<string, unknown>> | null,
): Record<string, string> {
  const values: Record<string, string> = {};
  for (const t of REGISTRY) {
    const v = stored?.[t.cssVar];
    values[t.cssVar] = typeof v === 'string' ? v : t.value;
  }
  return values;
}

/**
 * Validates the requested changes against the registry and returns the merged values.
 * Throws DraftError naming the token on the first invalid change.
 */
export function applyChanges(
  base: Readonly<Record<string, string>>,
  changes: Readonly<Record<string, unknown>>,
): Record<string, string> {
  const entries = Object.entries(changes ?? {});
  if (entries.length > MAX_CHANGES) throw new DraftError('Demasiados cambios en un solo borrador.');
  const next = { ...base };
  for (const [cssVar, raw] of entries) {
    const def = BY_VAR.get(cssVar);
    if (!def) throw new DraftError(`${cssVar} no existe en el registro.`, cssVar);
    if (def.editable === false)
      throw new DraftError(`${cssVar} es fijo y no se puede cambiar.`, cssVar);
    if (typeof raw !== 'string' || raw.length > MAX_VALUE_LENGTH)
      throw new DraftError(`Valor inválido para ${cssVar}.`, cssVar);
    const value = raw.trim();
    const type = typeOf(value);
    if (!type || !allowedTypes(def).includes(type))
      throw new DraftError(`Valor no permitido para ${cssVar}: ${value}`, cssVar);
    if (type === 'alias' && value === `var(${cssVar})`)
      throw new DraftError(`${cssVar} no puede apuntarse a sí mismo.`, cssVar);
    next[cssVar] = value;
  }
  // Every reference must end in the same kind of value (a color never points at a size).
  const all = new Map(Object.entries(next));
  for (const [cssVar] of entries) {
    const def = BY_VAR.get(cssVar)!;
    if (kindOf(next[cssVar], all) !== def.kind)
      throw new DraftError(`${cssVar} tiene que seguir siendo ${KIND_NAMES[def.kind]}.`, cssVar);
  }
  return next;
}

export interface VersionCss {
  css: string;
  hash: string;
}

/** The stylesheet of a set of values (validated again by the generator). */
export function cssOf(values: Readonly<Record<string, string>>): VersionCss {
  const css = generateCss(
    REGISTRY.map((t) => ({
      ...t,
      value: values[t.cssVar],
      type: typeOf(values[t.cssVar]) ?? t.type,
    })),
  );
  return { css, hash: createHash('sha256').update(css).digest('hex').slice(0, 16) };
}

export interface DraftReport {
  checks: CheckResult[];
  failed: CheckResult[];
  changed: string[];
  publishable: boolean;
}

/** Contrast/distance report plus the keys that differ from the published values. */
export function reportOf(
  values: Readonly<Record<string, string>>,
  published: Readonly<Record<string, string>>,
): DraftReport {
  const checks = checkTokens(values);
  const failed = checks.filter((c) => !c.ok);
  const changed = REGISTRY.map((t) => t.cssVar).filter((k) => values[k] !== published[k]);
  return { checks, failed, changed, publishable: failed.length === 0 && changed.length > 0 };
}

/** Old/new of the changed keys, for the audit trail. */
export function diffOf(
  before: Readonly<Record<string, string>>,
  after: Readonly<Record<string, string>>,
) {
  const anteriores: Record<string, string> = {};
  const posteriores: Record<string, string> = {};
  for (const t of REGISTRY) {
    if (before[t.cssVar] !== after[t.cssVar]) {
      anteriores[t.cssVar] = before[t.cssVar];
      posteriores[t.cssVar] = after[t.cssVar];
    }
  }
  return { anteriores, posteriores };
}

/** D-19 (Owner, 2026-12-02): a code from the phone is asked again after 10 minutes. */
export const STEP_UP_WINDOW_MS = 10 * 60 * 1000;
