import { formatMoney, parseArsNumber } from './format';
import { todayAR } from './reports';

/** SSD-COL-001 — campaigns and agreements, as the panel and the creator see them. */
export type Party = 'COMERCIO' | 'CREADOR';
export interface Terms {
  version: number;
  desde: string;
  hasta: string;
  honorarioTipo: string;
  honorarioMonto: string | null;
  honorarioPorcentaje: string | null;
  notas: string | null;
  autor: string;
  createdAt: string;
}
export interface Deliverable {
  id: string;
  tipo: string;
  descripcion: string;
  fechaLimite: string;
  extensiones: number;
  estado: string;
  evidenciaUrl: string | null;
  comentarioRevision: string | null;
  enviadoAt: string | null;
  tarde: boolean;
}
export interface Metrics {
  ventas: number;
  montoAtribuido: string;
  reversiones: string;
  neto: string;
  medicion: 'ACTIVA' | 'SIN_CODIGO';
}
export interface Agreement {
  id: string;
  estado: string;
  version: number;
  turno: string;
  canceladoPor: string | null;
  motivoCodigo: string | null;
  motivoTexto: string | null;
  terminos: Terms;
  versiones: Terms[];
  entregables: Deliverable[];
}
export interface Campaign {
  id: string;
  nombre: string;
  objetivo: string | null;
  desde: string;
  hasta: string;
  estado: string;
}
/** What the creator gets: also whose it is. */
export interface CreatorAgreement extends Agreement {
  comercio: { nombre: string; slug: string } | null;
  campana: { nombre: string; desde: string; hasta: string } | null;
}

type State = { label: string; tone: string };
export const stateIn = (states: Record<string, State>) => (estado: string) => states[estado] ?? { label: estado, tone: 'muted' };

export const CAMPAIGN_STATES: Record<string, State> = {
  BORRADOR: { label: 'Borrador', tone: 'muted' },
  ABIERTA: { label: 'Abierta', tone: 'success' },
  POR_CERRAR: { label: 'Por cerrar', tone: 'warning' },
  CERRADA: { label: 'Cerrada', tone: 'muted' },
  CANCELADA: { label: 'Cancelada', tone: 'danger' },
};
export const campaignState = stateIn(CAMPAIGN_STATES);

const AGREEMENT_STATES: Record<string, State> = {
  ACEPTADO: { label: 'Aceptado', tone: 'secondary' },
  EN_CURSO: { label: 'En curso', tone: 'secondary' },
  CUMPLIDO: { label: 'Cumplido', tone: 'success' },
  INCUMPLIDO: { label: 'Incumplido', tone: 'danger' },
  RECHAZADO: { label: 'Rechazado', tone: 'danger' },
  RETIRADO: { label: 'Propuesta retirada', tone: 'muted' },
  CANCELADO: { label: 'Cancelado', tone: 'danger' },
};
const agreementLabel = stateIn(AGREEMENT_STATES);
/** A proposal says who has to answer, for whoever is looking. */
export function agreementState(a: Pick<Agreement, 'estado' | 'turno'>, viewer: Party): State {
  if (a.estado !== 'PROPUESTO') return agreementLabel(a.estado);
  if (a.turno === viewer) return { label: 'Te toca responder', tone: 'warning' };
  return { label: viewer === 'COMERCIO' ? 'Espera al creador' : 'Espera al negocio', tone: 'secondary' };
}

export const deliverableState = stateIn({
  PENDIENTE: { label: 'Pendiente', tone: 'muted' },
  ENVIADO: { label: 'Por revisar', tone: 'warning' },
  CAMBIOS_PEDIDOS: { label: 'Con cambios pedidos', tone: 'warning' },
  APROBADO: { label: 'Aprobado', tone: 'success' },
  VENCIDO: { label: 'Vencido', tone: 'danger' },
});

export const FEES = [
  { value: 'FIJO', label: 'Monto fijo' },
  { value: 'POR_VENTA', label: 'Porcentaje por venta' },
  { value: 'MIXTO', label: 'Monto fijo y porcentaje' },
  { value: 'A_CONVENIR', label: 'A convenir' },
] as const;
export const feeNeeds = (tipo: string) => ({
  monto: tipo === 'FIJO' || tipo === 'MIXTO',
  porcentaje: tipo === 'POR_VENTA' || tipo === 'MIXTO',
});
export const KINDS = [
  { value: 'POST', label: 'Posteo' },
  { value: 'HISTORIA', label: 'Historia' },
  { value: 'VIDEO', label: 'Video' },
  { value: 'RESENA', label: 'Reseña' },
  { value: 'OTRO', label: 'Otra' },
] as const;
export const REASONS = [
  { value: 'CAMBIO_DE_PLANES', label: 'Cambio de planes' },
  { value: 'FALTA_DE_RESPUESTA', label: 'Falta de respuesta' },
  { value: 'DESACUERDO', label: 'No nos pusimos de acuerdo' },
  { value: 'OTRO', label: 'Otro motivo' },
] as const;
const labelIn = (list: readonly { value: string; label: string }[], value: string) => list.find((i) => i.value === value)?.label ?? value;
export const kindLabel = (tipo: string) => labelIn(KINDS, tipo);

/** «05/02/2027», from the calendar day the API sends: no time zone moves it. */
export const formatDay = (day: string) => day.split('-').reverse().join('/');
export const formatDays = (w: { desde: string; hasta: string }) => `${formatDay(w.desde)} al ${formatDay(w.hasta)}`;
/** «08/01 al 11/02/2027», for a table: the first year only when it is another. */
export const shortDays = (w: { desde: string; hasta: string }) =>
  `${w.desde.slice(0, 4) === w.hasta.slice(0, 4) ? formatDay(w.desde).slice(0, 5) : formatDay(w.desde)} al ${formatDay(w.hasta)}`;

export function feeText(t: Pick<Terms, 'honorarioTipo' | 'honorarioMonto' | 'honorarioPorcentaje'>): string {
  const amount = t.honorarioMonto === null ? null : formatMoney(t.honorarioMonto);
  const share = t.honorarioPorcentaje === null ? null : `${Number(t.honorarioPorcentaje).toLocaleString('es-AR')}% por venta`;
  return [amount, share].filter(Boolean).join(' + ') || 'A convenir';
}

/** Why an agreement ended, said to whoever is looking; null while it goes on. */
export function endText(a: Agreement, viewer: Party): string | null {
  const why = [a.motivoCodigo && a.motivoCodigo !== 'OTRO' ? labelIn(REASONS, a.motivoCodigo) : null, a.motivoTexto].filter(Boolean).join('. ');
  if (a.estado === 'CANCELADO') {
    const others = { COMERCIO: 'Lo canceló el creador', CREADOR: 'Lo canceló el negocio' };
    const own = { COMERCIO: 'Lo canceló tu negocio', CREADOR: 'Lo cancelaste vos' };
    return [(a.canceladoPor === viewer ? own : others)[viewer], why].filter(Boolean).join(': ').replace(/\.?$/, '.');
  }
  return why ? `Motivo: ${why}`.replace(/\.?$/, '.') : null;
}

/** «1 venta», «3 ventas». */
export const salesText = (n: number) => `${n} ${n === 1 ? 'venta' : 'ventas'}`;

/** What the creator still has to deliver first. */
export function nextDeadline(a: Agreement): string | null {
  const open = a.entregables.filter((d) => d.estado === 'PENDIENTE' || d.estado === 'CAMBIOS_PEDIDOS').map((d) => d.fechaLimite);
  open.sort((x, y) => x.localeCompare(y));
  return canEnd(a) ? (open[0] ?? null) : null;
}

export const isLive = (a: Pick<Agreement, 'estado'>) => ['PROPUESTO', 'ACEPTADO', 'EN_CURSO'].includes(a.estado);
export const canEnd = (a: Pick<Agreement, 'estado'>) => a.estado === 'ACEPTADO' || a.estado === 'EN_CURSO';
export const isMyTurn = (a: Pick<Agreement, 'estado' | 'turno'>, viewer: Party) => a.estado === 'PROPUESTO' && a.turno === viewer;
export const approved = (a: Pick<Agreement, 'entregables'>) => a.entregables.filter((d) => d.estado === 'APROBADO').length;

const day = (date: string, days: number) => {
  const d = new Date(`${date}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};
/** BR-COL-009: a new deadline goes from today to 30 days ahead. */
export const extensionRange = (today = todayAR()) => ({ min: today, max: day(today, 30) });

const clean = (value: FormDataEntryValue | null) => (typeof value === 'string' ? value.trim() : '');
export const textOf = (form: FormData, name: string) => clean(form.get(name));
/** «15.000,50» as the API takes it; what is not a number goes as typed, so the API says why. */
export function amountOf(raw: string): string | undefined {
  const value = parseArsNumber(raw);
  if (value === null) return undefined;
  return Number.isNaN(value) ? raw : value.toFixed(2);
}

/** The terms in a form, with only the fee its kind carries. */
export function termsOf(form: FormData) {
  const tipo = textOf(form, 'honorarioTipo');
  const needs = feeNeeds(tipo);
  return {
    desde: textOf(form, 'desde'),
    hasta: textOf(form, 'hasta'),
    honorarioTipo: tipo,
    honorarioMonto: needs.monto ? amountOf(textOf(form, 'honorarioMonto')) : undefined,
    honorarioPorcentaje: needs.porcentaje ? amountOf(textOf(form, 'honorarioPorcentaje')) : undefined,
    notas: textOf(form, 'notas') || undefined,
  };
}

export function deliverablesOf(form: FormData) {
  const all = (name: string) => form.getAll(name).map(clean);
  const [descriptions, deadlines] = [all('descripcion'), all('fechaLimite')];
  return all('tipo').map((tipo, i) => ({ tipo, descripcion: descriptions[i] ?? '', fechaLimite: deadlines[i] ?? '' }));
}

export const endOf = (form: FormData) => ({ motivoCodigo: textOf(form, 'motivoCodigo'), motivoTexto: textOf(form, 'motivoTexto') || undefined });
