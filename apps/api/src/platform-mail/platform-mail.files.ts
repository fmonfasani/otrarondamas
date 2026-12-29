/**
 * SSD-MAIL-001 v0.6 — files the administrator attaches to an outgoing mail, and forwarding.
 * Limits stay well under what Resend takes in one mail (40 MB once encoded).
 */
export const OUTGOING_FILES_MAX = 10;
export const OUTGOING_FILE_MAX_BYTES = 10 * 1024 * 1024;
export const OUTGOING_TOTAL_MAX_BYTES = 20 * 1024 * 1024;

/** Kinds that mail services refuse or flag: programs and scripts. */
const BLOCKED_EXTENSIONS = new Set([
  'exe',
  'bat',
  'cmd',
  'com',
  'scr',
  'pif',
  'msi',
  'msp',
  'jar',
  'js',
  'jse',
  'vbs',
  'vbe',
  'wsf',
  'wsh',
  'ps1',
  'hta',
  'cpl',
  'lnk',
  'reg',
  'dll',
  'apk',
  'app',
  'sh',
]);

/**
 * A file name as typed by the person: multer reads the multipart name as latin1, so a UTF-8 name
 * («café.pdf») arrives garbled; folders and control characters are removed.
 */
export function uploadedName(raw: string): string {
  const utf8 = Buffer.from(raw, 'latin1').toString('utf8');
  const name = utf8.includes('\uFFFD') ? raw : utf8;
  const base = name.split(/[\\/]/).at(-1) ?? '';
  const clean = base
    .replaceAll(/\p{Cc}/gu, '')
    .trim()
    .slice(0, 255);
  return clean || 'adjunto';
}

/** Why a file cannot go with the mail, or null when it can. */
export function refusedFile(name: string, size: number): string | null {
  const dot = name.lastIndexOf('.');
  const extension = dot > 0 ? name.slice(dot + 1).toLowerCase() : '';
  if (BLOCKED_EXTENSIONS.has(extension)) {
    return `«${name}» no se puede mandar: los programas y scripts no se adjuntan.`;
  }
  if (size === 0) return `«${name}» está vacío.`;
  if (size > OUTGOING_FILE_MAX_BYTES) return `«${name}» pesa más de 10 MB.`;
  return null;
}

const ENTITIES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};
const escapeHtml = (text: string) => text.replaceAll(/[&<>"']/g, (c) => ENTITIES[c] ?? c);

/** «RV: asunto», once. */
export function forwardSubject(subject: string): string {
  const clean = subject.trim();
  return /^(rv|fw|fwd|reenv)\s*:/i.test(clean) ? clean : `RV: ${clean}`.trim();
}

/** The block a forwarded mail starts with: who sent it, when, to whom and about what. */
export function forwardHeader(mail: {
  de: string;
  para: string[];
  cc: string[];
  asunto: string;
  fecha: string;
}): string {
  const rows: [string, string][] = [
    ['De', mail.de],
    ['Fecha', mail.fecha],
    ['Asunto', mail.asunto],
    ['Para', mail.para.join(', ')],
  ];
  if (mail.cc.length) rows.push(['CC', mail.cc.join(', ')]);
  const lines = rows.map(([label, value]) => `${label}: ${escapeHtml(value)}`).join('<br>');
  return `<p></p><p>---------- Mensaje reenviado ----------<br>${lines}</p>`;
}
