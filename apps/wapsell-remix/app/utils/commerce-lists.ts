import type { ListResults, ListSearchDefinition, OldName } from './list-search';
import { PERIODS } from './list-views';
import type { IvaCondition, Payables, Purchase, RecentDocument } from './inventory';

/** SSD-SRC-001 §7.3 — the lists of Compras and Ventas: what each one filters, and its rows. */

const DATES = { label: 'Fechas', min: 'desde', max: 'hasta', kind: 'date' } as const;
const AMOUNT = { label: 'Importe', min: 'importe_min', max: 'importe_max' } as const;
const TODAY = { value: 'hoy', label: 'Hoy' };
const YEAR = { value: '1a', label: 'Último año' };
const WHEN = {
  key: 'periodo',
  label: 'Cuándo',
  fallback: '',
  options: [PERIODS[0], TODAY, ...PERIODS.slice(1), YEAR],
};

/** A purchase in the list: the record has the rest. */
export interface PurchaseRow extends Pick<Purchase, 'id' | 'estado'> {
  numero: number | null;
  numeroFactura: string | null;
  total: number;
  saldo: number;
  pagado: number;
  fecha: string;
  proveedorId: string;
  proveedor: string;
  /** How many different products it has. */
  productos: number;
  documentos: string[];
}
export type PurchaseList = ListResults<
  PurchaseRow,
  'todas' | 'porRecibir' | 'borradores' | 'sinPagar' | 'comprado30'
>;

export const PURCHASE_SEARCH: ListSearchDefinition = {
  placeholder: 'Proveedor, número, factura, producto…',
  noun: ['compra', 'compras'],
  quick: [
    { key: 'recepcion', value: 'pendiente', label: 'Por recibir' },
    { key: 'pago', value: 'impaga', label: 'Sin pagar' },
    { key: 'estado', value: 'BORRADOR', label: 'Borradores' },
    { key: 'factura', value: 'sin', label: 'Sin factura' },
  ],
  buttons: ['proveedor', 'estado', 'pago'],
  filters: [
    { key: 'proveedor', label: 'Proveedor' },
    { key: 'estado', label: 'Estado' },
    { key: 'pago', label: 'Pago' },
    { key: 'factura', label: 'Factura' },
    { key: 'producto', label: 'Producto comprado' },
  ],
  choices: [WHEN],
  ranges: [DATES, AMOUNT],
  orders: [
    { value: 'nuevos', label: 'Más nuevas' },
    { value: 'viejos', label: 'Más viejas' },
    { value: 'total', label: 'Mayor importe' },
    { value: 'debe', label: 'Mayor deuda' },
  ],
};

export interface SupplierRow {
  id: string;
  nombre: string;
  cuit: string | null;
  condicionIva: IvaCondition | null;
  plazoPagoDias: number | null;
  telefono: string | null;
  email: string | null;
  activo: boolean;
  debe: number;
  comprado: number;
  compras: number;
  ultimaCompra: string | null;
}
export type SupplierList = ListResults<
  SupplierRow,
  'todos' | 'conDeuda' | 'deuda' | 'sinCuit' | 'deBaja'
>;

export const SUPPLIER_SEARCH: ListSearchDefinition = {
  placeholder: 'Nombre, CUIT, teléfono…',
  noun: ['proveedor', 'proveedores'],
  quick: [
    { key: 'deuda', value: 'con', label: 'Con deuda' },
    { key: 'cuit', value: 'sin', label: 'Sin CUIT' },
    { key: 'activo', value: 'no', label: 'Dados de baja' },
  ],
  buttons: ['pago', 'iva'],
  filters: [
    { key: 'deuda', label: 'Deuda' },
    { key: 'activo', label: 'Situación' },
    { key: 'pago', label: 'Forma de pago' },
    { key: 'iva', label: 'Condición de IVA' },
    { key: 'cuit', label: 'CUIT' },
  ],
  choices: [],
  ranges: [],
  orders: [
    { value: 'nombre', label: 'Nombre' },
    { value: 'debe', label: 'Mayor deuda' },
    { value: 'comprado', label: 'Más comprado' },
    { value: 'ultima', label: 'Última compra' },
  ],
};

export interface DocumentRow extends RecentDocument {
  /** Null for what charges nothing (a credit note). */
  debe: boolean | null;
  grupo: Payables['ordenes'][number]['grupo'] | null;
}
export type DocumentList = ListResults<DocumentRow, 'todos' | 'sinPagar' | 'vencidas' | 'sinFoto'>;

export const DOCUMENT_SEARCH: ListSearchDefinition = {
  placeholder: 'Número, proveedor, CAE, producto…',
  noun: ['documento', 'documentos'],
  quick: [
    { key: 'vencimiento', value: 'VENCIDO', label: 'Vencidos' },
    { key: 'vencimiento', value: 'ESTA_SEMANA', label: 'Vencen esta semana' },
    { key: 'pago', value: 'debe', label: 'Sin pagar' },
    { key: 'arca', value: 'sin-cae', label: 'Sin CAE' },
    { key: 'hojas', value: 'sin', label: 'Sin foto' },
  ],
  buttons: ['proveedor', 'tipo'],
  filters: [
    { key: 'proveedor', label: 'Proveedor' },
    { key: 'tipo', label: 'Tipo' },
    { key: 'pago', label: 'Pago' },
    { key: 'vencimiento', label: 'Vencimiento' },
    { key: 'arca', label: 'ARCA' },
    { key: 'hojas', label: 'Foto' },
    { key: 'producto', label: 'Producto comprado' },
  ],
  choices: [WHEN],
  ranges: [DATES, AMOUNT],
  orders: [
    { value: 'nuevos', label: 'Más nuevos' },
    { value: 'viejos', label: 'Más viejos' },
    { value: 'vencimiento', label: 'Lo que vence primero' },
    { value: 'importe', label: 'Mayor importe' },
  ],
};

export interface PayableList extends ListResults<
  Payables['ordenes'][number],
  'total' | 'vencido' | 'estaSemana' | 'masAdelante'
> {
  hoy: string;
  /** What the filtered ones add up to. */
  suma: number;
}

export const PAYABLE_SEARCH: ListSearchDefinition = {
  placeholder: 'Proveedor, número, factura…',
  noun: ['compra por pagar', 'compras por pagar'],
  quick: [
    { key: 'vencimiento', value: 'VENCIDO', label: 'Vencido' },
    { key: 'vencimiento', value: 'ESTA_SEMANA', label: 'Esta semana' },
    { key: 'vencimiento', value: 'MAS_ADELANTE', label: 'Más adelante' },
    { key: 'factura', value: 'sin', label: 'Sin factura' },
  ],
  buttons: ['proveedor'],
  filters: [
    { key: 'proveedor', label: 'Proveedor' },
    { key: 'vencimiento', label: 'Vencimiento' },
    { key: 'factura', label: 'Factura' },
  ],
  choices: [],
  ranges: [{ ...AMOUNT, label: 'Saldo' }],
  orders: [
    { value: 'vence', label: 'Lo que vence primero' },
    { value: 'saldo', label: 'Mayor saldo' },
    { value: 'proveedor', label: 'Proveedor' },
  ],
};

export interface SaleListRow {
  id: string;
  numero: number | null;
  numeroFormateado: string | null;
  estado: 'CONFIRMADA' | 'ANULADA';
  total: string;
  saldo: string;
  estadoCobro: string;
  estadoDevolucion?: string;
  pedidoId: string | null;
  createdAt: string;
  medios: string[];
  Cliente: { id: string; nombre: string } | null;
  Usuario: { nombre: string } | null;
}
export type SaleList = ListResults<SaleListRow, 'todas' | 'hoy' | 'sinCobrar' | 'parcial'>;

export const SALE_SEARCH: ListSearchDefinition = {
  placeholder: 'Número, cliente, vendedor, producto…',
  noun: ['venta', 'ventas'],
  quick: [
    { key: 'cobro', value: 'PENDIENTE', label: 'Sin cobrar' },
    { key: 'cobro', value: 'PARCIAL', label: 'Cobro parcial' },
    { key: 'origen', value: 'pedido', label: 'De la tienda' },
    { key: 'estado', value: 'ANULADA', label: 'Anuladas' },
  ],
  buttons: ['cliente', 'medio', 'vendedor'],
  filters: [
    { key: 'cliente', label: 'Cliente' },
    { key: 'vendedor', label: 'Quién vendió' },
    { key: 'medio', label: 'Medio de pago' },
    { key: 'cobro', label: 'Cobro' },
    { key: 'producto', label: 'Producto vendido' },
    { key: 'estado', label: 'Situación' },
    { key: 'comprobante', label: 'Comprobante' },
    { key: 'origen', label: 'De dónde vino' },
  ],
  choices: [WHEN],
  ranges: [DATES, AMOUNT],
  orders: [
    { value: 'nuevos', label: 'Más nuevas' },
    { value: 'viejos', label: 'Más viejas' },
    { value: 'total-desc', label: 'Mayor importe' },
    { value: 'total-asc', label: 'Menor importe' },
  ],
};

/** BR-SRC-015: the names the history had before. */
export const OLD_SALE_NAMES: readonly OldName[] = [
  { from: 'numero', to: 'q' },
  { from: 'clienteId', to: 'cliente' },
  { from: 'estadoCobro', to: 'cobro' },
];
