/** SSD-MAIL-001 — the platform's own mail as Plataforma · Correo reads it (/platform-admin/correo). */

export type Mailbox = { id: string; direccion: string; activo: boolean; createdAt: string };

export type ThreadSummary = {
  hiloId: string;
  mensajeId: string;
  buzonId: string;
  asunto: string;
  de: string;
  ultimo: string;
  cantidad: number;
  noLeidos: number;
  conAdjuntos: boolean;
  estado: 'RECIBIDO' | 'LISTO' | 'ERROR';
};

export type MailAttachment = { id: string; nombre: string; tipo: string; tamano: number; inline: boolean; disponible: boolean };

export type Mail = {
  id: string;
  sentido: 'ENTRANTE' | 'SALIENTE';
  estado: 'RECIBIDO' | 'LISTO' | 'ERROR';
  de: string;
  para: string[];
  cc: string[] | null;
  asunto: string;
  texto: string | null;
  html: string | null;
  autenticacion: { spf?: string; dkim?: string; dmarc?: string } | null;
  recibidoEn: string;
  leidoEn: string | null;
  archivadoEn: string | null;
  adjuntos: MailAttachment[];
};

export type Thread = { buzon: { id: string; direccion: string } | null; hiloId: string; mensajes: Mail[] };

export const MAIL_TABS = [
  ['entrada', 'Recibidos'],
  ['archivo', 'Archivados'],
] as const;
export type MailTab = (typeof MAIL_TABS)[number][0];

export const mailTabOf = (value: string | null): MailTab => (value === 'archivo' ? 'archivo' : 'entrada');

/** What the API takes as the inbox query. */
export function inboxQuery(params: URLSearchParams): string {
  const query = new URLSearchParams();
  if (mailTabOf(params.get('ver')) === 'archivo') query.set('archivados', '1');
  const q = (params.get('q') ?? '').trim().slice(0, 200);
  if (q) query.set('q', q);
  const text = query.toString();
  return text ? `?${text}` : '';
}

/** «3 KB», «1,2 MB»: an attachment's size for people. */
export function sizeText(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} MB`;
}

/** What a mail still being fetched, or one that could not be, says instead of its body. */
export function pendingText(mail: Pick<Mail, 'estado'>): string | null {
  if (mail.estado === 'RECIBIDO') return 'Llegó y estamos trayendo el contenido. Volvé a mirar en un minuto.';
  if (mail.estado === 'ERROR') return 'No pudimos traer el contenido de este correo después de varios intentos.';
  return null;
}

/** A warning when the sender's domain did not pass its checks: the mail may be forged. */
export function authenticityWarning(mail: Pick<Mail, 'sentido' | 'autenticacion'>): string | null {
  if (mail.sentido !== 'ENTRANTE' || !mail.autenticacion) return null;
  const failed = (['spf', 'dkim', 'dmarc'] as const).filter((check) => mail.autenticacion?.[check] === 'fail');
  return failed.length
    ? `Cuidado: este correo no pasó los controles del remitente (${failed.join(', ').toUpperCase()}). Puede no ser de quien dice.`
    : null;
}

/**
 * R-MAIL-03 — a received HTML body is never part of the page. It goes into a sandboxed frame (no
 * scripts, forms or popups) with a policy that loads nothing from outside: remote images and
 * trackers stay blocked, only images inside the mail itself show.
 */
export function mailFrameDocument(html: string): string {
  const policy = "default-src 'none'; img-src data: cid:; style-src 'unsafe-inline'; font-src data:";
  return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${policy}"><base target="_blank"><style>body{font-family:system-ui,sans-serif;font-size:14px;margin:0;padding:12px;word-wrap:break-word}img{max-width:100%;height:auto}</style></head><body>${html}</body></html>`;
}

/** «a@x.com, b@y.com; c@z.com» → the addresses, without blanks or repeats (at most 19). */
export function addressList(value: string): string[] {
  const out = new Set<string>();
  for (const part of value.split(/[,;\s]+/)) {
    const address = part.trim().toLowerCase();
    if (address) out.add(address);
  }
  return [...out].slice(0, 19);
}
