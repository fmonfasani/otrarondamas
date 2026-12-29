import { MAX_HINT_CODES, supplierHints } from './supplier-hints';

const NOTHING = { formato: null, ejemplos: [], codigos: [], combos: [] };

describe('Plan v2 etapa I — lo aprendido del proveedor para la lectura con IA', () => {
  it('adds nothing when nothing was learned, so the reading stays as before', () => {
    expect(supplierHints(NOTHING)).toBeNull();
  });

  it('tells the quantity format with confirmed examples, the codes and the combos', () => {
    const hints = supplierHints({
      formato: 'BULTOS_PUNTO_UNIDADES',
      ejemplos: [
        { texto: '0.006', unidades: 6, porBulto: 12 },
        { texto: '1.000', unidades: 12, porBulto: 12 },
      ],
      codigos: [
        { codigo: '515821', descripcion: 'TAKIS FUEGO 56G' },
        { codigo: '515274', descripcion: null },
      ],
      combos: [{ codigo: 'K10', descripcion: 'PACK SURTIDO' }],
    });
    expect(hints).toContain('bultos.unidades');
    expect(hints).toContain('"0.006" = 6 unidades (bulto de 12)');
    expect(hints).toContain('515821 TAKIS FUEGO 56G | 515274');
    expect(hints).toContain('nunca agregues un renglón por esta lista');
    expect(hints).toContain('K10 PACK SURTIDO');
    expect(hints).toContain('vale la hoja');
  });

  it('keeps each code once, on one line, and caps the list', () => {
    const codigos = Array.from({ length: MAX_HINT_CODES + 10 }, (_, i) => ({
      codigo: `C${i}`,
      descripcion: `PRODUCTO\n${i}   CON UNA DESCRIPCION MUY LARGA QUE SE CORTA EN ALGUN LADO`,
    }));
    const hints = supplierHints({ ...NOTHING, codigos: [codigos[0], ...codigos] }) ?? '';
    const line = hints.split('\n').find((l) => l.startsWith('- Códigos')) ?? '';
    expect(line.split(' | ')).toHaveLength(MAX_HINT_CODES);
    expect(line.match(/C0 /g)).toHaveLength(1);
    expect(line).not.toContain(`C${MAX_HINT_CODES} `);
    expect(line).not.toContain('ALGUN LADO');
  });
});
