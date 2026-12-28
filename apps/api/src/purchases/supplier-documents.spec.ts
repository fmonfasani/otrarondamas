import { Prisma } from '@prisma/client';
import {
  applySupplierDocument,
  daysBetween,
  documentDueDate,
  documentLabel,
  dueGroup,
  calendarDay,
  type OrderDocumentState,
} from './supplier-documents';

const order = (over: Partial<OrderDocumentState> = {}): OrderDocumentState => ({
  recibido: 10000,
  saldo: 10000,
  cargos: [],
  devuelto: 0,
  devueltoCubierto: 0,
  ...over,
});
const n = (value: Prisma.Decimal) => value.toNumber();

describe('applySupplierDocument (D-PROC-05, D-DOC-17 «La factura fija la deuda»)', () => {
  it('an invoice equal to what was received changes nothing (CA-V11-1, no difference)', () => {
    const r = applySupplierDocument('FACTURA', 10000, order());
    expect([n(r.cubre), n(r.ajuste), r.reemplaza]).toEqual([10000, 0, []]);
  });

  it('an invoice of $10.500 over $10.000 received leaves the debt at $10.500 (CA-V11-1)', () => {
    const r = applySupplierDocument('FACTURA', 10500, order());
    expect(n(r.ajuste)).toBe(500);
  });

  it('a second invoice of the same order covers only what the first did not', () => {
    const r = applySupplierDocument(
      'FACTURA',
      4000,
      order({
        recibido: 10000,
        cargos: [{ id: 'f1', tipo: 'FACTURA', importeAplicado: 6000, cubre: 6000 }],
      }),
    );
    expect([n(r.cubre), n(r.ajuste)]).toEqual([4000, 0]);
  });

  it('an invoice replaces the delivery note: its amount stops counting', () => {
    // Received 100, delivery note said 98 (saldo 98); the invoice says 105: the debt ends at 105.
    const r = applySupplierDocument(
      'FACTURA',
      105,
      order({
        recibido: 100,
        saldo: 98,
        cargos: [{ id: 'r1', tipo: 'REMITO', importeAplicado: 98, cubre: 100 }],
      }),
    );
    expect([n(r.cubre), n(r.ajuste), r.reemplaza]).toEqual([100, 7, ['r1']]);
    expect(98 + n(r.ajuste)).toBe(105);
  });

  it('a delivery note adjusts like an invoice and replaces nothing', () => {
    const r = applySupplierDocument('REMITO', 9800, order());
    expect([n(r.cubre), n(r.ajuste), r.reemplaza]).toEqual([10000, -200, []]);
  });

  it('a debit note adds its whole amount', () => {
    const r = applySupplierDocument('NOTA_DEBITO', 350, order());
    expect([n(r.cubre), n(r.ajuste)]).toEqual([0, 350]);
  });

  it('a credit note takes off its amount, except what a return already took off', () => {
    const r = applySupplierDocument('NOTA_CREDITO', 1000, order({ devuelto: 600 }));
    expect([n(r.cubre), n(r.ajuste)]).toEqual([600, -400]);
  });

  it('a credit note for a return already covered takes off all of it', () => {
    const r = applySupplierDocument(
      'NOTA_CREDITO',
      300,
      order({ devuelto: 600, devueltoCubierto: 600 }),
    );
    expect([n(r.cubre), n(r.ajuste)]).toEqual([0, -300]);
  });

  it('a credit note exactly for a return changes nothing', () => {
    const r = applySupplierDocument('NOTA_CREDITO', 600, order({ devuelto: 600 }));
    expect(n(r.ajuste)).toBe(0);
  });
});

describe('due dates (BR-PROC-029, D-PROC-20)', () => {
  it('is the date plus the supplier days to pay; none is cash', () => {
    expect(documentDueDate(calendarDay('2026-12-20'), 30).toISOString().slice(0, 10)).toBe(
      '2027-01-19',
    );
    expect(documentDueDate(calendarDay('2026-12-20'), null).toISOString().slice(0, 10)).toBe(
      '2026-12-20',
    );
  });

  it('groups overdue, this week and later (CA-V14-1)', () => {
    expect(dueGroup('2026-12-27', '2026-12-28')).toBe('VENCIDO');
    expect(dueGroup('2026-12-28', '2026-12-28')).toBe('ESTA_SEMANA');
    expect(dueGroup('2027-01-04', '2026-12-28')).toBe('ESTA_SEMANA');
    expect(dueGroup('2027-01-05', '2026-12-28')).toBe('MAS_ADELANTE');
    expect(daysBetween('2026-12-25', '2026-12-28')).toBe(3);
  });
});

it('labels a document as it is printed', () => {
  expect(documentLabel({ tipo: 'FACTURA', letra: 'A', puntoVenta: 8, numero: 10294 })).toBe(
    'Factura A 0008-00010294',
  );
});
