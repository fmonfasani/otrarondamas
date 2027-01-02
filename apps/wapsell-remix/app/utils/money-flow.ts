import { amountFrom, todayBA } from './cuenta-corriente';

/** OR-B4-083: GET /reportes/ingresos-y-gastos, what came in and went out in a period. */
export interface MoneyFlow {
  desde: string;
  hasta: string;
  ingresos: number;
  gastos: number;
  diferencia: number;
  /** Days whose income comes from the paper sheets, before Wapsell. */
  diasDePlanilla: number;
  porDia: Array<{ dia: string; ingresos: number; gastos: number }>;
  ingresosPor: Array<{ concepto: string; monto: number }>;
  gastosPor: Array<{ concepto: string; monto: number }>;
  salidas: Outgoing[];
  aparte: { puesto: number; retirado: number };
  comprasSinPagar: number;
}
export interface Outgoing {
  id: string;
  dia: string;
  concepto: string;
  detalle: string | null;
  monto: number;
}

export const EXPENSE_CATEGORIES = {
  ALQUILER: 'Alquiler',
  SERVICIOS: 'Luz, gas, internet',
  SUELDOS: 'Sueldos',
  IMPUESTOS: 'Impuestos',
  MERCADERIA: 'Mercadería sin factura',
  OTROS: 'Otros',
} as const;
export type ExpenseCategory = keyof typeof EXPENSE_CATEGORIES;

const CONCEPTS: Record<string, string> = {
  ...EXPENSE_CATEGORIES,
  VENTAS: 'Ventas cobradas',
  DEUDAS: 'Deudas que te pagaron',
  DEVOLUCIONES: 'Devoluciones',
  PROVEEDORES: 'Compras a proveedores',
  REPARTIDORES: 'Repartidores',
  CAJA: 'Gastos de la caja',
};
/** «PLANILLA:Cigarrillos» is a column of the paper sheets. */
export const conceptName = (concepto: string) =>
  concepto.startsWith('PLANILLA:') ? `Planillas: ${concepto.slice('PLANILLA:'.length).toLowerCase()}` : CONCEPTS[concepto] ?? concepto;

/** Only what was written by hand here can be voided here. */
export const writtenByHand = (concepto: string) => concepto in EXPENSE_CATEGORIES;

export const MONEY_PERIODS = [
  { value: '6m', label: 'Últimos 6 meses' },
  { value: 'mes', label: 'Este mes' },
  { value: 'mes-pasado', label: 'Mes pasado' },
  { value: '12m', label: 'Último año' },
] as const;
export type MoneyPeriod = (typeof MONEY_PERIODS)[number]['value'];

const DAY = /^\d{4}-\d{2}-\d{2}$/;
/** The first day of the month `back` months before the month of `day`. */
const monthStart = (day: string, back: number) =>
  new Date(Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1 - back, 1)).toISOString().slice(0, 10);

/** `desde`/`hasta`, or a preset in whole months; anything unreadable is the last 6 months. */
export function moneyPeriodFrom(params: URLSearchParams, today = todayBA()): { desde: string; hasta: string; periodo: MoneyPeriod | 'custom' } {
  const desde = params.get('desde') ?? '';
  const hasta = params.get('hasta') ?? '';
  if (DAY.test(desde) && DAY.test(hasta) && desde <= hasta) return { desde, hasta, periodo: 'custom' };
  const periodo = MONEY_PERIODS.find((p) => p.value === params.get('periodo'))?.value ?? '6m';
  if (periodo === 'mes-pasado') {
    const end = new Date(Date.parse(`${monthStart(today, 0)}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
    return { desde: monthStart(today, 1), hasta: end, periodo };
  }
  return { desde: monthStart(today, { mes: 0, '6m': 6, '12m': 11 }[periodo]), hasta: today, periodo };
}

export interface FlowRow {
  key: string;
  label: string;
  short: string;
  ingresos: number;
  gastos: number;
  diferencia: number;
}
const MONTHS = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
const cents = (n: number) => Math.round(n * 100) / 100;

/** By day up to about two months; by month when it is longer. */
export function flowRows(flow: Pick<MoneyFlow, 'desde' | 'hasta' | 'porDia'>): { by: 'dia' | 'mes'; rows: FlowRow[] } {
  const by = Date.parse(flow.hasta) - Date.parse(flow.desde) > 62 * 86_400_000 ? 'mes' : 'dia';
  const totals = new Map<string, { ingresos: number; gastos: number }>();
  for (const day of flow.porDia) {
    const key = by === 'mes' ? day.dia.slice(0, 7) : day.dia;
    const row = totals.get(key) ?? { ingresos: 0, gastos: 0 };
    totals.set(key, { ingresos: row.ingresos + day.ingresos, gastos: row.gastos + day.gastos });
  }
  const rows = [...totals].map(([key, t]) => {
    const month = MONTHS[Number(key.slice(5, 7)) - 1];
    const short = by === 'mes' ? month.slice(0, 3) : `${key.slice(8)}/${key.slice(5, 7)}`;
    return {
      key,
      label: by === 'mes' ? `${month} ${key.slice(0, 4)}` : short,
      short,
      ingresos: cents(t.ingresos),
      gastos: cents(t.gastos),
      diferencia: cents(t.ingresos - t.gastos),
    };
  });
  return { by, rows };
}

/** Both bars of every pair as a share (0–100) of the highest one. */
export function pairHeights(rows: FlowRow[]): Array<{ ingresos: number; gastos: number }> {
  const max = Math.max(0, ...rows.flatMap((r) => [r.ingresos, r.gastos]));
  const share = (n: number) => (max > 0 ? Math.round((Math.max(0, n) / max) * 100) : 0);
  return rows.map((r) => ({ ingresos: share(r.ingresos), gastos: share(r.gastos) }));
}

export type ExpenseInput =
  | { ok: true; body: { categoria: ExpenseCategory; monto: number; fecha?: string; nota?: string } }
  | { ok: false; message: string };

/** «Anotar gasto». */
export function expenseFrom(form: FormData, today = todayBA()): ExpenseInput {
  const text = (key: string) => String(form.get(key) ?? '').trim();
  const categoria = text('categoria');
  if (!Object.hasOwn(EXPENSE_CATEGORIES, categoria)) return { ok: false, message: 'Elegí en qué se gastó.' };
  const monto = amountFrom(form.get('monto'));
  if (monto === null) return { ok: false, message: 'Escribí cuánto pagaste, en números.' };
  const fecha = text('fecha');
  if (fecha && fecha > today) return { ok: false, message: 'La fecha no puede ser futura.' };
  const nota = text('nota').slice(0, 200);
  return { ok: true, body: { categoria: categoria as ExpenseCategory, monto, ...(fecha ? { fecha } : {}), ...(nota ? { nota } : {}) } };
}

const ERRORS: Record<string, string> = {
  FECHA_INVALIDA: 'Esa fecha no existe.',
  FECHA_FUTURA: 'La fecha no puede ser futura.',
  GASTO_NO_ENCONTRADO: 'Ese gasto ya no está. Actualizá la página.',
  GASTO_YA_ANULADO: 'Ese gasto ya estaba anulado.',
};
export const moneyErrorMessage = (code: string) => ERRORS[code] ?? code;
