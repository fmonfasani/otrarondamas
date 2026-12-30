import { describe, expect, it } from 'vitest';
import {
  addressList,
  afterSend,
  localToIso,
  opensInEditor,
  sendChoice,
  templateBody,
  threadNote,
  undoSecondsLeft,
  authenticityWarning,
  htmlAsText,
  inboxQuery,
  mailFrameDocument,
  mailTabOf,
  pendingText,
  quotedMail,
  recipientsText,
  sizeText,
  startingBody,
  filterText,
  labelColor,
  labelsOf,
} from '../app/utils/platform-mail';

/** SSD-MAIL-001 — Plataforma · Correo helpers. */
describe('platform mail helpers', () => {
  it('reads the tab and builds the inbox query', () => {
    expect(mailTabOf('archivo')).toBe('archivo');
    expect(mailTabOf('enviados')).toBe('enviados');
    expect(mailTabOf('cualquiera')).toBe('entrada');
    expect(inboxQuery(new URLSearchParams(''))).toBe('?carpeta=recibidos');
    expect(inboxQuery(new URLSearchParams('ver=enviados'))).toBe('?carpeta=enviados');
    expect(inboxQuery(new URLSearchParams('ver=borradores'))).toBe('?carpeta=borradores');
    expect(inboxQuery(new URLSearchParams('ver=programados'))).toBe('?carpeta=programados');
    expect(opensInEditor('borradores')).toBe(true);
    expect(opensInEditor('enviados')).toBe(false);
    expect(inboxQuery(new URLSearchParams('ver=archivo&q=%20factura%20'))).toBe('?archivados=1&q=factura');
  });

  it('writes sizes for people', () => {
    expect(sizeText(512)).toBe('512 B');
    expect(sizeText(3 * 1024)).toBe('3 KB');
    expect(sizeText(1.25 * 1024 * 1024)).toBe('1,3 MB');
  });

  it('explains a mail whose content is not here', () => {
    expect(pendingText({ estado: 'RECIBIDO' })).toMatch(/trayendo/);
    expect(pendingText({ estado: 'ERROR' })).toMatch(/No pudimos/);
    expect(pendingText({ estado: 'LISTO' })).toBeNull();
  });

  it('warns only when a received mail failed the sender checks', () => {
    expect(authenticityWarning({ sentido: 'ENTRANTE', autenticacion: { spf: 'pass', dkim: 'fail', dmarc: 'fail' } })).toMatch(/DKIM, DMARC/);
    expect(authenticityWarning({ sentido: 'ENTRANTE', autenticacion: { spf: 'pass', dkim: 'pass', dmarc: 'pass' } })).toBeNull();
    expect(authenticityWarning({ sentido: 'SALIENTE', autenticacion: { spf: 'fail' } })).toBeNull();
    expect(authenticityWarning({ sentido: 'ENTRANTE', autenticacion: null })).toBeNull();
  });

  it('puts the HTML in a document that loads nothing from outside', () => {
    const doc = mailFrameDocument('<p>Hola</p><img src="https://rastreo.example/pixel.gif">');
    expect(doc).toContain("default-src 'none'");
    expect(doc).toContain('img-src data: cid:');
    expect(doc).toContain('<p>Hola</p>');
  });

  it('reads a list of copies', () => {
    expect(addressList(' A@x.com, b@y.com; a@x.com  c@z.com ')).toEqual(['a@x.com', 'b@y.com', 'c@z.com']);
    expect(addressList('')).toEqual([]);
  });

  it('quotes the original as text, escaped, under who wrote it and when', () => {
    const quote = quotedMail({ de: 'ana@cliente.com', recibidoEn: '', texto: 'Hola\n<b>chau</b>', html: null }, '29/12/2026 14:05');
    expect(quote).toBe('<p>El 29/12/2026 14:05, ana@cliente.com escribió:</p><blockquote><p>Hola</p><p>&lt;b&gt;chau&lt;/b&gt;</p></blockquote>');
    expect(quotedMail({ de: 'a@b.com', recibidoEn: '', texto: null, html: null }, 'hoy')).toBe('');
  });

  it('quotes an HTML-only mail by its text, never by its markup', () => {
    const html = '<style>p{}</style><p>Uno &amp; dos</p><script>alert(1)</script><img src="https://x.test/t.gif" onerror="alert(1)"><div>tres</div>';
    expect(htmlAsText(html)).toBe('Uno & dos\ntres');
    expect(htmlAsText('<p>a &amp;lt;b&amp;gt;</p><br/>c<script>x')).toBe('a &lt;b&gt;\n\nc');
    expect(htmlAsText('<p>uno</p>\n\n\n\n<p>dos   </p>')).toBe('uno\n\ndos');
    const quote = quotedMail({ de: 'a@b.com', recibidoEn: '', texto: null, html }, 'hoy');
    expect(quote).not.toMatch(/<img|<script|onerror/);
    expect(quote).toContain('<p>Uno &amp; dos</p>');
  });

  it('starts the editor with room to write, then the signature and the quote', () => {
    expect(startingBody(null)).toBe('<p></p>');
    expect(startingBody('<p>Fede</p>')).toBe('<p></p><p></p><p>Fede</p>');
    expect(startingBody('<p>Fede</p>', '<blockquote>x</blockquote>')).toBe('<p></p><p></p><p>Fede</p><p></p><blockquote>x</blockquote>');
  });

  it('says who a mail went to, with copies and blind copies', () => {
    expect(recipientsText({ para: ['a@x.com'], cc: null })).toBe('Para a@x.com');
    expect(recipientsText({ para: ['a@x.com'], cc: ['b@y.com'], cco: ['c@z.com'] })).toBe('Para a@x.com · CC b@y.com · CCO c@z.com');
  });

  it('turns the browser clock into an instant', () => {
    // 09:15 in Argentina (UTC-3, offset 180) is 12:15 UTC.
    expect(localToIso('2026-12-30T09:15', 180)).toBe('2026-12-30T12:15:00.000Z');
    expect(localToIso('2026-12-30T09:15', -60)).toBe('2026-12-30T08:15:00.000Z');
    expect(localToIso('mañana', 180)).toBeNull();
    expect(localToIso('2026-12-30T09:15', Number.NaN)).toBeNull();
  });

  it('reads how the form asks to send', () => {
    const form = (entries: Record<string, string>) => {
      const data = new FormData();
      for (const [key, value] of Object.entries(entries)) data.set(key, value);
      return data;
    };
    expect(sendChoice(form({}))).toEqual({ modo: 'enviar' });
    expect(sendChoice(form({ modo: 'borrador' }))).toEqual({ modo: 'borrador' });
    expect(sendChoice(form({ modo: 'programar', cuando: '2026-12-30T09:15', zona: '180' }))).toEqual({ modo: 'programar', enviarEn: '2026-12-30T12:15:00.000Z' });
    expect(sendChoice(form({ modo: 'programar', cuando: '' }))).toEqual({ error: 'Elegí el día y la hora del envío.' });
  });

  it('lands on the undo notice, Borradores or Programados', () => {
    const saved = { id: 'm-1', programadoPara: '2026-12-29T12:00:10.000Z' };
    expect(afterSend('/es/platform-admin/correo', saved, 'enviar')).toBe('/es/platform-admin/correo?enviando=m-1&hasta=2026-12-29T12%3A00%3A10.000Z');
    expect(afterSend('/es/platform-admin/correo', saved, 'borrador')).toBe('/es/platform-admin/correo?ver=borradores&guardado=1');
    expect(afterSend('/es/platform-admin/correo', saved, 'programar')).toBe('/es/platform-admin/correo?ver=programados&programado=1');
  });

  it('counts the seconds left to undo, never more than the wait', () => {
    const until = '2026-12-29T12:00:10.000Z';
    expect(undoSecondsLeft(until, Date.parse('2026-12-29T12:00:00.000Z'))).toBe(10);
    expect(undoSecondsLeft(until, Date.parse('2026-12-29T12:00:07.400Z'))).toBe(3);
    expect(undoSecondsLeft(until, Date.parse('2026-12-29T12:00:11.000Z'))).toBe(0);
    expect(undoSecondsLeft('2027-01-01T00:00:00.000Z', Date.parse('2026-12-29T12:00:00.000Z'))).toBe(10);
    expect(undoSecondsLeft(null, 0)).toBe(0);
  });

  it('says where a mail stands in its folder', () => {
    const base = { hiloId: 'h', mensajeId: 'm', buzonId: 'b', asunto: '', de: 'a@b.com', ultimo: '', cantidad: 2, noLeidos: 1, conAdjuntos: true, estado: 'LISTO' as const };
    const when = (iso: string) => `[${iso}]`;
    expect(threadNote(base, when)).toBe('2 correos · 1 sin leer · con adjuntos');
    expect(threadNote({ ...base, estado: 'PROGRAMADO', programadoPara: 'x' }, when)).toBe('Sale el [x]');
    expect(threadNote({ ...base, estado: 'BORRADOR' }, when)).toBe('Borrador');
    expect(threadNote({ ...base, estado: 'BORRADOR', errorMensaje: 'No se pudo enviar.' }, when)).toBe('No se pudo enviar.');
  });

  it('starts a mail from a template, with the signature after it', () => {
    expect(templateBody('<p>Hola</p>', '<p>Fede</p>')).toBe('<p>Hola</p><p></p><p>Fede</p>');
    expect(templateBody('<p>Hola</p>', null)).toBe('<p>Hola</p>');
  });
});

/** SSD-MAIL-001 v0.10 — Papelera, etiquetas y filtros. */
describe('platform mail: ordenar la bandeja', () => {
  const labels = [
    { id: 'a', nombre: 'Proveedores', color: 'azul' },
    { id: 'b', nombre: 'Clientes', color: 'raro' },
  ];
  const label = '0f8fad5b-d9cb-469f-a165-70867728950e';

  it('pide la Papelera y filtra por etiqueta', () => {
    expect(mailTabOf('papelera')).toBe('papelera');
    expect(inboxQuery(new URLSearchParams('ver=papelera'))).toBe('?carpeta=papelera');
    expect(inboxQuery(new URLSearchParams(`etiqueta=${label}`))).toBe(
      `?carpeta=recibidos&etiqueta=${label}`,
    );
    expect(inboxQuery(new URLSearchParams('etiqueta=no-es-un-id'))).toBe('?carpeta=recibidos');
  });

  it('muestra las etiquetas de un hilo con su color', () => {
    expect(labelsOf(['b'], labels).map((l) => l.nombre)).toEqual(['Clientes']);
    expect(labelsOf(undefined, labels)).toEqual([]);
    expect(labelColor('azul')).toBe('var(--status-info-strong)');
    expect(labelColor('raro')).toBe('var(--text-secondary)');
  });

  it('cuenta un filtro en palabras', () => {
    const filter = {
      id: 'f',
      buzonId: null,
      campo: 'DE' as const,
      contiene: '@proveedor.com',
      etiquetaId: 'a',
      archivar: true,
      marcarLeido: false,
      papelera: false,
    };
    expect(filterText(filter, labels, null)).toBe(
      'Si el remitente contiene «@proveedor.com»: etiqueta Proveedores, archivar.',
    );
    expect(filterText({ ...filter, etiquetaId: 'x', archivar: false }, labels, 'hola@w.com')).toBe(
      'Si el remitente contiene «@proveedor.com» (en hola@w.com): etiqueta (borrada).',
    );
  });
});
