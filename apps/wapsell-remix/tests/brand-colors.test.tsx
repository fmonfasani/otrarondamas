import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ok, runRoute, sessionCookie, stubApi, toResponse } from './helpers/route';
import { BrandMark } from '../app/components/brand/BrandMark';
import { ColorMixer } from '../app/components/panel/ColorMixer';
import { action } from '../app/routes/_business.panel.marca';
import { SHAPES } from '../app/utils/logo-shapes';
import { brandCss, customPalette, hexColor, type GeneratedLogo } from '../app/utils/marca';

const store = customPalette('#1d4ed8');
const mark = (logo: Partial<GeneratedLogo> | null) =>
  renderToStaticMarkup(
    <BrandMark logo={logo && { tipo: 'GENERADO', texto: 'KS', forma: 'CIRCULO', ...logo }} paleta={store} nombre="Kiosco Sol" />,
  );

// OR-B4-071 — a color of one's own and more ways to put the logo together.
describe('the colors of the brand', () => {
  it('reads a code with or without #, and nothing that is not a color', () => {
    expect(hexColor(' 1D4ED8 ')).toBe('#1d4ed8');
    expect(hexColor('#1d4')).toBeNull();
    expect(hexColor('red;}body{}')).toBeNull();
  });

  it('gives the same palette as the API, and darkens what would not be read', () => {
    expect(store?.primario).toBe('#1d4ed8');
    expect(customPalette('#FFD700')).toMatchObject({ primario: '#857000', suave: '#fffae0' });
    expect(brandCss(customPalette('#FFD700'))).toContain('--store-primary:#857000');
    const say = (value: string) => renderToStaticMarkup(<ColorMixer value={value} onChange={() => undefined} />);
    expect(say('#1d4ed8')).toContain('Se lee bien.');
    expect(say('#ffd700')).toContain('Lo oscurecimos a #857000');
  });
});

describe('the logo Wapsell draws', () => {
  it('has every shape, fill and kind of letter', () => {
    for (const forma of Object.keys(SHAPES) as GeneratedLogo['forma'][]) expect(mark({ forma })).toContain(SHAPES[forma].d);
    expect(mark({ relleno: 'SUAVE' })).toContain('fill="#e4eafa"');
    expect(mark({ relleno: 'CONTORNO' })).toContain('stroke="#1d4ed8"');
    expect(mark({ letra: 'CLASICA' })).toContain('Georgia');
    expect(mark({ letra: 'INCLINADA' })).toContain('font-style="italic"');
  });

  it('uses its own color, the store’s without one, and the initials without a logo', () => {
    expect(mark({ colores: customPalette('#be185d') })).toContain('fill="#be185d"');
    expect(mark({})).toContain('fill="#1d4ed8"');
    expect(mark(null)).toContain('>KS</text>');
  });
});

describe('saving them', () => {
  let api: ReturnType<typeof stubApi>;
  beforeEach(() => {
    api = stubApi('OWNER');
    api.mockImplementation(async () => ok({}));
  });
  afterEach(() => vi.unstubAllGlobals());

  const send = async (fields: Record<string, string>) => {
    const request = new Request('http://app.test/panel/marca', { method: 'POST', body: new URLSearchParams(fields), headers: { Cookie: await sessionCookie() } });
    const answer = await toResponse(await runRoute(action as Parameters<typeof runRoute>[0], { request, params: {}, context: {} })).json();
    expect(answer.ok).toBe(true);
    return JSON.parse(String(api.mock.lastCall?.[1]?.body));
  };

  it('sends the whole logo; without a color it follows the store', async () => {
    const logo = { intent: 'generate', texto: 'KS', forma: 'ESCUDO', relleno: 'CONTORNO', letra: 'CLASICA' };
    expect(await send({ ...logo, color: '' })).toEqual({ logoGenerado: { texto: 'KS', forma: 'ESCUDO', relleno: 'CONTORNO', letra: 'CLASICA' } });
    expect((await send({ ...logo, color: '#be185d' })).logoGenerado.color).toBe('#be185d');
  });

  it('«Mejorar con IA» sends the shape and the fill, only when asked', async () => {
    const ask = { intent: 'logo-ia', descripcion: 'Pan', estilo: 'SIMPLE' };
    expect(await send(ask)).toEqual({ descripcion: 'Pan', estilo: 'SIMPLE' });
    expect(await send({ ...ask, forma: 'ESCUDO', relleno: 'SUAVE' })).toMatchObject({ forma: 'ESCUDO', relleno: 'SUAVE' });
  });
});
