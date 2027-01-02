import type {
  CondicionIva,
  ConstatacionArca,
  EstadoCompra,
  TipoDocumentoProveedor,
} from '@prisma/client';
import { dateRange, inRange } from '../search/dates';
import {
  WITHOUT,
  amountOf,
  byText,
  chosenLists,
  oneOf,
  pageInfo,
  pageOf,
  searchList,
  suggestions,
  typedText,
  wordsScorer,
  type ListField,
} from '../search/list-search';
import type { DueGroup } from './supplier-documents';

/**
 * SSD-SRC-001 stage 3 — the four lists of Compras: pure rules, no I/O. Each one says its fields,
 * its texts, its orders and its number cards; the rest is the search of every list.
 */
export const PURCHASES_PAGE = 25;

type Query = Record<string, unknown>;
/** What a product is called, by id: purchases and documents only carry the ids. */
export type ProductNames = Map<string, { nombre: string; codigo: string }>;

const productTexts = (ids: string[], names: ProductNames) =>
  ids.flatMap((id) => {
    const product = names.get(id);
    return product ? [product.nombre, product.codigo] : [];
  });

const productField = <Row extends { productos: string[] }>(names: ProductNames) => ({
  key: 'producto' as const,
  values: (r: Row) => r.productos,
  label: (id: string) => names.get(id)?.nombre ?? '',
});

const supplierField = <Row extends { proveedorId: string; proveedor: string }>() => ({
  key: 'proveedor' as const,
  values: (r: Row) => [r.proveedorId],
  label: (_: string, r: Row) => r.proveedor,
});

const between = (amount: number, query: Query) => {
  const [min, max] = [amountOf(query.importe_min), amountOf(query.importe_max)];
  return (min === null || amount >= min) && (max === null || amount <= max);
};

const countOf =
  <Row>(rows: readonly Row[]) =>
  (is: (r: Row) => boolean) =>
    rows.filter(is).length;
const sumOf = <Row>(rows: readonly Row[], amount: (r: Row) => number) =>
  Math.round(rows.reduce((sum, r) => sum + amount(r), 0) * 100) / 100;

const DUE: ReadonlyArray<readonly [DueGroup, string]> = [
  ['VENCIDO', 'Vencido'],
  ['ESTA_SEMANA', 'Vence esta semana'],
  ['MAS_ADELANTE', 'Vence más adelante'],
];

// ---- Purchases ------------------------------------------------------------------------------

export type PurchaseSearchRow = {
  id: string;
  numero: number | null;
  numeroFactura: string | null;
  estado: EstadoCompra;
  total: number;
  saldo: number;
  pagado: number;
  fecha: number;
  proveedorId: string;
  proveedor: string;
  productos: string[];
  /** «Factura A 0008-00010294», the ones that stand. */
  documentos: string[];
};

/** What is owed on it; empty while there is nothing to pay yet, and once it was cancelled. */
function paymentValues(r: PurchaseSearchRow): string[] {
  if (r.estado === 'BORRADOR' || r.estado === 'CANCELADA') return [];
  if (r.saldo <= 0) return r.estado === 'EMITIDA' ? [] : ['pagada'];
  return [r.pagado > 0 ? 'parcial' : 'impaga'];
}

const isOwed = (r: PurchaseSearchRow) =>
  paymentValues(r).some((v) => v === 'parcial' || v === 'impaga');
const isComing = (r: PurchaseSearchRow) =>
  r.estado === 'EMITIDA' || r.estado === 'RECEPCION_PARCIAL';

export function searchPurchases(
  rows: PurchaseSearchRow[],
  names: ProductNames,
  query: Query,
  now = Date.now(),
) {
  type Key = 'estado' | 'recepcion' | 'proveedor' | 'pago' | 'factura' | 'producto';
  const fields: ReadonlyArray<ListField<PurchaseSearchRow, Key>> = [
    {
      key: 'estado',
      fixed: [
        ['BORRADOR', 'Borrador'],
        ['EMITIDA', 'Emitida'],
        ['RECEPCION_PARCIAL', 'Recibida en parte'],
        ['RECIBIDA', 'Recibida'],
        ['CERRADA', 'Cerrada con faltante'],
        ['CANCELADA', 'Cancelada'],
      ],
      values: (r) => [r.estado],
    },
    {
      key: 'recepcion',
      fixed: [['pendiente', 'Por recibir']],
      values: (r) => (isComing(r) ? ['pendiente'] : []),
    },
    supplierField(),
    {
      key: 'pago',
      fixed: [
        ['impaga', 'Sin pagar'],
        ['parcial', 'Pagada en parte'],
        ['pagada', 'Pagada'],
      ],
      values: paymentValues,
    },
    {
      key: 'factura',
      fixed: [
        ['con', 'Con factura o remito'],
        ['sin', 'Sin factura ni remito'],
      ],
      values: (r) => [r.documentos.length > 0 || r.numeroFactura ? 'con' : 'sin'],
    },
    productField(names),
  ];
  const q = typedText(query.q);
  const score = wordsScorer(q);
  const dates = dateRange(query, now);
  const order = oneOf(query.orden);
  const found = searchList({
    rows,
    fields,
    chosen: chosenLists(query, fields),
    keep: (r) => inRange(r.fecha, dates) && between(r.total, query),
    score: (r) =>
      score([
        r.proveedor,
        r.numero ? `OC ${r.numero}` : null,
        r.numeroFactura,
        ...r.documentos.flatMap(numberTexts),
        ...productTexts(r.productos, names),
      ]),
    compare: ({ row: a }, { row: b }) => {
      if (order === 'viejos') return a.fecha - b.fecha;
      if (order === 'total') return b.total - a.total || b.fecha - a.fecha;
      if (order === 'debe') return b.saldo - a.saldo || b.fecha - a.fecha;
      return b.fecha - a.fecha;
    },
    page: pageOf(query.pagina),
    pageSize: PURCHASES_PAGE,
  });
  const count = countOf(rows);
  const month = dateRange({ periodo: '30d' }, now);
  return {
    ...pageInfo(found),
    filas: found.rows.map(({ productos, fecha, ...r }) => ({
      ...r,
      fecha: new Date(fecha).toISOString(),
      productos: productos.length,
    })),
    sugerencias: suggestions(q, found.opciones, ['proveedor', 'producto']),
    tarjetas: {
      todas: rows.length,
      porRecibir: count(isComing),
      borradores: count((r) => r.estado === 'BORRADOR'),
      sinPagar: count(isOwed),
      comprado30: sumOf(
        rows.filter(
          (r) => r.estado !== 'BORRADOR' && r.estado !== 'CANCELADA' && inRange(r.fecha, month),
        ),
        (r) => r.total,
      ),
    },
  };
}

/** A receipt is looked for as printed or only by its number, without the zeros in front. */
function numberTexts(label: string): string[] {
  const number = /(\d+)-(\d+)$/.exec(label);
  return number ? [label, `${Number(number[1])} ${Number(number[2])}`] : [label];
}

// ---- Suppliers ------------------------------------------------------------------------------

export type SupplierSearchRow = {
  id: string;
  nombre: string;
  cuit: string | null;
  condicionIva: CondicionIva | null;
  plazoPagoDias: number | null;
  telefono: string | null;
  email: string | null;
  activo: boolean;
  debe: number;
  comprado: number;
  compras: number;
  ultimaCompra: number | null;
};

export function searchSuppliers(rows: SupplierSearchRow[], query: Query) {
  type Key = 'activo' | 'deuda' | 'pago' | 'iva' | 'cuit';
  const fields: ReadonlyArray<ListField<SupplierSearchRow, Key>> = [
    {
      key: 'activo',
      fixed: [
        ['si', 'Activos'],
        ['no', 'Dados de baja'],
      ],
      values: (r) => [r.activo ? 'si' : 'no'],
    },
    {
      key: 'deuda',
      fixed: [
        ['con', 'Con deuda'],
        ['sin', 'Sin deuda'],
      ],
      values: (r) => [r.debe > 0 ? 'con' : 'sin'],
    },
    {
      key: 'pago',
      fixed: [
        ['contado', 'Al contado'],
        ['plazo', 'Con días para pagar'],
      ],
      values: (r) => (r.plazoPagoDias === null ? [] : [r.plazoPagoDias > 0 ? 'plazo' : 'contado']),
    },
    {
      key: 'iva',
      fixed: [
        ['RESPONSABLE_INSCRIPTO', 'Responsable inscripto'],
        ['MONOTRIBUTO', 'Monotributo'],
        ['EXENTO', 'Exento'],
        ['CONSUMIDOR_FINAL', 'Consumidor final'],
        [WITHOUT, 'Sin cargar'],
      ],
      values: (r) => [r.condicionIva ?? WITHOUT],
    },
    {
      key: 'cuit',
      fixed: [
        ['con', 'Con CUIT'],
        ['sin', 'Sin CUIT'],
      ],
      values: (r) => [r.cuit ? 'con' : 'sin'],
    },
  ];
  const score = wordsScorer(typedText(query.q));
  const order = oneOf(query.orden);
  const found = searchList({
    rows,
    fields,
    chosen: chosenLists(query, fields),
    score: (r) =>
      // The CUIT is found with its dashes or without them.
      score([
        r.nombre,
        r.cuit,
        r.cuit?.replace(/^(\d{2})(\d{8})(\d)$/, '$1 $2 $3'),
        r.telefono,
        r.email,
      ]),
    compare: ({ row: a }, { row: b }) => {
      const first =
        order === 'debe'
          ? b.debe - a.debe
          : order === 'comprado'
            ? b.comprado - a.comprado
            : order === 'ultima'
              ? (b.ultimaCompra ?? 0) - (a.ultimaCompra ?? 0)
              : 0;
      return first || byText(a.nombre, b.nombre);
    },
    page: pageOf(query.pagina),
    pageSize: PURCHASES_PAGE,
  });
  const count = countOf(rows);
  return {
    ...pageInfo(found),
    filas: found.rows.map((r) => ({
      ...r,
      ultimaCompra: r.ultimaCompra === null ? null : new Date(r.ultimaCompra).toISOString(),
    })),
    sugerencias: [],
    tarjetas: {
      todos: rows.length,
      conDeuda: count((r) => r.debe > 0),
      deuda: sumOf(rows, (r) => r.debe),
      sinCuit: count((r) => !r.cuit),
      deBaja: count((r) => !r.activo),
    },
  };
}

// ---- Supplier documents ---------------------------------------------------------------------

export type DocumentSearchRow = {
  id: string;
  tipo: TipoDocumentoProveedor;
  etiqueta: string;
  fecha: number;
  vencimiento: number;
  importe: number;
  cae: string | null;
  sinAutorizacion: boolean;
  arca: ConstatacionArca | null;
  hojas: number;
  proveedorId: string;
  proveedor: string;
  productos: string[];
  /** Whether some order it charges is still owed; null for what charges nothing (credit notes). */
  debe: boolean | null;
  /** When it has to be paid, only while it is owed. */
  grupo: DueGroup | null;
};

export function searchDocuments(
  rows: DocumentSearchRow[],
  names: ProductNames,
  query: Query,
  now = Date.now(),
) {
  type Key = 'tipo' | 'proveedor' | 'pago' | 'vencimiento' | 'arca' | 'hojas' | 'producto';
  const fields: ReadonlyArray<ListField<DocumentSearchRow, Key>> = [
    {
      key: 'tipo',
      fixed: [
        ['FACTURA', 'Facturas'],
        ['REMITO', 'Remitos'],
        ['NOTA_CREDITO', 'Notas de crédito'],
        ['NOTA_DEBITO', 'Notas de débito'],
      ],
      values: (r) => [r.tipo],
    },
    supplierField(),
    {
      key: 'pago',
      fixed: [
        ['debe', 'Sin pagar'],
        ['pagada', 'Pagada'],
      ],
      values: (r) => (r.debe === null ? [] : [r.debe ? 'debe' : 'pagada']),
    },
    { key: 'vencimiento', fixed: DUE, values: (r) => (r.grupo ? [r.grupo] : []) },
    {
      key: 'arca',
      fixed: [
        ['VERIFICADA', 'Verificada por ARCA'],
        ['RECHAZADA', 'ARCA no la reconoce'],
        ['sin-consultar', 'Sin consultar'],
        ['sin-cae', 'Sin CAE'],
      ],
      values: (r) => {
        if (r.sinAutorizacion) return ['sin-cae'];
        if (r.tipo === 'REMITO') return [];
        return [r.arca && r.arca !== 'SIN_CONSULTAR' ? r.arca : 'sin-consultar'];
      },
    },
    {
      key: 'hojas',
      fixed: [
        ['con', 'Con foto'],
        ['sin', 'Sin foto'],
      ],
      values: (r) => [r.hojas > 0 ? 'con' : 'sin'],
    },
    productField(names),
  ];
  const q = typedText(query.q);
  const score = wordsScorer(q);
  const dates = dateRange(query, now);
  const order = oneOf(query.orden);
  const found = searchList({
    rows,
    fields,
    chosen: chosenLists(query, fields),
    keep: (r) => inRange(r.fecha, dates) && between(r.importe, query),
    score: (r) =>
      score([r.proveedor, ...numberTexts(r.etiqueta), r.cae, ...productTexts(r.productos, names)]),
    compare: ({ row: a }, { row: b }) => {
      if (order === 'viejos') return a.fecha - b.fecha;
      if (order === 'importe') return b.importe - a.importe || b.fecha - a.fecha;
      if (order === 'vencimiento') {
        // What is still to be paid, the soonest first; then the rest.
        return Number(b.debe === true) - Number(a.debe === true) || a.vencimiento - b.vencimiento;
      }
      return b.fecha - a.fecha;
    },
    page: pageOf(query.pagina),
    pageSize: PURCHASES_PAGE,
  });
  const count = countOf(rows);
  return {
    ...pageInfo(found),
    ids: found.rows.map((r) => r.id),
    sugerencias: suggestions(q, found.opciones, ['proveedor', 'producto']),
    tarjetas: {
      todos: rows.length,
      sinPagar: count((r) => r.debe === true),
      vencidas: count((r) => r.grupo === 'VENCIDO'),
      sinFoto: count((r) => r.hojas === 0),
    },
  };
}

// ---- What is owed ---------------------------------------------------------------------------

export type PayableRow = {
  compraId: string;
  numero: number | null;
  proveedor: { id: string; nombre: string };
  saldo: { toNumber: () => number };
  documento: string | null;
  vencimiento: string;
  diasAtraso: number;
  grupo: DueGroup;
};

export function searchPayables<Row extends PayableRow>(rows: Row[], query: Query) {
  type Key = 'vencimiento' | 'proveedor' | 'factura';
  const fields: ReadonlyArray<ListField<Row, Key>> = [
    { key: 'vencimiento', fixed: DUE, values: (r) => [r.grupo] },
    { key: 'proveedor', values: (r) => [r.proveedor.id], label: (_, r) => r.proveedor.nombre },
    {
      key: 'factura',
      fixed: [
        ['con', 'Con factura o remito'],
        ['sin', 'Sin factura ni remito'],
      ],
      values: (r) => [r.documento ? 'con' : 'sin'],
    },
  ];
  const owed = (r: Row) => r.saldo.toNumber();
  const q = typedText(query.q);
  const score = wordsScorer(q);
  const order = oneOf(query.orden);
  const found = searchList({
    rows,
    fields,
    chosen: chosenLists(query, fields),
    keep: (r) => between(owed(r), query),
    score: (r) =>
      score([
        r.proveedor.nombre,
        r.numero ? `OC ${r.numero}` : null,
        ...(r.documento ? numberTexts(r.documento) : []),
      ]),
    compare: ({ row: a }, { row: b }) => {
      const byDue = a.vencimiento.localeCompare(b.vencimiento);
      if (order === 'saldo') return owed(b) - owed(a) || byDue;
      if (order === 'proveedor') return byText(a.proveedor.nombre, b.proveedor.nombre) || byDue;
      return byDue;
    },
    page: pageOf(query.pagina),
    pageSize: PURCHASES_PAGE,
  });
  const inGroup = (grupo: DueGroup) =>
    sumOf(
      rows.filter((r) => r.grupo === grupo),
      owed,
    );
  return {
    ...pageInfo(found),
    filas: found.rows,
    /** What the filtered ones add up to, in every page. */
    suma: sumOf(found.ordered, owed),
    sugerencias: suggestions(q, found.opciones, ['proveedor']),
    tarjetas: {
      total: sumOf(rows, owed),
      vencido: inGroup('VENCIDO'),
      estaSemana: inGroup('ESTA_SEMANA'),
      masAdelante: inGroup('MAS_ADELANTE'),
    },
  };
}
