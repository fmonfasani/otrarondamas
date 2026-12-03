import { BASELINE_HASH } from './design-tokens.registry';
import { DraftError, applyChanges, cssOf, diffOf, effectiveValues, reportOf } from './design-draft';

const base = effectiveValues(null);

describe('DSM Stage 3 — draft rules', () => {
  it('the effective values of no version are the baseline, with the baseline hash', () => {
    expect(cssOf(base).hash).toBe(BASELINE_HASH);
  });

  it('a stored version only overrides known tokens; new registry tokens keep the baseline', () => {
    const v = effectiveValues({ '--action-primary': '#c0603f', '--nope': '#000' });
    expect(v['--action-primary']).toBe('#c0603f');
    expect(v['--nope']).toBeUndefined();
    expect(v['--text-primary']).toBe(base['--text-primary']);
  });

  it('accepts a color as hex, mix or reference', () => {
    const v = applyChanges(base, {
      '--action-primary': '#c0603f',
      '--action-secondary': 'var(--tone-blue-fg)',
      '--tone-red-fg': 'color-mix(in oklch, var(--action-primary) 80%, #141413)',
    });
    expect(v['--action-secondary']).toBe('var(--tone-blue-fg)');
  });

  it.each([
    ['--nope', '#fff', /no existe/],
    ['--space-16', '20px', /fijo/],
    ['--action-primary', '12px', /no permitido/],
    ['--radius-card', '#fff', /no permitido/],
    ['--action-primary', 'red; } body{display:none', /no permitido/],
    ['--action-primary', 'url(https://x)', /no permitido/],
    ['--action-primary', 'var(--action-primary)', /sí mismo/],
    ['--action-primary', 42, /inválido/],
  ])('rejects %s = %p', (k, value, msg) => {
    expect(() => applyChanges(base, { [k]: value })).toThrow(DraftError);
    expect(() => applyChanges(base, { [k]: value })).toThrow(msg);
  });

  it('rejects a reference to an unknown token when generating the CSS', () => {
    const v = applyChanges(base, { '--action-secondary': 'var(--does-not-exist)' });
    expect(() => cssOf(v)).toThrow(/unknown/);
  });

  it('reports changed keys and blocks an unreadable draft', () => {
    const ok = reportOf(applyChanges(base, { '--action-secondary': '#5a8bbc' }), base);
    expect(ok).toMatchObject({ changed: ['--action-secondary'], publishable: true });
    const bad = reportOf(applyChanges(base, { '--text-primary': '#dddddd' }), base);
    expect(bad.publishable).toBe(false);
    expect(reportOf(base, base).publishable).toBe(false);
  });

  it('diffs only the changed keys for the audit trail', () => {
    const after = applyChanges(base, { '--action-primary': '#c0603f' });
    expect(diffOf(base, after)).toEqual({
      anteriores: { '--action-primary': base['--action-primary'] },
      posteriores: { '--action-primary': '#c0603f' },
    });
  });
});
