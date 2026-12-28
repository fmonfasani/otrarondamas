import { searchWords, shortageOf } from './document-loading.service';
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
