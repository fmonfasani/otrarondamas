import { amountOf, stateIn, textOf } from './colaboraciones';
import { todayAR } from './reports';

/** SSD-STL-001 — what a business owes a creator, month by month, as both of them see it. */
export interface Account {
  id: string;
  anio: number;
  mes: number;
  estado: string;
  total: string;
  pagado: string;
  /** A fee «a convenir» is still to be filled in. */
  faltaMonto: boolean;
}
export interface Line {
  /** Null for the sales and returns of a day: nothing can be done on them one by one. */
  id: string | null;
  tipo: string;
  fecha: string;
  acuerdoId: string | null;
  campana: string | null;
  /** Null: a fee «a convenir» the business still has to fill in. */
  monto: string | null;
  cantidad: number | null;
  motivo: string | null;
  anulada: boolean;
}
export interface Payment {
  id: string;
  fecha: string;
  monto: string;
  referencia: string | null;
  comprobanteCreador: string | null;
  confirmadoAt: string | null;
  noRecibidoAt: string | null;
  noRecibidoMotivo: string | null;
}
export interface AccountDetail extends Account {
  lineas: Line[];
  pagos: Payment[];
}
export type WithStore = { businessId: string; comercio: { nombre: string; slug: string } | null };

/** §26: on every screen. */
export const LEGEND = 'Wapsell no cobra ni paga: lo arreglan entre ustedes.';

export const ACCOUNT_STATES: Record<string, { label: string; tone: string }> = {
  ABIERTA: { label: 'Mes en curso', tone: 'secondary' },
  A_PAGAR: { label: 'A pagar', tone: 'warning' },
  PAGADA_INFORMADA: { label: 'Pagada, sin confirmar', tone: 'secondary' },
  EN_DISPUTA: { label: 'No le llegó', tone: 'danger' },
  PAGADA_CONFIRMADA: { label: 'Pagada', tone: 'success' },
  SIN_PAGO: { label: 'Sin nada a pagar', tone: 'muted' },
};
const stateOf = stateIn(ACCOUNT_STATES);
export const accountState = (a: Pick<Account, 'estado' | 'faltaMonto'>) =>
  a.estado === 'A_PAGAR' && a.faltaMonto ? { label: 'Falta el honorario', tone: 'warning' } : stateOf(a.estado);
/** The same states, said to the creator. */
export const creatorState = stateIn({
  ...ACCOUNT_STATES,
  A_PAGAR: { label: 'Te deben', tone: 'warning' },
  PAGADA_INFORMADA: { label: '¿Te llegó?', tone: 'warning' },
  EN_DISPUTA: { label: 'Avisaste que no te llegó', tone: 'danger' },
});

const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
/** «enero de 2027». */
export const monthText = ({ anio, mes }: Pick<Account, 'anio' | 'mes'>) => `${MONTHS[mes - 1] ?? mes} de ${anio}`;
export const MONTH_OPTIONS = MONTHS.map((name, i) => ({ value: String(i + 1), label: name[0].toUpperCase() + name.slice(1) }));
/** The current year with what is still unsettled from before, and then each year back to the first one with accounts (2026). */
export const yearOptions = (today = todayAR()) => {
  const current = Number(today.slice(0, 4));
  const earlier = Array.from({ length: Math.max(0, current - 2026) }, (_, i) => String(current - 1 - i));
  return [{ value: '', label: `${current} y pendientes` }, ...earlier.map((value) => ({ value, label: value }))];
};
/** The year asked in the address, if it is one of those; empty for the first of them. */
export const yearOf = (raw: string | null, today = todayAR()) => yearOptions(today).find((y) => y.value === raw)?.value ?? '';

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
/** What a line is, in words. */
export function lineText(l: Pick<Line, 'tipo' | 'cantidad' | 'motivo'>): string {
  switch (l.tipo) {
    case 'FIJO':
      return 'Honorario';
    case 'PORCENTAJE':
      return `Porcentaje de ${plural(l.cantidad ?? 1, 'venta', 'ventas')}`;
    case 'REVERSION':
      return `${plural(l.cantidad ?? 1, 'venta anulada o devuelta', 'ventas anuladas o devueltas')}`;
    case 'AJUSTE':
      return 'Ajuste';
    case 'SALDO':
      return l.motivo ?? 'Saldo de otro mes';
    case 'PREMIO':
      return 'Premio';
    default:
      return l.tipo;
  }
}
/** What is said under it: the campaign, or why. */
export const lineNote = (l: Pick<Line, 'tipo' | 'campana' | 'motivo'>) => (l.tipo === 'SALDO' ? null : (l.motivo ?? l.campana));

/** What became of a payment, said to whoever is looking. */
export function paymentText(p: Payment, viewer: 'COMERCIO' | 'CREADOR'): string {
  const mine = viewer === 'CREADOR';
  if (p.confirmadoAt) return mine ? 'Confirmaste que te llegó' : 'El creador confirmó que le llegó';
  if (p.noRecibidoAt) return `${mine ? 'Avisaste que no te llegó' : 'El creador avisó que no le llegó'}: ${p.noRecibidoMotivo ?? ''}`;
  return mine ? 'Falta que confirmes' : 'Falta que el creador confirme';
}

/** What comes next, said to each of them, while it is not settled. */
const NEXT: Record<string, Record<'COMERCIO' | 'CREADOR', string>> = {
  A_PAGAR: {
    COMERCIO: 'Pagale al creador por tu medio habitual y después informalo acá.',
    CREADOR: 'Cuando el negocio informe el pago, vas a poder confirmar si te llegó.',
  },
  FALTA_MONTO: {
    COMERCIO: 'Cargá el honorario que quedó a convenir para poder informar el pago.',
    CREADOR: 'Falta que el negocio cargue el honorario que quedó a convenir.',
  },
  EN_DISPUTA: {
    COMERCIO: 'Hablalo con el creador. Si volvés a pagar, informá el pago nuevo.',
    CREADOR: 'Si al final te llegó, confirmalo. Si no, hablalo con el negocio.',
  },
};
/** What was left over when the creator confirmed. */
function leftOver({ total, pagado }: Account): string | null {
  const left = Number(total) - Number(pagado);
  if (left > 0) return 'Se pagó de menos: la diferencia pasó al mes siguiente.';
  return left < 0 ? 'Se pagó de más: la diferencia se descuenta el mes siguiente.' : null;
}
/** What is going on with the account and what comes next. */
export function accountNote(a: Account, viewer: 'COMERCIO' | 'CREADOR'): string | null {
  switch (a.estado) {
    case 'ABIERTA':
      return 'Se va sumando durante el mes. Cierra cuando termina.';
    case 'SIN_PAGO':
      return Number(a.total) < 0 ? 'El mes cerró en contra del creador: el saldo pasó al mes siguiente.' : 'El mes cerró en cero: no hay nada que pagar.';
    case 'PAGADA_CONFIRMADA':
      return leftOver(a);
    default:
      return NEXT[a.estado === 'A_PAGAR' && a.faltaMonto ? 'FALTA_MONTO' : a.estado]?.[viewer] ?? null;
  }
}

/** The agreement whose chat they use: the one of the latest line that has it. */
export const chatAgreement = (a: AccountDetail) => a.lineas.filter((l) => l.acuerdoId).at(-1)?.acuerdoId ?? null;
/** What is still to be told as paid; empty when nothing is. */
export function leftToPay(a: Account): string {
  const left = Number(a.total) - Number(a.pagado);
  return left > 0 ? left.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '';
}
export const canPay = (a: AccountDetail) =>
  !a.faltaMonto && (a.estado === 'A_PAGAR' || a.estado === 'EN_DISPUTA' || (a.estado === 'PAGADA_INFORMADA' && leftToPay(a) !== ''));

/** An adjustment: how much, and whether it adds or takes off. */
export function adjustmentOf(form: FormData) {
  const amount = amountOf(textOf(form, 'monto'))?.replace(/^-/, '');
  return { monto: textOf(form, 'sentido') === 'resta' && amount ? `-${amount}` : amount, motivo: textOf(form, 'motivo') };
}
export const paymentOf = (form: FormData) => ({
  fecha: textOf(form, 'fecha'),
  monto: amountOf(textOf(form, 'monto')),
  referencia: textOf(form, 'referencia') || undefined,
  comprobanteCreador: textOf(form, 'comprobanteCreador') || undefined,
});
