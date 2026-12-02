import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { readRootTokens } from './css-root';
import { BASELINE_TOKENS } from './design-tokens.snapshot';
import { BASELINE_CSS, generateCss, REGISTRY, typeOf } from './design-tokens.registry';

const WAPSELL_CSS = resolve(process.cwd(), '../wapsell-remix/app/styles/wapsell.css');

describe('DSM Stage 1 — token registry', () => {
  it('DSM-AC-01: the snapshot equals the :root of wapsell.css (run scripts/dsm-snapshot.mjs if not)', () => {
    expect(BASELINE_TOKENS).toEqual(readRootTokens(readFileSync(WAPSELL_CSS, 'utf8')));
  });

  it('every token is classified and keeps its exact value', () => {
    expect(REGISTRY).toHaveLength(BASELINE_TOKENS.length);
    for (const [i, [name, value]] of BASELINE_TOKENS.entries()) {
      expect(REGISTRY[i]).toMatchObject({ cssVar: name, value });
    }
  });

  it('the generated CSS re-reads into the same tokens (no value changes)', () => {
    expect(readRootTokens(BASELINE_CSS)).toEqual(BASELINE_TOKENS.map(([n, v]) => [n, v]));
  });

  it('text, focus and status tokens are critical and restricted', () => {
    const t = (n: string) => REGISTRY.find((r) => r.cssVar === n);
    expect(t('--text-primary')).toMatchObject({ impact: 'critical', editable: 'restricted' });
    expect(t('--border-focus')).toMatchObject({ impact: 'critical', editable: 'restricted' });
    expect(t('--status-danger-fg')).toMatchObject({ impact: 'critical' });
    expect(t('--space-16')).toMatchObject({ editable: false });
    expect(t('--action-primary')).toMatchObject({ type: 'color', editable: true });
  });

  it.each([
    'url(https://x)',
    'red; } body { display:none',
    '#d97757; color: red',
    'expression(alert(1))',
    '</style><script>',
    '12em',
    'color-mix(in srgb, #fff 50%, #000)',
  ])('rejects %p', (value) => {
    expect(typeOf(value)).toBeNull();
    expect(() => generateCss([{ ...REGISTRY[0], value }])).toThrow();
  });

  it('rejects an alias to an unknown token', () => {
    expect(() => generateCss([{ ...REGISTRY[0], value: 'var(--nope)', type: 'alias' }])).toThrow(/unknown/);
  });
});
