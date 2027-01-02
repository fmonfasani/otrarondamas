import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';

/**
 * A small reader and writer for Excel (.xlsx) files, on top of fflate (no other dependency).
 * An .xlsx is a ZIP of XML parts; only what the bulk load needs is read: sheet names, and each
 * cell's text. Formulas give their last computed value, as Excel saved it.
 *
 * Why not a spreadsheet library: the usual ones bring a ZIP stack with known high-severity
 * advisories (Zip Slip, 2026-12-10), and the deploy refuses any (`npm audit`, moderate and up).
 */

/** Unzipped XML read from one file: far more than any real catalog, and a guard against ZIP bombs. */
export const XLSX_MAX_UNZIPPED_BYTES = 60 * 1024 * 1024;

/** The type of an .xlsx file, for the browser. */
export const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export type SheetCells = {
  name: string;
  /** Row number → column number → text. Both start at 1, as in Excel. */
  rows: Map<number, Map<number, string>>;
  lastRow: number;
};

export class XlsxError extends Error {}

/** The sheets of an .xlsx file, in workbook order. Throws XlsxError when it cannot be read. */
export function readXlsx(buffer: Uint8Array, maxUnzipped = XLSX_MAX_UNZIPPED_BYTES): SheetCells[] {
  let budget = maxUnzipped;
  let parts: Record<string, Uint8Array>;
  try {
    parts = unzipSync(buffer, {
      filter: (file) => {
        const wanted =
          file.name === 'xl/workbook.xml' ||
          file.name === 'xl/_rels/workbook.xml.rels' ||
          file.name === 'xl/sharedStrings.xml' ||
          /^xl\/worksheets\/[^/]+\.xml$/.test(file.name);
        if (!wanted) return false;
        budget -= file.originalSize;
        if (budget < 0) throw new XlsxError('El Excel es demasiado grande una vez descomprimido.');
        return true;
      },
    });
  } catch (error) {
    if (error instanceof XlsxError) throw error;
    throw new XlsxError('El archivo no es un Excel válido.');
  }
  const text = (name: string) => (parts[name] ? strFromU8(parts[name]) : null);
  const workbook = text('xl/workbook.xml');
  if (!workbook) throw new XlsxError('El archivo no es un Excel válido.');

  const targets = new Map<string, string>();
  for (const tag of (text('xl/_rels/workbook.xml.rels') ?? '').match(/<Relationship\b[^>]*>/g) ??
    []) {
    const id = attribute(tag, 'Id');
    const target = attribute(tag, 'Target');
    if (id && target) {
      targets.set(id, target.startsWith('/') ? target.slice(1) : `xl/${target}`);
    }
  }
  const shared = sharedStrings(text('xl/sharedStrings.xml'));

  const sheets: SheetCells[] = [];
  for (const tag of workbook.match(/<sheet\b[^>]*>/g) ?? []) {
    const name = decode(attribute(tag, 'name') ?? '');
    const path = targets.get(attribute(tag, 'r:id') ?? '');
    const xml = path ? text(path) : null;
    if (xml !== null) sheets.push({ name, ...cellsOf(xml, shared) });
  }
  return sheets;
}

function sharedStrings(xml: string | null): string[] {
  if (!xml) return [];
  return (xml.match(/<si>[\s\S]*?<\/si>/g) ?? []).map(runsText);
}

/** The text of a string item: all its runs, without the phonetic guides Excel may add. */
function runsText(item: string): string {
  const plain = item.replace(/<rPh\b[\s\S]*?<\/rPh>/g, '');
  return (plain.match(/<t\b[^>]*>[\s\S]*?<\/t>|<t\b[^>]*\/>/g) ?? [])
    .map((t) => decode(t.replace(/^<t\b[^>]*>|<\/t>$|^<t\b[^>]*\/>$/g, '')))
    .join('');
}

function cellsOf(xml: string, shared: string[]): Omit<SheetCells, 'name'> {
  const rows = new Map<number, Map<number, string>>();
  let lastRow = 0;
  for (const match of xml.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
    const attrs = match[1];
    const body = match[2] ?? '';
    const at = /^([A-Z]{1,3})(\d+)$/.exec(attribute(attrs, 'r') ?? '');
    if (!at) continue;
    const value = cellValue(attribute(attrs, 't'), body, shared);
    if (value === '') continue;
    const row = Number(at[2]);
    const column = columnNumber(at[1]);
    if (!rows.has(row)) rows.set(row, new Map());
    rows.get(row)?.set(column, value);
    lastRow = Math.max(lastRow, row);
  }
  return { rows, lastRow };
}

function cellValue(type: string | null, body: string, shared: string[]): string {
  if (type === 'inlineStr') {
    const inline = /<is>([\s\S]*?)<\/is>/.exec(body);
    return inline ? runsText(inline[1]).trim() : '';
  }
  const raw = /<v>([\s\S]*?)<\/v>/.exec(body)?.[1];
  if (raw === undefined) return '';
  if (type === 's') return (shared[Number(raw)] ?? '').trim();
  if (type === 'b') return raw === '1' ? 'true' : 'false';
  return decode(raw).trim();
}

/** «A» → 1, «Z» → 26, «AA» → 27. */
export function columnNumber(letters: string): number {
  let number = 0;
  for (const letter of letters) number = number * 26 + (letter.charCodeAt(0) - 64);
  return number;
}

function columnLetters(number: number): string {
  let letters = '';
  for (let n = number; n > 0; n = Math.floor((n - 1) / 26)) {
    letters = String.fromCharCode(65 + ((n - 1) % 26)) + letters;
  }
  return letters;
}

function attribute(tag: string, name: string): string | null {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`\\s${escaped}="([^"]*)"`).exec(tag)?.[1] ?? null;
}

const ENTITIES: Record<string, string> = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };

function decode(value: string): string {
  return value.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, entity: string) => {
    if (entity.startsWith('#x') || entity.startsWith('#X')) {
      return String.fromCodePoint(Number.parseInt(entity.slice(2), 16));
    }
    if (entity.startsWith('#')) return String.fromCodePoint(Number(entity.slice(1)));
    return ENTITIES[entity.toLowerCase()] ?? whole;
  });
}

function escape(value: string): string {
  const clean = Array.from(value).filter(allowedInXml).join('');
  return clean
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** XML 1.0 allows tab, line feed and carriage return, but no other control character. */
function allowedInXml(char: string): boolean {
  const code = char.charCodeAt(0);
  return code >= 0x20 || code === 0x09 || code === 0x0a || code === 0x0d;
}

export type SheetToWrite = {
  name: string;
  rows: Array<Array<string | number | null>>;
  /** Column widths, in characters. */
  widths?: number[];
};

/** An .xlsx with these sheets; the first row of each is bold (the column titles). */
export function writeXlsx(sheets: SheetToWrite[]): Uint8Array {
  const files: Record<string, Uint8Array> = {};
  const xml = (body: string) =>
    strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n${body}`);
  const NS = 'http://schemas.openxmlformats.org'; // NOSONAR: an XML namespace name, never fetched.
  files['[Content_Types].xml'] = xml(
    `<Types xmlns="${NS}/package/2006/content-types">` +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
      '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
      sheets
        .map(
          (_, i) =>
            `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`,
        )
        .join('') +
      '</Types>',
  );
  files['_rels/.rels'] = xml(
    `<Relationships xmlns="${NS}/package/2006/relationships">` +
      `<Relationship Id="rId1" Type="${NS}/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>` +
      '</Relationships>',
  );
  files['xl/workbook.xml'] = xml(
    `<workbook xmlns="${NS}/spreadsheetml/2006/main" xmlns:r="${NS}/officeDocument/2006/relationships"><sheets>` +
      sheets
        .map((s, i) => `<sheet name="${escape(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`)
        .join('') +
      '</sheets></workbook>',
  );
  files['xl/_rels/workbook.xml.rels'] = xml(
    `<Relationships xmlns="${NS}/package/2006/relationships">` +
      sheets
        .map(
          (_, i) =>
            `<Relationship Id="rId${i + 1}" Type="${NS}/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`,
        )
        .join('') +
      `<Relationship Id="rId${sheets.length + 1}" Type="${NS}/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
      '</Relationships>',
  );
  files['xl/styles.xml'] = xml(
    `<styleSheet xmlns="${NS}/spreadsheetml/2006/main">` +
      '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>' +
      '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>' +
      '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
      '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
      '<cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
      '<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs>' +
      '</styleSheet>',
  );
  sheets.forEach((sheet, i) => {
    const cols = sheet.widths?.length
      ? `<cols>${sheet.widths.map((w, c) => `<col min="${c + 1}" max="${c + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>`
      : '';
    const rows = sheet.rows
      .map((row, r) => {
        const style = r === 0 ? ' s="1"' : '';
        const cells = row
          .map((value, c) => {
            const ref = `${columnLetters(c + 1)}${r + 1}`;
            if (value === null || value === '') return '';
            if (typeof value === 'number') return `<c r="${ref}"${style}><v>${value}</v></c>`;
            return `<c r="${ref}"${style} t="inlineStr"><is><t xml:space="preserve">${escape(value)}</t></is></c>`;
          })
          .join('');
        return `<row r="${r + 1}">${cells}</row>`;
      })
      .join('');
    files[`xl/worksheets/sheet${i + 1}.xml`] = xml(
      `<worksheet xmlns="${NS}/spreadsheetml/2006/main">${cols}<sheetData>${rows}</sheetData></worksheet>`,
    );
  });
  return zipSync(files, { level: 6 });
}
