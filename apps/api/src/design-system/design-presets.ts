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
    id: 'pastel',
    name: 'Wapsell pastel',
    description:
      'Coral, celeste, verde, durazno y amarillo suaves, con texto negro y enlaces en azul. Sin marrones: es la base del sistema.',
    changes: {},
  },
  {
    id: 'alto-contraste',
    name: 'Alto contraste',
    description:
      'La misma paleta con el botón principal azul, textos secundarios y bordes más marcados.',
    changes: {
      '--button-primary-bg': '#1f5490',
      '--button-primary-fg': 'var(--surface-card)',
      '--button-primary-border': '#1f5490',
      '--action-primary-strong': '#1f5490',
      '--action-primary-600': '#1f5490',
      '--text-secondary': 'color-mix(in oklch, #77746d 55%, #141413)',
      '--border-default': '#cfc9bd',
      '--border-strong': '#57544e',
    },
  },
];

export const PRESETS_BY_ID = new Map(DESIGN_PRESETS.map((p) => [p.id, p]));
