import { allows, type ViewerLike } from './viewer';
import { formatMoney, parseArsNumber } from './format';
import { paymentFrom, type PaymentInput } from './sales';

/** OR-B4-081: the customers' current account, as GET /cuenta-corriente and GET /clientes/:id/deuda answer it. */
export interface Debtor {
  id: string;
  nombre: string;
  telefono: string | null;
  deuda: string;
  /** The oldest debt's day, YYYY-MM-DD. */
  desde: string;
  cantidad: number;
  /** OR-B4-082: how they pay, or what was decided by hand; and how much more they may take (null = no limit). */
  motivo: CreditReason;
  porcentaje: number | null;
  disponible: string | null;
}
export interface Debtors {
  total: string;
  /** Whether the automatic rules stop a sale; off, they are only advice. */
  reglas: boolean;
  clientes: Debtor[];
}
export interface SaleDebt {
  id: string;
  numero: number | null;
  fecha: string;
  total?: string;
  saldo: string;
}
export interface PriorDebt {
  id: string;
  /** YYYY-MM-DD. */
  fecha: string;
  nota?: string | null;
  monto?: string;
  saldo: string;
}
export interface Account {
  deuda: string;
  ventas: SaleDebt[];
  anteriores: PriorDebt[];
}

export type CreditReason = 'BUEN_PAGADOR' | 'PAGA_UNA_PARTE' | 'PAGA_POCO' | 'POCOS_DATOS' | 'SUSPENDIDO' | 'TOPE_MANUAL';
export interface Credit {
  motivo: CreditReason;
  tope: string | null;
  disponible: string | null;
  /** Whether a sale over it is stopped. */
  aplica: boolean;
}
export type PlanFrequency = 'SEMANAL' | 'QUINCENAL' | 'MENSUAL';
export interface PaymentPlan {
  id: string;
  total: string;
  frecuencia: PlanFrequency;
  nota: string | null;
  estado: 'AL_DIA' | 'ATRASADO' | 'CUMPLIDO';
  cuotas: Array<{ numero: number; vence: string; monto: string; pagado: string; estado: 'PAGADA' | 'VENCIDA' | 'PENDIENTE' }>;
}
export interface Movement {
  tipo: 'VENTA' | 'ANTERIOR' | 'PAGO';
  id: string;
  /** YYYY-MM-DD. */
  dia: string;
  numero: number | null;
  detalle: string | null;
  monto: string;
  saldo: string;
}
/** GET /cuenta-corriente/:clienteId (OR-B4-082). */
export interface CustomerAccount {
  cliente: { id: string; nombre: string; telefono: string | null };
  deuda: string;
  comportamiento: { porcentaje: number | null; pagos: number; promedio: string; dias: number | null };
  credito: Credit;
  marca: { suspendido: boolean; limite: string | null; motivo: string | null };
  acuerdo: PaymentPlan | null;
  reglas: boolean;
  /** Newest first. */
  movimientos: Movement[];
}

/** How each customer pays, in words. */
export const CREDIT_REASONS: Record<CreditReason, { label: string; tone: string }> = {
  BUEN_PAGADOR: { label: 'Buen pagador', tone: 'success' },
  PAGA_UNA_PARTE: { label: 'Paga una parte', tone: 'warning' },
  PAGA_POCO: { label: 'Paga poco', tone: 'danger' },
  POCOS_DATOS: { label: 'Pocos datos', tone: 'muted' },
  SUSPENDIDO: { label: 'Suspendido', tone: 'danger' },
  TOPE_MANUAL: { label: 'Tope a mano', tone: 'secondary' },
};
export const PLAN_FREQUENCIES: ReadonlyArray<{ value: PlanFrequency; label: string }> = [
  { value: 'SEMANAL', label: 'Todas las semanas' },
  { value: 'QUINCENAL', label: 'Cada 15 días' },
  { value: 'MENSUAL', label: 'Todos los meses' },
];
export const PLAN_STATES = {
  AL_DIA: { label: 'Al día', tone: 'success' },
  ATRASADO: { label: 'Atrasado', tone: 'danger' },
  CUMPLIDO: { label: 'Cumplido', tone: 'muted' },
} as const;
export const INSTALLMENT_STATES = {
  PAGADA: { label: 'Pagada', tone: 'success' },
  VENCIDA: { label: 'Vencida', tone: 'danger' },
  PENDIENTE: { label: 'Pendiente', tone: 'muted' },
} as const;

/** «Puede llevar»: how much more they may take on credit. */
export const availableText = (disponible: string | null) => (disponible === null ? 'Sin tope' : formatMoney(disponible));

/** The customer's rule, explained. */
export function creditText({ motivo, tope, disponible }: Credit): string {
  const more = formatMoney(disponible);
  const nothingLeft = Number(disponible) <= 0;
  switch (motivo) {
    case 'SUSPENDIDO':
      return 'No se le fía más hasta que lo habilites de nuevo.';
    case 'TOPE_MANUAL':
      return `Decidiste que puede deber hasta ${formatMoney(tope)}. Ahora puede llevar ${more}.`;
    case 'BUEN_PAGADOR':
      return `Puede deber hasta ${formatMoney(tope)}, lo que suele pagar cada vez. Ahora puede llevar ${more}.`;
    case 'PAGA_UNA_PARTE':
      return nothingLeft
        ? 'Para llevar más, primero tiene que pagar una parte.'
        : `Puede llevar ${more}, lo que pagó desde la última vez que llevó.`;
    case 'PAGA_POCO':
      return 'Conviene que pague en el momento, y arreglar en cuotas lo que ya debe.';
    default:
      return 'Todavía hay pocas compras para saber cómo paga. No tiene tope.';
  }
}

/** When leaving `amount` owed breaks the customer's rule, why; null when it may. */
export function overCredit(credit: Credit, amount: number): string | null {
  if (!credit.aplica || credit.disponible === null || amount <= Number(credit.disponible) + 0.001) return null;
  if (credit.motivo === 'SUSPENDIDO') return 'Tiene la cuenta suspendida: no se le fía hasta que se la habilite de nuevo.';
  if (Number(credit.disponible) <= 0) return 'Ya no puede llevar más sin pagar. Que pague una parte primero.';
  return `Puede llevar hasta ${formatMoney(credit.disponible)} sin pagar.`;
}

/** Mirrors the matrix: who sees the accounts collects; only Owner and Admin write a prior debt. */
export const canWritePriorDebts = (viewer: ViewerLike) => allows(viewer, 'RECEIVABLES_MANAGE', ['OWNER', 'ADMIN']);

/** Today in Argentina, YYYY-MM-DD. */
export const todayBA = (now = new Date()) => now.toLocaleDateString('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' });

/** "2026-12-30" as "30/12/2026", without passing through a time zone. */
export const formatDay = (day: string) => day.split('-').reverse().join('/');

/** How long ago, as people say it: hoy, ayer, hace 5 días. */
export function sinceText(day: string, today = todayBA()): string {
  const days = Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${day}T00:00:00Z`)) / 86_400_000);
  if (days <= 0) return 'hoy';
  return days === 1 ? 'ayer' : `hace ${days} días`;
}

const plain = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** The debtors whose name or phone has the text (accents do not matter). */
export function searchDebtors(debtors: Debtor[], query: string): Debtor[] {
  const text = plain(query.trim());
  if (!text) return debtors;
  return debtors.filter((d) => plain(d.nombre).includes(text) || (d.telefono ?? '').includes(text));
}

/** A typed amount in pesos, positive and with cents at most; null when it is not one. */
export function amountFrom(raw: FormDataEntryValue | null): number | null {
  const n = parseArsNumber(raw);
  if (n === null || Number.isNaN(n) || n <= 0) return null;
  return Math.round(n * 100) / 100;
}

/** What the customer pays now: all or part of `owed`, by one method. */
export function collectionFrom(form: FormData, owed: number): PaymentInput {
  const amount = amountFrom(form.get('monto'));
  if (amount === null) return { ok: false, message: 'Escribí cuánto paga, en números.' };
  if (amount > owed + 0.001) return { ok: false, message: 'Paga más de lo que debe. Si te da de más en efectivo, ponelo en «Paga con» y te decimos el vuelto.' };
  return paymentFrom(form, amount);
}

export type PriorDebtInput =
  | { ok: true; clienteId: string | null; cliente: { nombre: string; telefono?: string } | null; body: { monto: number; fecha?: string; nota?: string } }
  | { ok: false; message: string };

/** «Anotar lo que ya debía»: an existing customer, or a new one with name and phone. */
export function priorDebtFrom(form: FormData): PriorDebtInput {
  const text = (key: string) => String(form.get(key) ?? '').trim();
  const clienteId = text('clienteId') || null;
  const nombre = text('nombre');
  if (!clienteId && !nombre) return { ok: false, message: 'Elegí el cliente o escribí el nombre.' };
  const monto = amountFrom(form.get('monto'));
  if (monto === null) return { ok: false, message: 'Escribí cuánto debe, en números.' };
  const fecha = text('fecha');
  if (fecha && fecha > todayBA()) return { ok: false, message: 'La fecha no puede ser futura.' };
  const telefono = text('telefono');
  const nota = text('nota').slice(0, 200);
  return {
    ok: true,
    clienteId,
    cliente: clienteId ? null : { nombre, ...(telefono ? { telefono } : {}) },
    body: { monto, ...(fecha ? { fecha } : {}), ...(nota ? { nota } : {}) },
  };
}

/** «Decidir a mano»: suspended with its reason, an own limit, or back to the rules. */
export function creditDecisionFrom(form: FormData):
  | { ok: true; body: { suspendido: boolean; limite: number | null; motivo?: string } }
  | { ok: false; message: string } {
  const choice = String(form.get('decision') ?? '');
  const motivo = String(form.get('motivo') ?? '').trim();
  const reason = motivo ? { motivo } : {};
  if (choice === 'reglas') return { ok: true, body: { suspendido: false, limite: null, ...reason } };
  if (choice === 'suspender') {
    if (motivo.length < 3) return { ok: false, message: 'Contá por qué lo suspendés (al menos 3 letras).' };
    return { ok: true, body: { suspendido: true, limite: null, motivo } };
  }
  if (choice !== 'tope') return { ok: false, message: 'Elegí una opción.' };
  const typed = String(form.get('limite') ?? '').trim();
  const limite = typed ? parseArsNumber(typed) : null;
  if (limite === null || Number.isNaN(limite) || limite < 0) return { ok: false, message: 'Escribí hasta cuánto puede deber, en números.' };
  return { ok: true, body: { suspendido: false, limite: Math.round(limite * 100) / 100, ...reason } };
}

/** «Arreglar en cuotas». */
export function planFrom(form: FormData, owed: number, today = todayBA()):
  | { ok: true; body: { total: number; cuotas: number; frecuencia: PlanFrequency; primerVencimiento: string; nota?: string } }
  | { ok: false; message: string } {
  const total = amountFrom(form.get('total'));
  if (total === null) return { ok: false, message: 'Escribí cuánto va a pagar en total, en números.' };
  if (total > owed + 0.001) return { ok: false, message: `No puede ser más de lo que debe (${formatMoney(owed)}).` };
  const cuotas = Number(form.get('cuotas'));
  if (!Number.isInteger(cuotas) || cuotas < 1 || cuotas > 60) return { ok: false, message: 'Las cuotas van de 1 a 60.' };
  const frecuencia = PLAN_FREQUENCIES.find(({ value }) => value === form.get('frecuencia'))?.value;
  if (!frecuencia) return { ok: false, message: 'Elegí cada cuánto paga.' };
  const primerVencimiento = String(form.get('primerVencimiento') ?? '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(primerVencimiento)) return { ok: false, message: 'Elegí el día de la primera cuota.' };
  if (primerVencimiento < today) return { ok: false, message: 'La primera cuota no puede ser en un día que ya pasó.' };
  const nota = String(form.get('nota') ?? '').trim().slice(0, 200);
  return { ok: true, body: { total, cuotas, frecuencia, primerVencimiento, ...(nota ? { nota } : {}) } };
}

const CODES: Record<string, string> = {
  PAGO_EXCEDE_SALDO: 'Paga más de lo que debe. Recargá la página: puede que alguien ya le haya cobrado.',
  MEDIO_PAGO_DEL_DESCUENTO: 'Una de sus ventas tiene el descuento de un medio de pago: cobrala con ese medio.',
  FECHA_FUTURA: 'La fecha no puede ser futura.',
  FECHA_INVALIDA: 'La fecha no es válida.',
  DEUDA_CON_COBROS: 'Ya se cobró una parte de esta deuda: no se puede anular.',
  DEUDA_ANULADA: 'Esa deuda ya estaba anulada.',
  DEUDA_NO_ENCONTRADA: 'Esa deuda ya no existe.',
  MOTIVO_REQUERIDO: 'Contá el motivo (al menos 3 letras).',
  FECHA_PASADA: 'La primera cuota no puede ser en un día que ya pasó.',
  ACUERDO_EXCEDE_DEUDA: 'Las cuotas suman más de lo que debe. Recargá la página: puede que haya pagado una parte.',
  ACUERDO_VIGENTE: 'Ya tiene un arreglo en cuotas. Anulalo antes de hacer otro.',
  ACUERDO_NO_ENCONTRADO: 'Ese arreglo ya no existe.',
  ACUERDO_ANULADO: 'Ese arreglo ya estaba anulado.',
};

/** The API's code in words, or null when this screen has none for it. */
export const accountErrorMessage = (code: string): string | null => CODES[code] ?? null;
