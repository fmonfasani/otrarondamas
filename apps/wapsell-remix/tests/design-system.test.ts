import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  changesFromForm,
  currentValue,
  editableName,
  groupTokens,
  isPaintable,
  parseDesignView,
  pickerHex,
  previewStyle,
  type DesignToken,
} from '../app/utils/design-system';
import { loader as designTokensLoader, resetDesignTokensCache } from '../app/routes/design-tokens[.]css';

const tok = (cssVar: string, type: DesignToken['type'], published = '#fff'): DesignToken => ({
  key: cssVar.slice(2).replace(/-/g, '.'),
  cssVar,
  type,
  kind: type === 'dimension' ? 'dimension' : type === 'font-family' ? 'font' : 'color',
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

describe('DSM Stage 3 — editor helpers', () => {
  const t = (cssVar: string, extra: Partial<DesignToken> = {}): DesignToken => ({
    key: cssVar.slice(2),
    cssVar,
    type: 'color',
    kind: 'color',
    layer: 'primitive',
    impact: 'medium',
    editable: true,
    baseline: '#111111',
    published: '#111111',
    ...extra,
  });

  it('only sends values that change, never fixed tokens', () => {
    const tokens = [
      t('--a'),
      t('--b', { draft: '#222222' }),
      t('--space-16', { type: 'dimension', kind: 'dimension', editable: false, published: '16px', baseline: '16px' }),
    ];
    const form = new FormData();
    form.set('v:--a', ' #111111 ');
    form.set('v:--b', '#333333');
    form.set('v:--space-16', '20px');
    expect(changesFromForm(form, tokens)).toEqual({ '--b': '#333333' });
  });

  it('reads the editor value from the draft first', () => {
    expect(currentValue(t('--a', { draft: '#abcdef' }))).toBe('#abcdef');
    expect(currentValue(t('--a'))).toBe('#111111');
  });

  it('gives the color picker a full hex only', () => {
    expect(pickerHex('#D97757')).toBe('#d97757');
    expect(pickerHex('#abc')).toBe('#aabbcc');
    expect(pickerHex('var(--x)')).toBeNull();
  });

  it('scopes a preview with inline custom properties', () => {
    expect(previewStyle([t('--a', { draft: '#000000' }), t('--b')], (x) => x.draft)).toEqual({ '--a': '#000000' });
  });
});

describe('DSM Stage 3 — /design-tokens.css', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    resetDesignTokensCache();
  });
  const serve = async (body: string, ok = true) => {
    process.env.API_BASE_URL = 'http://api.test';
    vi.stubGlobal('fetch', vi.fn(async () => new Response(body, { status: ok ? 200 : 500 })));
    resetDesignTokensCache();
    const r = await designTokensLoader();
    return { r, text: await r.text() };
  };

  it('passes on the published sheet as same-origin CSS', async () => {
    const { r, text } = await serve(":root{--action-primary:#c0603f;--font-sans:'Inter', sans-serif;}\n");
    expect(text).toContain('--action-primary:#c0603f;');
    expect(r.headers.get('content-type')).toMatch(/text\/css/);
  });

  it.each([
    ':root{--a:red;} body{display:none}',
    '<script>alert(1)</script>',
    ':root{--a:url(https://x);}@import "x";',
  ])('serves an empty sheet instead of %p', async (body) => {
    expect((await serve(body)).text).toBe('');
  });

  it('serves an empty sheet when the API fails (the bundled values stay)', async () => {
    expect((await serve('', false)).text).toBe('');
  });
});
