import { describe, expect, it } from 'vitest';
import { addressList, authenticityWarning, inboxQuery, mailFrameDocument, mailTabOf, pendingText, sizeText } from '../app/utils/platform-mail';

/** SSD-MAIL-001 — Plataforma · Correo helpers. */
describe('platform mail helpers', () => {
  it('reads the tab and builds the inbox query', () => {
    expect(mailTabOf('archivo')).toBe('archivo');
    expect(mailTabOf('cualquiera')).toBe('entrada');
    expect(inboxQuery(new URLSearchParams(''))).toBe('');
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
});
