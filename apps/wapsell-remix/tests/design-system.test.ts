import { describe, expect, it } from 'vitest';
import { editableName, groupTokens, isPaintable, parseDesignView, type DesignToken } from '../app/utils/design-system';

const tok = (cssVar: string, type: DesignToken['type'], published = '#fff'): DesignToken => ({
  key: cssVar.slice(2).replace(/-/g, '.'),
  cssVar,
  type,
  layer: 'primitive',
  impact: 'medium',
  editable: true,
  baseline: published,
  published,
});

describe('DSM Stage 2 — design admin helpers', () => {
  const tokens = [
    tok('--action-primary', 'color', '#d97757'),
    tok('--text-primary', 'color', '#141413'),
    tok('--action-secondary', 'color', '#6a9bcc'),
    tok('--space-16', 'dimension', '16px'),
  ];

  it('groups by family keeping the registry order and names it in Spanish', () => {
    const groups = groupTokens(tokens);
    expect(groups.map((g) => g.name)).toEqual(['Acciones', 'Texto', 'Espacios']);
    expect(groups[0].items.map((t) => t.cssVar)).toEqual(['--action-primary', '--action-secondary']);
  });

  it('filters by name or value', () => {
    expect(groupTokens(tokens, '#D97757')[0].items).toHaveLength(1);
    expect(groupTokens(tokens, 'space')).toHaveLength(1);
    expect(groupTokens(tokens, 'nada')).toEqual([]);
  });

  it('paints colors only and reads the view and edit labels', () => {
    expect(isPaintable(tokens[0])).toBe(true);
    expect(isPaintable(tokens[3])).toBe(false);
    expect(parseDesignView('historial')).toBe('historial');
    expect(parseDesignView('otra')).toBe('tokens');
    expect(editableName('restricted')).toBe('Con control de contraste');
    expect(editableName(false)).toBe('Fijo');
  });
});
