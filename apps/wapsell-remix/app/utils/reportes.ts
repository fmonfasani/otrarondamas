/**
 * OR-B4-065 «Reportar» — what can be reported, from where and why. The codes and the words of the
 * reasons are the API's (moderation/report-rules.ts). What is being reported travels in the
 * address of /reportar, so any screen offers it with a plain link.
 */
export const REASONS = {
  OFENSIVO: 'Contenido ofensivo o sexual',
  ACOSO: 'Acoso o amenazas',
  SUPLANTACION: 'Se hace pasar por otra persona o marca',
  ESTAFA: 'Estafa o engaño',
  PROHIBIDO: 'Vende algo prohibido o peligroso',
  SPAM: 'Mensajes que no pedí',
  OTRO: 'Otro motivo',
} as const;
export type Reason = keyof typeof REASONS;
export type ReportKind = 'TIENDA' | 'PRODUCTO' | 'CHAT' | 'CREADOR' | 'OPINION';
/** Whom a team reports from a chat has its own page, in the panel (OR-B4-067). */
type AnyKind = ReportKind | 'PERSONA';

const REASONS_OF: Readonly<Record<AnyKind, readonly Reason[]>> = {
  TIENDA: ['ESTAFA', 'PROHIBIDO', 'SUPLANTACION', 'OFENSIVO', 'OTRO'],
  PRODUCTO: ['PROHIBIDO', 'ESTAFA', 'OFENSIVO', 'SUPLANTACION', 'OTRO'],
  CHAT: ['ACOSO', 'OFENSIVO', 'ESTAFA', 'SPAM', 'OTRO'],
  CREADOR: ['OFENSIVO', 'SUPLANTACION', 'ACOSO', 'ESTAFA', 'OTRO'],
  PERSONA: ['ACOSO', 'OFENSIVO', 'ESTAFA', 'SPAM', 'SUPLANTACION', 'OTRO'],
  OPINION: ['OFENSIVO', 'ACOSO', 'ESTAFA', 'SUPLANTACION', 'OTRO'],
};

/** The reasons to pick from, in the order they are offered. */
export const reasonsOf = (kind: AnyKind) => REASONS_OF[kind].map((code) => ({ code, label: REASONS[code] }));

/** Where the suspended one writes to if they think it is a mistake (as in the terms). */
export const MODERATION_CONTACT = 'admin@wapsell.com';

/** Longest text the API takes with a report. */
export const DETAIL_MAX = 1000;

export type Reported =
  | { tipo: 'TIENDA'; tienda: string }
  | { tipo: 'PRODUCTO'; tienda: string; productoId: string }
  /** A customer's comment in the store's «Opiniones» (OR-B4-077). */
  | { tipo: 'OPINION'; tienda: string; opinionId: string }
  /** The customer's chat with that store. */
  | { tipo: 'CHAT'; tienda: string }
  /** A creator's chat with a business. */
  | { tipo: 'CHAT'; conversacionId: string }
  | { tipo: 'CREADOR'; creador: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SLUG = /^[a-z0-9-]{1,80}$/;
const ALIAS = /^[a-z0-9._]{3,31}$/i;

export function reportHref(reported: Reported): string {
  const query = new URLSearchParams();
  if ('tienda' in reported) query.set('tienda', reported.tienda);
  if (reported.tipo === 'PRODUCTO') query.set('producto', reported.productoId);
  if (reported.tipo === 'OPINION') query.set('opinion', reported.opinionId);
  if (reported.tipo === 'CREADOR') query.set('creador', reported.creador);
  if (reported.tipo === 'CHAT') query.set('chat', 'tienda' in reported ? '1' : reported.conversacionId);
  return `/reportar?${query}`;
}

/** What an address of /reportar is about; null when it says nothing we know. */
export function reportedOf(query: URLSearchParams): Reported | null {
  const tienda = query.get('tienda') ?? '';
  const chat = query.get('chat') ?? '';
  if (SLUG.test(tienda)) {
    if (chat) return { tipo: 'CHAT', tienda };
    const opinionId = query.get('opinion');
    if (opinionId !== null) return UUID.test(opinionId) ? { tipo: 'OPINION', tienda, opinionId } : null;
    const productoId = query.get('producto');
    if (productoId === null) return { tipo: 'TIENDA', tienda };
    return UUID.test(productoId) ? { tipo: 'PRODUCTO', tienda, productoId } : null;
  }
  if (UUID.test(chat)) return { tipo: 'CHAT', conversacionId: chat };
  const creador = query.get('creador') ?? '';
  return ALIAS.test(creador) ? { tipo: 'CREADOR', creador } : null;
}

/** Where the person was when they tapped «Reportar», and how that place is called. */
export function reportedPlace(reported: Reported): { href: string; back: string } {
  if (reported.tipo === 'CREADOR') return { href: `/@/${reported.creador}`, back: 'Volver al perfil' };
  if ('conversacionId' in reported) return { href: `/cuenta/red/chats/${reported.conversacionId}`, back: 'Volver al chat' };
  const store = `/tienda/${reported.tienda}`;
  if (reported.tipo === 'CHAT') return { href: `${store}/chat`, back: 'Volver al chat' };
  if (reported.tipo === 'PRODUCTO') return { href: `${store}/producto/${reported.productoId}`, back: 'Volver al producto' };
  if (reported.tipo === 'OPINION') return { href: `${store}?seccion=opiniones`, back: 'Volver a las opiniones' };
  return { href: store, back: 'Volver a la tienda' };
}

export const REPORT_TITLES: Readonly<Record<ReportKind, string>> = {
  TIENDA: 'Reportar esta tienda',
  PRODUCTO: 'Reportar este producto',
  CHAT: 'Reportar este chat',
  CREADOR: 'Reportar este perfil',
  OPINION: 'Reportar esta opinión',
};

/** Who does not hear of it, and what Wapsell reads. */
export const reportPrivacy = (kind: ReportKind) => {
  const who = kind === 'CREADOR' || kind === 'OPINION' ? 'Esa persona' : 'La tienda';
  const quiet = `${who} no se entera de quién hizo el reporte.`;
  return kind === 'CHAT' ? `Wapsell va a leer los últimos mensajes de este chat para revisarlo. ${quiet}` : quiet;
};
