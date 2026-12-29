import { Prisma } from '@prisma/client';
import {
  costRuleOf,
  ivaReason,
  lineCost,
  looksDifferent,
  searchWords,
  shortageOf,
  supplierDescription,
} from './document-loading.service';
import { sniffSheet } from './supplier-document-files.service';

describe('SSD-PROC-DOC-001 E1 — carga de documentos (reglas puras)', () => {
  it('searches a printed description by its words, without units or accents (BR-DOC-004)', () => {
    expect(searchWords('TAKIS FUEGO 56 GR x12')).toEqual(['takis', 'fuego']);
    expect(searchWords('Galletitas Óreo 118g')).toEqual(['galletitas', 'oreo']);
    expect(searchWords('')).toEqual([]);
  });

  it('values the shortage at each line cost, rounded to cents (D-DOC-08)', () => {
    expect(
      shortageOf([
        { cantidad: 10, recibido: 10, costoUnitario: 60 },
        { cantidad: 4, recibido: 2, costoUnitario: 100.005 },
      ]).toString(),
    ).toBe('200.01');
    expect(shortageOf([{ cantidad: 3, recibido: 3, costoUnitario: 9 }]).isZero()).toBe(true);
  });

  it('takes photos and PDFs by their bytes, nothing else (D-DOC-12)', () => {
    expect(sniffSheet(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0]))).toEqual({
      mimeType: 'image/jpeg',
      ext: 'jpg',
    });
    expect(sniffSheet(Buffer.from('%PDF-1.7\n'))).toEqual({
      mimeType: 'application/pdf',
      ext: 'pdf',
    });
    expect(sniffSheet(Buffer.from('<html><script>'))).toBeNull();
  });
});

describe('D-DOC-03 — el costo según la condición de IVA del negocio', () => {
  it('a responsable inscripto keeps it net; anyone else, or no data, with IVA', () => {
    expect(costRuleOf('Responsable Inscripto')).toBe('NETO');
    expect(costRuleOf('RESPONSABLE_INSCRIPTO')).toBe('NETO');
    expect(costRuleOf('RI')).toBe('NETO');
    expect(costRuleOf('Monotributo')).toBe('CON_IVA');
    expect(costRuleOf('Exento')).toBe('CON_IVA');
    expect(costRuleOf(null)).toBe('CON_IVA');
  });

  it('converts a printed price into the cost kept and the price with IVA', () => {
    const show = (v: { costo: { toString(): string }; bruto: { toString(): string } }) => [
      v.costo.toString(),
      v.bruto.toString(),
    ];
    // «A» invoice, net 100 at 21%: a monotributista keeps 121, an RI keeps 100.
    expect(show(lineCost(100, 21, true, 'CON_IVA'))).toEqual(['121', '121']);
    expect(show(lineCost(100, 21, true, 'NETO'))).toEqual(['100', '121']);
    // «B» invoice, 121 with IVA: an RI keeps the net.
    expect(show(lineCost(121, 21, false, 'NETO'))).toEqual(['100', '121']);
    expect(show(lineCost(110.5, 10.5, false, 'CON_IVA'))).toEqual(['110.5', '110.5']);
  });

  it('adds the internal taxes to the cost under either rule, outside the IVA', () => {
    const show = (v: { costo: { toString(): string }; bruto: { toString(): string } }) => [
      v.costo.toString(),
      v.bruto.toString(),
    ];
    // Delinter «A»: a box of Brahma at 25374.35 net, 21% IVA and 3524.6625 of internal taxes.
    expect(show(lineCost(25374.35, 21, true, 'CON_IVA', 3524.6625))).toEqual([
      '34227.626',
      '34227.626',
    ]);
    expect(show(lineCost(25374.35, 21, true, 'NETO', 3524.6625))).toEqual([
      '28899.0125',
      '34227.626',
    ]);
  });

  it('an RI says the IVA is the difference only when it is all of it (D-DOC-03)', () => {
    const net = { recibido: 2, costoUnitario: 100, bruto: 121 };
    const D = (v: number) => new Prisma.Decimal(v);
    expect(ivaReason([net], D(242))).toBe('IVA por $42.00 (crédito fiscal, fuera del costo)');
    // With perceptions, and up to 1 peso of rounding.
    expect(ivaReason([net], D(247.6), 5)).toBe('IVA por $42.00 (crédito fiscal, fuera del costo)');
    // A price difference still needs the person's own reason.
    expect(ivaReason([net], D(260))).toBeNull();
    // A monotributista keeps the IVA in the cost: nothing to say.
    expect(ivaReason([{ recibido: 2, costoUnitario: 121, bruto: 121 }], D(242))).toBeNull();
  });
});

describe('plan v2 stage D — descripción aprendida del proveedor', () => {
  it('keeps a description without accents, in upper case and with single spaces', () => {
    expect(supplierDescription('  Gaseosa  Colá\t2,25 Lts ')).toBe('GASEOSA COLA 2,25 LTS');
    expect(supplierDescription('x'.repeat(250))).toHaveLength(200);
  });

  it('a code printed with no word of the description it was learned with may be another product', () => {
    expect(looksDifferent('TAKIS FUEGO 56 GR', 'Alfajor Triple Blanco')).toBe(true);
    expect(looksDifferent('TAKIS FUEGO 56 GR', 'TAKIS FUEGO x12')).toBe(false);
    expect(looksDifferent('TAKIS FUEGO 56 GR', 'takis 90 gr')).toBe(false);
    // Nothing to compare: no warning.
    expect(looksDifferent(null, 'Alfajor')).toBe(false);
    expect(looksDifferent('TAKIS', undefined)).toBe(false);
    expect(looksDifferent('TAKIS', '1000cc')).toBe(false);
  });
});
