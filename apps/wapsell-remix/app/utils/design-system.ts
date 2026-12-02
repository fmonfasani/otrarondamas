/** DSM-WAPSELL-001 Stage 2 — shapes of the platform-admin design-system API and pure helpers. */

export interface DesignToken {
  key: string;
  cssVar: string;
  type: 'color' | 'color-mix' | 'alias' | 'dimension' | 'font-family';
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
  draft: { number: number; createdAt: string } | null;
  tokens: DesignToken[];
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

export type DesignView = 'tokens' | 'componentes' | 'historial';
export const DESIGN_VIEWS: Array<[DesignView, string]> = [
  ['tokens', 'Valores'],
  ['componentes', 'Componentes'],
  ['historial', 'Historial'],
];
export const parseDesignView = (value: string | null): DesignView =>
  value === 'componentes' || value === 'historial' ? value : 'tokens';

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
export const isPaintable = (t: DesignToken) =>
  t.type === 'color' || t.type === 'color-mix' || (t.type === 'alias' && !/^--(space|radius|font)-/.test(t.cssVar));
