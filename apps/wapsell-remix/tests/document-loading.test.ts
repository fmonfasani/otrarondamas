import { describe, expect, it } from 'vitest';
import {
  draftShortage,
  draftTotal,
  emptyLine,
  headerFromQr,
  loadBodyFrom,
  printedNumber,
  type DraftHeader,
  type QrReading,
} from '~/utils/document-loading';

const header: DraftHeader = {
  proveedorId: 'prov-1',
  compraId: '',
  tipo: 'FACTURA',
  letra: 'A',
  numero: '0008-00010294',
  fecha: '2026-12-20',
  vencimiento: '',
  importe: '1.000,00',
  cae: '',
  sinAutorizacion: false,
  preciosSinIva: false,
  motivo: '',
  notas: '',
};
const line = (key: number, patch: Partial<ReturnType<typeof emptyLine>>) => ({ ...emptyLine(key), ...patch });

describe('SSD-PROC-DOC-001 E1 — carga de documentos en el panel', () => {
  it('values what did not arrive at cost; a blank «Llegó» is all of it (D-DOC-08)', () => {
    const lines = [
      line(0, { cantidad: '10', costo: '60', recibido: '' }),
      line(1, { cantidad: '4', costo: '100', recibido: '2' }),
    ];
    expect(draftShortage(lines)).toBe(200);
    expect(draftTotal(lines)).toBe(1000);
  });

  it('builds the one-step body, with the supplier code to learn (BR-DOC-009)', () => {
    const parsed = loadBodyFrom(
      header,
      [line(0, { productoId: 'p1', codigo: ' T-90 ', cantidad: '10', costo: '60,5', recibido: '' }), emptyLine(1)],
      () => false,
    );
    expect(parsed).toEqual({
      ok: true,
      proveedorId: 'prov-1',
      body: {
        tipo: 'FACTURA',
        letra: 'A',
        puntoVenta: 8,
        numero: 10294,
        fecha: '2026-12-20',
        importe: 1000,
        sinAutorizacion: false,
        renglones: [{ productoId: 'p1', codigoProveedor: 'T-90', cantidad: 10, costoUnitario: 60.5, recibido: 10 }],
      },
    });
  });

  it('says what to fix first', () => {
    const p = (patch: Partial<ReturnType<typeof emptyLine>>, expiry = false) =>
      loadBodyFrom(header, [line(0, patch)], () => expiry);
    expect(p({ descripcion: 'Takis' })).toMatchObject({ ok: false, message: 'Renglón 1: elegí el producto o crealo.' });
    expect(p({ productoId: 'p1', cantidad: '2', costo: '1', recibido: '3' })).toMatchObject({ ok: false, message: 'Renglón 1: llegó más de lo facturado.' });
    expect(p({ productoId: 'p1', cantidad: '2', costo: '1', recibido: '0' })).toMatchObject({ ok: false, message: 'Marcá lo que llegó: no hay nada para sumar al stock.' });
    expect(p({ productoId: 'p1', cantidad: '2', costo: '1' }, true)).toMatchObject({ ok: false, message: 'Renglón 1: ese producto controla vencimiento, indicá la fecha.' });
    expect(loadBodyFrom({ ...header, proveedorId: '' }, [], () => false)).toMatchObject({ ok: false, message: 'Elegí el proveedor.' });
    expect(
      loadBodyFrom(header, [line(0, { productoId: 'p1', cantidad: '1', costo: '1' }), line(1, { productoId: 'p1', cantidad: '1', costo: '1' })], () => false),
    ).toMatchObject({ ok: false, message: 'Un producto está en dos renglones: juntalos en uno.' });
  });

  it('fills the header from the ARCA QR and keeps the rest (D-DOC-05)', () => {
    const reading: QrReading = {
      encabezado: { cuit: '30712345674', fecha: '2026-12-21', puntoVenta: 5, numero: 89143, tipo: 'FACTURA', letra: 'B', importe: 1234.5, cae: '76123456789012' },
      proveedor: { id: 'prov-2', nombre: 'Junival', activo: true },
      repetido: null,
    };
    expect(headerFromQr({ ...header, compraId: 'c1', motivo: 'flete' }, reading)).toMatchObject({
      proveedorId: 'prov-2',
      compraId: '',
      letra: 'B',
      numero: '0005-00089143',
      fecha: '2026-12-21',
      importe: '1234,5',
      cae: '76123456789012',
      motivo: 'flete',
    });
    expect(printedNumber(8, 10294)).toBe('0008-00010294');
  });

  it('D-DOC-03: an «A» invoice prints lines without IVA; the shortage counts what the document charges', async () => {
    const { keptCost } = await import('~/utils/document-loading');
    const lines = [line(0, { cantidad: '2', costo: '100', recibido: '1', alicuota: '21' })];
    expect(draftShortage(lines, true)).toBe(121);
    expect(draftTotal(lines, true)).toBe(242);
    expect(keptCost(lines[0], true, 'CON_IVA')).toBe(121);
    expect(keptCost(lines[0], true, 'NETO')).toBe(100);
    expect(keptCost({ costo: '121', alicuota: '21' }, false, 'NETO')).toBe(100);
    const parsed = loadBodyFrom({ ...header, preciosSinIva: true }, [line(0, { productoId: 'p1', cantidad: '2', costo: '100', alicuota: '10.5' })], () => false);
    expect(parsed).toMatchObject({ ok: true, body: { preciosSinIva: true, renglones: [{ alicuotaIva: 10.5 }] } });
  });
});
