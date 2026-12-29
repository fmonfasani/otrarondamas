import { describe, expect, it } from 'vitest';
import {
  arrivalProgress,
  emptyLine,
  headerFromReading,
  loadBodyFrom,
  startArrivalScan,
  tickArrival,
  type DocumentReading,
  type DraftHeader,
} from '~/utils/document-loading';

const line = (key: number, patch: Partial<ReturnType<typeof emptyLine>>) => ({ ...emptyLine(key), ...patch });

const header: DraftHeader = {
  proveedorId: 'prov-1',
  compraId: '',
  tipo: 'FACTURA',
  letra: 'B',
  numero: '0008-00010294',
  fecha: '2026-12-20',
  vencimiento: '',
  importe: '1.000,00',
  cae: '',
  caeVencimiento: '',
  impuestosInternos: '',
  percepciones: '',
  sinAutorizacion: false,
  preciosSinIva: false,
  motivo: '',
  notas: '',
};

describe('plan v2 stage H — recepción escaneando', () => {
  const lines = [
    line(0, { productoId: 'cola', cantidad: '12', costo: '100', recibido: '' }),
    line(1, { productoId: 'takis', cantidad: '6', costo: '50', recibido: '6' }),
    line(2, {}),
  ];

  it('starts every line with a product at nothing received', () => {
    const started = startArrivalScan(lines);
    expect(started.map((l) => l.recibido)).toEqual(['0', '0', '']);
    expect(arrivalProgress(started)).toEqual({ completos: 0, faltan: 2 });
  });

  it('adds a box by its units and a unit by one', () => {
    const started = startArrivalScan(lines);
    const box = tickArrival(started, { productoId: 'cola', nombre: 'Cola 2,25', presentacion: 'Pack x6', unidades: 6 });
    expect(box.tone).toBe('ok');
    expect(box.lines[0].recibido).toBe('6');
    expect(box.message).toBe('Cola 2,25 (Pack x6): llegaron 6 de 12.');
    const unit = tickArrival(box.lines, { productoId: 'cola', nombre: 'Cola 2,25', presentacion: null, unidades: 1 });
    expect(unit.lines[0].recibido).toBe('7');
  });

  it('warns about a product the document does not bill, and about a box too many', () => {
    const started = startArrivalScan(lines);
    const other = tickArrival(started, { productoId: 'agua', nombre: 'Agua', presentacion: null, unidades: 1 });
    expect(other).toMatchObject({ tone: 'warn', lines: started });
    expect(other.message).toContain('no está en este documento');
    const full = startArrivalScan(lines).map((l) => (l.productoId === 'takis' ? { ...l, recibido: '6' } : l));
    const extra = tickArrival(full, { productoId: 'takis', nombre: 'Takis', presentacion: 'Caja x6', unidades: 6 });
    expect(extra.tone).toBe('warn');
    expect(extra.lines).toBe(full);
    expect(arrivalProgress(full)).toEqual({ completos: 1, faltan: 1 });
  });

  it('loads what was never scanned as not arrived', () => {
    const started = tickArrival(startArrivalScan(lines), {
      productoId: 'cola',
      nombre: 'Cola',
      presentacion: 'Pack x6',
      unidades: 6,
    }).lines;
    const parsed = loadBodyFrom(header, started, () => false);
    expect(parsed).toMatchObject({
      ok: true,
      body: { renglones: [{ productoId: 'cola', recibido: 6 }, { productoId: 'takis', recibido: 0 }] },
    });
  });
});

describe('plan v2 stage H — fecha de recepción', () => {
  const reading = {
    preciosSinIva: false,
    total: null,
    renglones: [],
    proveedor: null,
    repetido: null,
    encabezado: {
      tipo: 'FACTURA',
      letra: 'B',
      puntoVenta: 8,
      numero: 10294,
      fecha: '2026-11-12',
      vencimiento: null,
      cuitEmisor: null,
      nombreEmisor: null,
      cuitReceptor: null,
      cae: null,
      notaRecepcion: 'Recibido 14/11',
      fechaRecepcion: '2026-11-14',
    },
  } as unknown as DocumentReading;

  it('takes the handwritten date apart from the printed one, unless one was typed', () => {
    expect(headerFromReading(header, reading)).toMatchObject({
      fecha: '2026-11-12',
      recibidoEl: '2026-11-14',
      notaRecepcion: 'Recibido 14/11',
    });
    expect(headerFromReading({ ...header, recibidoEl: '2026-11-15' }, reading).recibidoEl).toBe('2026-11-15');
    const noDate = { ...reading, encabezado: { ...reading.encabezado, notaRecepcion: 'Recibido el viernes', fechaRecepcion: null } };
    expect(headerFromReading(header, noDate as DocumentReading)).toMatchObject({
      recibidoEl: '',
      notaRecepcion: 'Recibido el viernes',
    });
  });

  it('sends the reception date only when there is one', () => {
    const lines = [line(0, { productoId: 'p1', cantidad: '1', costo: '10' })];
    expect(loadBodyFrom({ ...header, recibidoEl: '2026-11-14' }, lines, () => false)).toMatchObject({
      ok: true,
      body: { fechaRecepcion: '2026-11-14' },
    });
    const without = loadBodyFrom(header, lines, () => false) as { body: Record<string, unknown> };
    expect(without.body).not.toHaveProperty('fechaRecepcion');
  });
});
