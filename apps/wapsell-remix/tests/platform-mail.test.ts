import { describe, expect, it } from 'vitest';
import {
  addressList,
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
} from '../app/utils/platform-mail';

/** SSD-MAIL-001 — Plataforma · Correo helpers. */
describe('platform mail helpers', () => {
  it('reads the tab and builds the inbox query', () => {
    expect(mailTabOf('archivo')).toBe('archivo');
    expect(mailTabOf('enviados')).toBe('enviados');
    expect(mailTabOf('cualquiera')).toBe('entrada');
    expect(inboxQuery(new URLSearchParams(''))).toBe('?carpeta=recibidos');
    expect(inboxQuery(new URLSearchParams('ver=enviados'))).toBe('?carpeta=enviados');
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
});
