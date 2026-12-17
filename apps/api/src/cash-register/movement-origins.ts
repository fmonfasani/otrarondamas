/**
 * Canal and comprobante of each cash movement, for the Movimientos list and the shift detail.
 * A movement keeps no foreign key to what caused it, only `referenciaId`, whose meaning depends
 * on the type:
 * - Venta: the Pago of a cash collection (Pago.ventaId gives the sale).
 * - Devolucion: a DevolucionCliente (refund of a return) or, for a voided sale, the Venta itself.
 * - PagoProveedor: the PagoProveedor (its Compra may carry the supplier's invoice number).
 * Manual movements (Ingreso, Egreso, Gasto, Retiro) and reversals have no origin.
 * The comprobante is the document reference (sale or return number, supplier invoice): fiscal
 * receipts belong to Billing (SPEC-CASH-001).
 */
export interface MovementOrigin {
  canal: string | null;
  ventaId: string | null;
  ventaNumero: number | null;
  devolucionNumero: number | null;
  facturaProveedor: string | null;
}

type PaymentRow = { id: string; ventaId: string | null };
type ReturnRow = { id: string; ventaId: string; numeroDevolucion: number | null };
type SupplierPaymentRow = { id: string; numeroFactura: string | null };
type SaleRow = { id: string; canal: string; numero: number | null };

export interface OriginLookups {
  payments(ids: string[]): Promise<PaymentRow[]>;
  returns(ids: string[]): Promise<ReturnRow[]>;
  supplierPayments(ids: string[]): Promise<SupplierPaymentRow[]>;
  sales(ids: string[]): Promise<SaleRow[]>;
}

type MovementRef = { id: string; tipo: string; referenciaId: string | null };

const EMPTY: MovementOrigin = {
  canal: null,
  ventaId: null,
  ventaNumero: null,
  devolucionNumero: null,
  facturaProveedor: null,
};

function refsOf(movements: MovementRef[], tipo: string): string[] {
  const ids = new Set<string>();
  for (const movement of movements) {
    if (movement.tipo === tipo && movement.referenciaId) {
      ids.add(movement.referenciaId);
    }
  }
  return [...ids];
}

async function byId<T extends { id: string }>(
  ids: string[],
  load: (ids: string[]) => Promise<T[]>,
): Promise<Map<string, T>> {
  if (ids.length === 0) return new Map();
  return new Map((await load(ids)).map((row) => [row.id, row]));
}

/** The sales behind the movements: voided sales themselves, and those of payments and returns. */
function saleIdsOf(
  refunds: string[],
  payments: Map<string, PaymentRow>,
  returns: Map<string, ReturnRow>,
): string[] {
  // A Devolucion that is not a return points to the voided sale itself.
  const ids = new Set<string>(refunds.filter((id) => !returns.has(id)));
  for (const payment of payments.values()) {
    if (payment.ventaId) ids.add(payment.ventaId);
  }
  for (const row of returns.values()) {
    ids.add(row.ventaId);
  }
  return [...ids];
}

type Resolver = (ref: string) => MovementOrigin | null;

/** Movement id → its origin; movements without one are left out. Four queries at most. */
export async function movementOrigins(
  movements: MovementRef[],
  lookups: OriginLookups,
): Promise<Map<string, MovementOrigin>> {
  const refunds = refsOf(movements, 'Devolucion');
  const [payments, returns, supplierPayments] = await Promise.all([
    byId(refsOf(movements, 'Venta'), (ids) => lookups.payments(ids)),
    byId(refunds, (ids) => lookups.returns(ids)),
    byId(refsOf(movements, 'PagoProveedor'), (ids) => lookups.supplierPayments(ids)),
  ]);
  const sales = await byId(saleIdsOf(refunds, payments, returns), (ids) => lookups.sales(ids));

  const fromSale = (ventaId: string | null | undefined): MovementOrigin | null => {
    const sale = ventaId ? sales.get(ventaId) : undefined;
    if (!sale) return null;
    return { ...EMPTY, canal: sale.canal, ventaId: sale.id, ventaNumero: sale.numero };
  };
  const resolvers = new Map<string, Resolver>([
    ['Venta', (ref) => fromSale(payments.get(ref)?.ventaId)],
    [
      'Devolucion',
      (ref) => {
        const row = returns.get(ref);
        if (!row) return fromSale(ref);
        const sale = fromSale(row.ventaId);
        return sale && { ...sale, devolucionNumero: row.numeroDevolucion };
      },
    ],
    [
      'PagoProveedor',
      (ref) => {
        const payment = supplierPayments.get(ref);
        return payment ? { ...EMPTY, facturaProveedor: payment.numeroFactura } : null;
      },
    ],
  ]);

  const origins = new Map<string, MovementOrigin>();
  for (const movement of movements) {
    const resolve = resolvers.get(movement.tipo);
    const origin = movement.referenciaId && resolve ? resolve(movement.referenciaId) : null;
    if (origin) origins.set(movement.id, origin);
  }
  return origins;
}
