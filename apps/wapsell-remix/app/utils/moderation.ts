import { formatDateTime } from './format';

/** OR-B4-065 — the reports as Wapsell's console reads them (GET /platform-admin/reportes). */

export type Subject = 'TIENDA' | 'PRODUCTO' | 'CREADOR' | 'CLIENTE' | 'OPINION';

export const REPORT_TABS = [
  ['abiertos', 'Para revisar'],
  ['suspendidos', 'Suspendidos'],
  ['cerrados', 'Cerrados'],
] as const;
export type ReportTab = (typeof REPORT_TABS)[number][0];

export const reportTabOf = (value: string | null): ReportTab => REPORT_TABS.find(([key]) => key === value)?.[0] ?? 'abiertos';

export type StoreCopy = { nombre: string; descripcion: string | null; logo: string | null };
export type ProductCopy = { nombre: string; marca: string | null; descripcion: string | null; precio: string; fotos: string[] };
export type CreatorCopy = {
  alias: string;
  nombre: string;
  bio: string;
  titular: string | null;
  presentacion: string | null;
  redes: Array<{ red: string; url: string }>;
  servicios: Array<{ titulo: string; descripcion: string }>;
  trabajos: Array<{ titulo: string; url: string | null }>;
};
export type ChatCopy = {
  mensajes: Array<{
    de: 'PERSONA' | 'TIENDA' | 'AVISO' | 'OTRA';
    texto: string | null;
    fecha: string;
    archivos: Array<{ id: string; nombre: string; mimeType: string }>;
  }>;
};
export type OpinionCopy = { estrellas: number; comentario: string };
/** What the person was looking at when they reported it. */
export type ReportCopy = StoreCopy | ProductCopy | CreatorCopy | ChatCopy | OpinionCopy | { borrado: true };

export type Reporter = { como: 'COMPRADOR' | 'CLIENTE' | 'EQUIPO'; nombre: string; email: string; negocio?: string };

export type Report = {
  id: string;
  tipo: 'TIENDA' | 'PRODUCTO' | 'CREADOR' | 'CHAT' | 'PERSONA' | 'OPINION';
  motivo: string;
  detalle: string;
  fecha: string;
  quien: Reporter | null;
  contenido: ReportCopy;
  estado: 'ABIERTO' | 'SUSPENDIDO' | 'DESCARTADO' | 'RESTITUIDO';
  resolucion: string | null;
  resueltoAt: string | null;
  resueltoPor: string | null;
};

/** Every report about the same store, product, creator, customer or comment. */
export type ReportedCase = {
  clave: string;
  sobre: Subject;
  nombre: string;
  tienda: string | null;
  enlace: string | null;
  suspendido: boolean;
  motivo: string | null;
  reportes: Report[];
};

/** What each one is called, and what suspending it does. */
export const SUBJECTS: Readonly<Record<Subject, { chip: string; name: string; effect: string }>> = {
  TIENDA: {
    chip: 'Tienda',
    name: 'la tienda',
    effect: 'Deja de verse con todos sus productos y no toma pedidos ni clientes nuevos. Puede terminar los pedidos en curso.',
  },
  PRODUCTO: { chip: 'Producto', name: 'el producto', effect: 'Sale de la tienda y no se puede volver a publicar.' },
  CREADOR: { chip: 'Creador', name: 'el perfil', effect: 'Su perfil deja de verse y no puede escribirles a los negocios.' },
  CLIENTE: { chip: 'Cliente', name: 'a esta persona', effect: 'No puede escribirle a ninguna tienda. Sus compras y sus pedidos siguen igual.' },
  OPINION: { chip: 'Opinión', name: 'la opinión', effect: 'El comentario deja de verse en la tienda. Las estrellas siguen contando.' },
};

/** Shortest reason the API takes: the suspended one reads it. */
export const REASON_MIN = 10;

const ACCOUNT: Readonly<Record<Reporter['como'], string>> = {
  COMPRADOR: 'con su cuenta de Wapsell',
  CLIENTE: 'con su cuenta de esa tienda',
  EQUIPO: 'del equipo de',
};

/** Who reported it: only Wapsell reads this. */
export function reporterText(quien: Reporter | null): string {
  if (!quien) return 'Quien lo reportó ya borró su cuenta';
  const account = ACCOUNT[quien.como] + (quien.negocio ? ` ${quien.negocio}` : '');
  return `Lo reportó ${quien.nombre} (${quien.email}), ${account}`;
}

const ANSWERS: Readonly<Record<Report['estado'], string>> = {
  ABIERTO: '',
  SUSPENDIDO: 'Se suspendió',
  DESCARTADO: 'Se descartó',
  RESTITUIDO: 'Se había suspendido y se levantó',
};

/** How it was answered: «Se descartó el 23/12/26, 19:00 (Ana).»; null while it waits. */
export function answerText({ estado, resueltoAt, resueltoPor, resolucion }: Report): string | null {
  if (!resueltoAt || !ANSWERS[estado]) return null;
  const who = resueltoPor ? ` (${resueltoPor})` : '';
  const why = resolucion ? ` Motivo que leyó: ${resolucion}` : '';
  return `${ANSWERS[estado]} el ${formatDateTime(resueltoAt)}${who}.${why}`;
}

const AUTHORS: Readonly<Record<ChatCopy['mensajes'][number]['de'], string>> = {
  PERSONA: 'Quien reportó',
  TIENDA: 'La tienda',
  AVISO: 'Aviso automático',
  OTRA: 'Otra persona',
};

/** Who wrote each message: in a team's report, the person of the chat is the reported one. */
export function authorText(de: ChatCopy['mensajes'][number]['de'], tipo: Report['tipo']): string {
  return tipo === 'PERSONA' && de === 'PERSONA' ? 'La persona reportada' : AUTHORS[de];
}
