import { strToU8, zipSync } from 'fflate';
import { XlsxError, columnNumber, readXlsx, writeXlsx } from './xlsx';

/** An .xlsx shaped like the ones Excel saves: shared strings, rich text, booleans, formulas. */
function excelLike(): Uint8Array {
  const ns = 'http://schemas.openxmlformats.org'; // NOSONAR: XML namespace name.
  return zipSync({
    'xl/workbook.xml': strToU8(
      `<workbook xmlns:r="${ns}/officeDocument/2006/relationships"><sheets>` +
        '<sheet name="Notas" sheetId="1" r:id="rId2"/><sheet name="PRODUCTOS &amp; más" sheetId="2" r:id="rId1"/>' +
        '</sheets></workbook>',
    ),
    'xl/_rels/workbook.xml.rels': strToU8(
      '<Relationships><Relationship Id="rId1" Target="/xl/worksheets/sheet7.xml"/>' +
        '<Relationship Id="rId2" Target="worksheets/sheet1.xml"/></Relationships>',
    ),
    'xl/sharedStrings.xml': strToU8(
      '<sst><si><t>accion</t></si><si><r><t>Gaseosa </t></r><r><rPr><b/></rPr><t>cola</t></r>' +
        '<rPh><t>ignored</t></rPh></si><si><t xml:space="preserve">  Sí  </t></si></sst>',
    ),
    'xl/worksheets/sheet1.xml': strToU8('<worksheet><sheetData/></worksheet>'),
    'xl/worksheets/sheet7.xml': strToU8(
      '<worksheet><sheetData>' +
        '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="AB1" t="inlineStr"><is><t>a &lt;b&gt; &#233;</t></is></c></row>' +
        '<row r="3"><c r="A3" t="s"><v>1</v></c><c r="B3"><v>1800.5</v></c><c r="C3" t="b"><v>1</v></c>' +
        '<c r="D3"><f>B3*2</f><v>3601</v></c><c r="E3" t="s"><v>2</v></c><c r="F3"/></row>' +
        '</sheetData></worksheet>',
    ),
    'xl/media/huge.bin': new Uint8Array(10),
  });
}

describe('reading and writing Excel files', () => {
  it('reads sheets in workbook order with their cells as text', () => {
    const [notes, products] = readXlsx(excelLike());
    expect(notes.name).toBe('Notas');
    expect(notes.lastRow).toBe(0);
    expect(products.name).toBe('PRODUCTOS & más');
    expect(products.lastRow).toBe(3);
    expect(products.rows.get(1)?.get(1)).toBe('accion');
    expect(products.rows.get(1)?.get(28)).toBe('a <b> é');
    expect([...(products.rows.get(3)?.values() ?? [])]).toEqual([
      'Gaseosa cola',
      '1800.5',
      'true',
      '3601',
      'Sí',
    ]);
    expect(products.rows.has(2)).toBe(false);
  });

  it('reads back what it writes', () => {
    const file = writeXlsx([
      {
        name: 'PRODUCTOS',
        rows: [
          ['codigo', 'precio'],
          ['A&1 <x>', 1500.5],
          [null, 3],
        ],
        widths: [10, 10],
      },
      { name: 'Otra', rows: [['solo']] },
    ]);
    const [products, other] = readXlsx(file);
    expect(products.rows.get(2)?.get(1)).toBe('A&1 <x>');
    expect(products.rows.get(2)?.get(2)).toBe('1500.5');
    expect(products.rows.get(3)?.has(1)).toBe(false);
    expect(other.rows.get(1)?.get(1)).toBe('solo');
  });

  it('refuses what is not an Excel, and a file too large once unzipped', () => {
    expect(() => readXlsx(strToU8('codigo;nombre'))).toThrow(XlsxError);
    expect(() => readXlsx(zipSync({ 'hola.txt': strToU8('x') }))).toThrow(XlsxError);
    const big = zipSync({
      'xl/workbook.xml': strToU8('<workbook/>'),
      'xl/worksheets/sheet1.xml': new Uint8Array(5000),
    });
    expect(() => readXlsx(big, 1000)).toThrow('demasiado grande');
  });

  it('numbers columns like Excel', () => {
    expect(columnNumber('A')).toBe(1);
    expect(columnNumber('Z')).toBe(26);
    expect(columnNumber('AB')).toBe(28);
  });
});
