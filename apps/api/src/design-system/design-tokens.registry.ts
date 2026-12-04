import { createHash } from 'node:crypto';
import { BASELINE_TOKENS } from './design-tokens.snapshot';

/**
 * DSM Stage 1 (DSM-WAPSELL-001 §10): the token registry. Values = the compiled baseline
 * (wapsell.css :root, via the generated snapshot); metadata is derived from the name so every
 * existing token is classified without hand-copying values. Read-only in this stage.
 */
export type TokenType = 'color' | 'color-mix' | 'alias' | 'dimension' | 'font-family';
export type TokenLayer = 'primitive' | 'semantic';
export type TokenImpact = 'low' | 'medium' | 'critical';
/** What the value is once references are followed: drafts may only keep the same kind. */
export type TokenKind = 'color' | 'dimension' | 'font';

export interface TokenDefinition {
  key: string;
  cssVar: string;
  value: string;
  type: TokenType;
  kind: TokenKind;
  layer: TokenLayer;
  impact: TokenImpact;
  /** false = fixed scale; 'restricted' = needs contrast checks before publishing (§13). */
  editable: boolean | 'restricted';
}

const HEX = /^#[0-9a-f]{3}(?:[0-9a-f]{3})?(?:[0-9a-f]{2})?$/i;
const PX = /^\d+(?:\.\d+)?px$/;
const VAR = /^var\(--[a-z0-9-]+\)$/;
const OPERAND = String.raw`(?:#[0-9a-fA-F]{3,8}|var\(--[a-z0-9-]+\))`;
const MIX = new RegExp(String.raw`^color-mix\(in oklch, ${OPERAND} \d{1,3}%, ${OPERAND}\)$`);
const FONT = /^(?:'[A-Za-z ]+'|[a-z-]+)(?:, (?:'[A-Za-z ]+'|[a-z-]+))*$/;

/** The value grammar of §13: anything else is rejected, never emitted. */
export function typeOf(value: string): TokenType | null {
  if (HEX.test(value)) return 'color';
  if (PX.test(value)) return 'dimension';
  if (VAR.test(value)) return 'alias';
  if (MIX.test(value)) return 'color-mix';
  if (FONT.test(value)) return 'font-family';
  return null;
}

const CRITICAL = [/^--text-/, /^--border-focus$/, /^--status-/, /^--on-action-/];
const FIXED = [/^--space-/];

function define(cssVar: string, value: string): Omit<TokenDefinition, 'kind'> {
  const type = typeOf(value);
  if (!type) throw new Error(`Token ${cssVar} has a value outside the allowed grammar: ${value}`);
  const critical = CRITICAL.some((r) => r.test(cssVar));
  return {
    key: cssVar.slice(2).replace(/-/g, '.'),
    cssVar,
    value,
    type,
    layer: type === 'alias' || type === 'color-mix' ? 'semantic' : 'primitive',
    impact: critical ? 'critical' : /^--(space|radius)-/.test(cssVar) ? 'low' : 'medium',
    editable: FIXED.some((r) => r.test(cssVar)) ? false : critical ? 'restricted' : true,
  };
}

/** The kind of a value, following var() references through the given values. */
export function kindOf(
  value: string,
  values: ReadonlyMap<string, string>,
  depth = 0,
): TokenKind | null {
  const type = typeOf(value);
  if (type === 'color' || type === 'color-mix') return 'color';
  if (type === 'dimension') return 'dimension';
  if (type === 'font-family') return 'font';
  if (type === 'alias' && depth < 10) {
    const target = values.get(value.slice(4, -1));
    return target === undefined ? null : kindOf(target, values, depth + 1);
  }
  return null;
}

const BASELINE_VALUES = new Map(BASELINE_TOKENS.map(([n, v]) => [n, v] as [string, string]));

export const REGISTRY: readonly TokenDefinition[] = BASELINE_TOKENS.map(([n, v]) => {
  const kind = kindOf(v, BASELINE_VALUES);
  if (!kind) throw new Error(`Token ${n} does not resolve to a color, a size or a font`);
  return { ...define(n, v), kind };
});

/** `:root{--a:b;…}` built only from validated values; aliases must point at known tokens. */
export function generateCss(tokens: readonly TokenDefinition[] = REGISTRY): string {
  const names = new Set(tokens.map((t) => t.cssVar));
  for (const t of tokens) {
    if (typeOf(t.value) !== t.type) throw new Error(`Invalid value for ${t.cssVar}`);
    for (const ref of t.value.matchAll(/var\((--[a-z0-9-]+)\)/g)) {
      if (!names.has(ref[1])) throw new Error(`${t.cssVar} refers to unknown ${ref[1]}`);
    }
  }
  return `:root{${tokens.map((t) => `${t.cssVar}:${t.value};`).join('')}}\n`;
}

export const BASELINE_CSS = generateCss();
export const BASELINE_HASH = createHash('sha256').update(BASELINE_CSS).digest('hex').slice(0, 16);
