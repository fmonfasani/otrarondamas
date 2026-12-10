/**
 * DSM — preset looks the platform team can load into the draft in one click (Owner, 2026-12-03).
 * Each preset is a set of changes over the registry baseline; loading one never publishes it:
 * it goes to the draft, where the usual checks, preview and phone code (D-19) apply.
 */
export interface DesignPreset {
  id: string;
  name: string;
  description: string;
  /** Changes over the registry baseline (empty = the baseline itself). */
  changes: Readonly<Record<string, string>>;
}

export const DESIGN_PRESETS: readonly DesignPreset[] = [
  {
    id: 'clasico',
    name: 'Wapsell clásico',
    description: 'Terracota #d97757 y celeste #6a9bcc: los valores con los que arrancó el sistema.',
    changes: {},
  },
  {
    id: 'salmon',
    name: 'Salmón suave',
    description:
      'Principal coral #f48771; botón principal coral clarito #fde4df con letra coral oscura #a8463a; secundario celeste claro con borde azul.',
    changes: {
      '--action-primary': '#f48771',
      '--action-primary-strong': 'color-mix(in oklch, var(--action-primary) 55%, #141413)',
      '--action-primary-600': 'color-mix(in oklch, var(--action-primary) 66%, #141413)',
      '--button-primary-bg': '#fde4df',
      '--button-primary-fg': '#a8463a',
      '--tone-blue-bg': '#d6eafa',
    },
  },
  {
    id: 'alto-contraste',
    name: 'Alto contraste',
    description: 'Terracota oscuro con texto claro, textos secundarios y bordes más marcados.',
    changes: {
      '--action-primary': '#a8452c',
      '--on-action-primary': 'var(--surface-card)',
      '--button-primary-fg': 'var(--surface-card)',
      '--action-primary-strong': 'color-mix(in oklch, var(--action-primary) 85%, #141413)',
      '--action-primary-hover': 'color-mix(in oklch, var(--action-primary) 88%, #141413)',
      '--text-secondary': 'color-mix(in oklch, #77746d 55%, #141413)',
      '--border-default': '#cfc9bd',
      '--border-strong': '#57544e',
    },
  },
];

export const PRESETS_BY_ID = new Map(DESIGN_PRESETS.map((p) => [p.id, p]));
