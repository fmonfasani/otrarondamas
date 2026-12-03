/** DSM-WAPSELL-001 Stage 2 — shapes of the platform-admin design-system API and pure helpers. */

export interface DesignToken {
  key: string;
  cssVar: string;
  type: 'color' | 'color-mix' | 'alias' | 'dimension' | 'font-family';
  /** What the value is once references are followed. */
  kind: 'color' | 'dimension' | 'font';
  layer: 'primitive' | 'semantic';
  impact: 'low' | 'medium' | 'critical';
  editable: boolean | 'restricted';
  baseline: string;
  published: string | null;
  draft?: string | null;
}

export interface DesignRegistry {
  baselineHash: string;
  published: { number: number; cssHash: string; publishedAt: string | null } | null;
  draft: DesignDraft | null;
  /** Preset looks that can be loaded into the draft (Owner, 2026-12-03). */
  presets: DesignPreset[];
  tokens: DesignToken[];
}

export interface DesignPreset {
  id: string;
  name: string;
  description: string;
  changedKeys: number;
}

export interface DesignVersion {
  number: number;
  status: 'DRAFT' | 'PUBLISHED' | 'SUPERSEDED';
  isBaseline: boolean;
  note: string | null;
  cssHash: string;
  createdAt: string;
  publishedAt: string | null;
  changedKeys: number;
}

export type DesignView = 'tokens' | 'editar' | 'componentes' | 'historial';
export const DESIGN_VIEWS: Array<[DesignView, string]> = [
  ['tokens', 'Valores'],
  ['editar', 'Borrador'],
  ['componentes', 'Componentes'],
  ['historial', 'Historial'],
];
export const parseDesignView = (value: string | null): DesignView =>
  value === 'editar' || value === 'componentes' || value === 'historial' ? value : 'tokens';

const FAMILY_NAMES: Record<string, string> = {
  action: 'Acciones',
  text: 'Texto',
  background: 'Fondos',
  surface: 'Superficies',
  border: 'Bordes',
  status: 'Estados',
  tone: 'Tonos de íconos y chips',
  on: 'Texto sobre acciones',
  space: 'Espacios',
  radius: 'Bordes redondeados',
  feedback: 'Avisos',
  label: 'Etiquetas de estado',
  font: 'Tipografía',
  metric: 'Tarjetas de métricas',
  icon: 'Contenedor de íconos',
  button: 'Botones',
  badge: 'Chips y píldoras',
  tabs: 'Pestañas',
};

/** Groups by family (first part of the name), keeping the registry order. */
export function groupTokens(tokens: DesignToken[], query = '') {
  const q = query.trim().toLowerCase();
  const groups = new Map<string, DesignToken[]>();
  for (const t of tokens) {
    if (q && !t.cssVar.includes(q) && !t.published?.toLowerCase().includes(q)) continue;
    const family = t.key.split('.')[0];
    groups.set(family, [...(groups.get(family) ?? []), t]);
  }
  return [...groups].map(([family, items]) => ({
    family,
    name: FAMILY_NAMES[family] ?? family,
    items,
  }));
}

export const EDITABLE_NAMES = {
  true: 'Editable',
  false: 'Fijo',
  restricted: 'Con control de contraste',
} as const;
export const editableName = (e: DesignToken['editable']) => EDITABLE_NAMES[String(e) as 'true'];

export const VERSION_STATUS_NAMES: Record<DesignVersion['status'], string> = {
  DRAFT: 'Borrador',
  PUBLISHED: 'Publicada',
  SUPERSEDED: 'Reemplazada',
};

/** A value the browser can paint as a swatch (colors and references to colors). */
export const isPaintable = (t: DesignToken) => t.kind === 'color';

// ------------------------------------------------------------------ Stage 3: draft and publish

export interface DesignCheck {
  id: string;
  label: string;
  value: number;
  min: number;
  ok: boolean;
  tokens: string[];
}

export interface DesignDraft {
  number: number;
  createdAt: string;
  note: string | null;
  checks: DesignCheck[];
  failed: DesignCheck[];
  changed: string[];
  publishable: boolean;
}

/** The value a token has in the editor: the draft's if one is open, else the published one. */
export const currentValue = (t: DesignToken) => t.draft ?? t.published ?? t.baseline;

/**
 * Only the fields that change something: `v:<cssVar>` inputs whose trimmed value differs from
 * the current one, for tokens that may be edited. The API validates every value again.
 */
export function changesFromForm(form: FormData, tokens: DesignToken[]): Record<string, string> {
  const changes: Record<string, string> = {};
  for (const t of tokens) {
    if (t.editable === false) continue;
    const raw = form.get(`v:${t.cssVar}`);
    if (typeof raw !== 'string') continue;
    const value = raw.trim();
    if (value && value !== currentValue(t)) changes[t.cssVar] = value;
  }
  return changes;
}

/** Inline custom properties to preview a set of values inside one container (§9.4). */
export function previewStyle(tokens: DesignToken[], pick: (t: DesignToken) => string | null | undefined) {
  const style: Record<string, string> = {};
  for (const t of tokens) {
    const v = pick(t);
    if (v) style[t.cssVar] = v;
  }
  return style;
}

/** A plain hex the native color picker can show; null for mixes and references. */
export const pickerHex = (value: string) =>
  /^#[0-9a-f]{6}$/i.test(value) ? value.toLowerCase() : /^#[0-9a-f]{3}$/i.test(value)
    ? `#${[...value.slice(1)].map((c) => c + c).join('')}`.toLowerCase()
    : null;

export const formatCheck = (c: DesignCheck) =>
  c.id.startsWith('status:') ? `distancia ${c.value} (mínimo ${c.min})` : `${c.value}:1 (mínimo ${c.min}:1)`;
