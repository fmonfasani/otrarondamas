import { createHmac } from 'node:crypto';
import * as path from 'node:path';
import {
  FETCH_MAX_ATTEMPTS,
  bareAddress,
  filterActions,
  filterMatches,
  bareAddresses,
  headerValue,
  isSafeDownloadUrl,
  mailDomains,
  mailFilePath,
  mailStorageDir,
  messageIds,
  nextAttempt,
  replyReferences,
  replySubject,
  resolveThread,
  textToHtml,
  verifySvixSignature,
} from './platform-mail.rules';

const KEY = Buffer.from('clave-de-prueba-del-webhook-0123');
const SECRET = `whsec_${KEY.toString('base64')}`;
const NOW = new Date('2026-12-29T12:00:00Z');
const TS = String(Math.floor(NOW.getTime() / 1000));
const BODY = '{"type":"email.received","data":{"email_id":"e1"}}';

function sign(id: string, timestamp: string, body: string) {
  return createHmac('sha256', KEY).update(`${id}.${timestamp}.${body}`).digest('base64');
}

describe('SSD-MAIL-001 — Svix signature (BR-MAIL-002)', () => {
  const base = { secret: SECRET, id: 'msg_1', timestamp: TS, rawBody: BODY, now: NOW };

  it('accepts the signature Resend computes over the raw body', () => {
    const signature = `v1,${sign('msg_1', TS, BODY)}`;
    expect(verifySvixSignature({ ...base, signature })).toBe('OK');
    expect(verifySvixSignature({ ...base, signature, rawBody: Buffer.from(BODY) })).toBe('OK');
  });

  it('accepts it among several versioned signatures', () => {
    const signature = `v1,b3RyYQ== v1,${sign('msg_1', TS, BODY)}`;
    expect(verifySvixSignature({ ...base, signature })).toBe('OK');
  });

  it('refuses a body changed by one character, another id or another secret', () => {
    const signature = `v1,${sign('msg_1', TS, BODY)}`;
    expect(verifySvixSignature({ ...base, signature, rawBody: `${BODY} ` })).toBe('MISMATCH');
    expect(verifySvixSignature({ ...base, signature, id: 'msg_2' })).toBe('MISMATCH');
    const other = `whsec_${Buffer.from('otra-clave').toString('base64')}`;
    expect(verifySvixSignature({ ...base, signature, secret: other })).toBe('MISMATCH');
  });

  it('refuses an old or future notice (replay)', () => {
    const old = String(Number(TS) - 10 * 60);
    const signature = `v1,${sign('msg_1', old, BODY)}`;
    expect(verifySvixSignature({ ...base, timestamp: old, signature })).toBe('STALE');
    expect(verifySvixSignature({ ...base, timestamp: 'ayer', signature })).toBe('STALE');
  });

  it('fails closed without a secret or without the headers', () => {
    const signature = `v1,${sign('msg_1', TS, BODY)}`;
    expect(verifySvixSignature({ ...base, signature, secret: undefined })).toBe('NO_SECRET');
    expect(verifySvixSignature({ ...base, signature, secret: '  ' })).toBe('NO_SECRET');
    expect(verifySvixSignature({ ...base, signature: undefined })).toBe('MISSING_HEADERS');
    expect(verifySvixSignature({ ...base, signature, rawBody: undefined })).toBe('MISSING_HEADERS');
  });
});

describe('SSD-MAIL-001 — addresses and headers', () => {
  it('keeps only the bare address, lower case', () => {
    expect(bareAddress('"Ana Pérez" <Ana@Ejemplo.COM>')).toBe('ana@ejemplo.com');
    expect(bareAddress(' fede@equipo.wapsell.com ')).toBe('fede@equipo.wapsell.com');
    expect(bareAddress('sin arroba')).toBeNull();
    expect(bareAddress(42)).toBeNull();
  });

  it('reads a list as array or single value, without repeats', () => {
    expect(bareAddresses(['A@x.com', '<a@x.com>', 'b@y.org'])).toEqual(['a@x.com', 'b@y.org']);
    expect(bareAddresses('c@z.net')).toEqual(['c@z.net']);
    expect(bareAddresses(null)).toEqual([]);
  });

  it('reads Message-IDs of References and In-Reply-To', () => {
    expect(messageIds('<a@x> <b@y>\r\n <c@z>')).toEqual(['a@x', 'b@y', 'c@z']);
    expect(messageIds('d@w')).toEqual(['d@w']);
    expect(messageIds(undefined)).toEqual([]);
  });

  it('finds a header whatever its case', () => {
    const headers = { 'In-Reply-To': '<a@x>', references: ['<b@y>'] };
    expect(headerValue(headers, 'in-reply-to')).toBe('<a@x>');
    expect(headerValue(headers, 'References')).toBe('<b@y>');
    expect(headerValue(headers, 'message-id')).toBeUndefined();
    expect(headerValue(null, 'x')).toBeUndefined();
  });
});

describe('SSD-MAIL-001 — threads', () => {
  const known = new Map([
    ['viejo@x', 'hilo-1'],
    ['otro@x', 'hilo-2'],
  ]);
  const lookup = (id: string) => known.get(id);

  it('joins the thread of the mail it answers', () => {
    const own = { id: 'm', inReplyTo: ['otro@x'], references: [] };
    expect(resolveThread(own, lookup)).toBe('hilo-2');
  });

  it('falls back to References, newest first', () => {
    const own = { id: 'm', inReplyTo: ['nadie@x'], references: ['viejo@x', 'otro@x'] };
    expect(resolveThread(own, lookup)).toBe('hilo-2');
  });

  it('starts its own thread when it answers nothing known', () => {
    const own = { id: 'm', inReplyTo: [], references: ['nadie@x'] };
    expect(resolveThread(own, lookup)).toBe('m');
  });
});

describe('SSD-MAIL-001 — retries and storage', () => {
  it('waits longer each time and stops after the last attempt', () => {
    expect(nextAttempt(1, NOW)?.toISOString()).toBe('2026-12-29T12:01:00.000Z');
    expect(nextAttempt(2, NOW)?.toISOString()).toBe('2026-12-29T12:05:00.000Z');
    expect(nextAttempt(5, NOW)?.toISOString()).toBe('2026-12-30T00:00:00.000Z');
    expect(nextAttempt(FETCH_MAX_ATTEMPTS, NOW)).toBeNull();
  });

  it('stores under its own folder, or under the messaging folder, or nowhere', () => {
    expect(mailStorageDir({ PLATFORM_MAIL_STORAGE_DIR: '/data/correo' })).toBe('/data/correo');
    const fallback = path.join('/data/chat', 'correo-plataforma');
    expect(mailStorageDir({ MESSAGING_STORAGE_DIR: '/data/chat' })).toBe(fallback);
    expect(mailStorageDir({})).toBeNull();
  });

  it('reads one or several receiving domains, the default first', () => {
    const env = { PLATFORM_MAIL_DOMAIN: ' Business.Wapsell.com ,wapsell.com,, wapsell.com,no es' };
    expect(mailDomains(env)).toEqual(['business.wapsell.com', 'wapsell.com']);
    expect(mailDomains({ PLATFORM_MAIL_DOMAIN: 'wapsell.com' })).toEqual(['wapsell.com']);
    expect(mailDomains({})).toEqual([]);
  });

  it('never writes outside the folder', () => {
    expect(mailFilePath('/data/correo', 'm1/a1')).toBe(path.resolve('/data/correo/m1/a1'));
    expect(mailFilePath('/data/correo', '../../etc/passwd')).toBeNull();
    expect(mailFilePath('/data/correo', 'm1/../../x')).toBeNull();
  });

  it('downloads only over https', () => {
    expect(isSafeDownloadUrl('https://cdn.resend.com/a')).toBe(true);
    expect(isSafeDownloadUrl('http://169.254.169.254/latest')).toBe(false);
    expect(isSafeDownloadUrl('file:///etc/passwd')).toBe(false);
    expect(isSafeDownloadUrl(undefined)).toBe(false);
  });
});

describe('SSD-MAIL-001 — replies', () => {
  it('adds «Re:» only once', () => {
    expect(replySubject('Factura')).toBe('Re: Factura');
    expect(replySubject('RE: Factura')).toBe('RE: Factura');
    expect(replySubject('')).toBe('Re:');
  });

  it('chains the References of the answered mail and its own id', () => {
    expect(replyReferences('<a@x> <b@y>', 'c@z')).toBe('<a@x> <b@y> <c@z>');
    expect(replyReferences(null, 'c@z')).toBe('<c@z>');
    expect(replyReferences('<a@x>', 'a@x')).toBe('<a@x>');
  });

  it('never lets what was typed become markup', () => {
    expect(textToHtml('Hola <b>Ana</b>\n& chau')).toBe(
      '<div style="white-space:pre-wrap">Hola &lt;b&gt;Ana&lt;/b&gt;<br>&amp; chau</div>',
    );
  });
});

describe('SSD-MAIL-001 v0.10 — filtros de la bandeja (D-MAIL-18)', () => {
  const mail = {
    de: 'facturas@proveedor.com',
    para: ['hola@business.wapsell.com'],
    cc: ['ventas@wapsell.com'],
    asunto: 'Factura de diciembre',
  };

  it('coincide si el campo contiene el texto, sin mirar mayúsculas', () => {
    expect(filterMatches({ campo: 'DE', contiene: 'PROVEEDOR' }, mail)).toBe(true);
    expect(filterMatches({ campo: 'ASUNTO', contiene: 'factura' }, mail)).toBe(true);
    expect(filterMatches({ campo: 'PARA', contiene: 'ventas@' }, mail)).toBe(true);
    expect(filterMatches({ campo: 'DE', contiene: 'otro.com' }, mail)).toBe(false);
    expect(filterMatches({ campo: 'ASUNTO', contiene: '   ' }, mail)).toBe(false);
  });

  it('junta lo que hacen todos los filtros que coinciden', () => {
    const base = {
      campo: 'DE' as const,
      contiene: 'x',
      archivar: false,
      marcarLeido: false,
      papelera: false,
    };
    expect(
      filterActions([
        { ...base, etiquetaId: 'e1', archivar: true },
        { ...base, etiquetaId: 'e1', marcarLeido: true },
        { ...base, etiquetaId: null },
      ]),
    ).toEqual({ etiquetas: ['e1'], archivar: true, marcarLeido: true, papelera: false });
  });
});
