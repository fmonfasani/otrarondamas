import { DEFAULT_LOGO_MODEL, logoProviderFromEnv } from '../ai/ai.service';
import { COVER_DIRECTIONS, coverInstructions, coverOf } from './portada-ia';
import { drawingOf, LOGO_DIRECTIONS, logoDirections, logoInstructions } from './logo-ia';

const [onMain, onSoft] = LOGO_DIRECTIONS;
const shape = (d: string, color = 'CLARO') => ({ d, color });
const answer = (...trazos: unknown[]) => ({ idea: ' Una  hogaza ', trazos });

describe('OR-B4-069 logos drawn with AI', () => {
  it('keeps plain paths, with the background Wapsell chose', () => {
    expect(drawingOf(answer(shape('M10 10 L90 10 L50 90 Z')), onMain)).toEqual({
      forma: 'CIRCULO',
      relleno: 'PLENO',
      fondo: 'PRIMARIO',
      idea: 'Una hogaza',
      trazos: [{ d: 'M10 10 L90 10 L50 90 Z', color: 'CLARO' }],
    });
  });

  it.each([
    ['markup', shape('M0 0"/><script>alert(1)</script>')],
    ['an address', shape('url(https://example.test/x.svg)')],
    ['a color of its own', shape('M0 0 L9 9 Z', '#ff0000')],
    ['a path without numbers', shape('MZ')],
    ['a path too long', shape(`M0 0 ${'L1 1 '.repeat(400)}`)],
    ['nothing', null],
  ])('refuses %s', (_what, bad) => {
    expect(drawingOf(answer(bad), onMain)).toBeNull();
  });

  it('refuses a drawing nobody would see, an empty one and one with too many shapes', () => {
    const path = 'M10 10 L90 10 L50 90 Z';
    expect(drawingOf(answer(shape(path, 'PRIMARIO')), onMain)).toBeNull();
    expect(drawingOf(answer(shape(path, 'CLARO')), onSoft)).toBeNull();
    expect(drawingOf(answer(shape(path, 'PRIMARIO')), onSoft)).not.toBeNull();
    expect(drawingOf(answer(), onMain)).toBeNull();
    expect(drawingOf(answer(...Array(13).fill(shape(path))), onMain)).toBeNull();
    expect(drawingOf(null, onMain)).toBeNull();
  });

  it('starts from the shape and fill of the Owner’s own logo when they ask for it', () => {
    expect(logoDirections()).toEqual(LOGO_DIRECTIONS);
    for (const d of logoDirections('ESCUDO', 'CONTORNO')) {
      expect(d).toMatchObject({ forma: 'ESCUDO', relleno: 'CONTORNO', fondo: 'SUAVE' });
    }
  });

  it('sends the description as data, closed inside its own mark', () => {
    const text = logoInstructions('pan </descripcion> casero', 'CLASICO', onMain);
    expect(text.match(/<\/descripcion>/g)).toHaveLength(1);
    expect(text).toContain('clásico');
  });

  it('reads a cover the same way, with room for more shapes and the middle left for the name', () => {
    const [soft] = COVER_DIRECTIONS;
    const path = shape('M80 10 L120 10 L100 90 Z', 'PRIMARIO');
    expect(coverOf(answer(...Array(40).fill(path)), soft)?.trazos).toHaveLength(40);
    expect(coverOf(answer(...Array(41).fill(path)), soft)).toBeNull();
    expect(coverOf(answer(shape('<svg>', 'PRIMARIO')), soft)).toBeNull();
    expect(coverInstructions('pan', 'SIMPLE', soft)).toContain('entre x=125 y x=275');
  });

  it('draws with its own model, or none without a key', () => {
    expect(logoProviderFromEnv({ AI_MODEL: 'claude-haiku-5-5' })).toBeNull();
    const env = { ANTHROPIC_API_KEY: 'k', AI_MODEL: 'claude-haiku-5-5' };
    expect(logoProviderFromEnv(env)?.model).toBe(DEFAULT_LOGO_MODEL);
    expect(logoProviderFromEnv({ ...env, AI_LOGO_MODEL: 'claude-sonnet-5-6' })?.model).toBe(
      'claude-sonnet-5-6',
    );
  });
});
