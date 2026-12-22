import {
  QR_LABEL_PREFIX,
  TOKEN_ALPHABET,
  TOKEN_LENGTH,
  classifyCode,
  externalCodeOf,
  gtinVariants,
  isQrToken,
  looksLikeWapsellQr,
  newQrToken,
  normalizeExternal,
  qrLabelCode,
  qrUrl,
} from './product-identifiers';

describe('SSD-INV-QR-001 — product identifiers', () => {
  describe('the Wapsell QR token', () => {
    it('is 8 characters of an alphabet without look-alike letters', () => {
      const token = newQrToken();
      expect(token).toHaveLength(TOKEN_LENGTH);
      expect(isQrToken(token)).toBe(true);
      for (const confusing of ['0', 'O', '1', 'I', 'L', 'U']) {
        expect(TOKEN_ALPHABET).not.toContain(confusing);
      }
    });

    it('takes each character from the random source', () => {
      let i = 0;
      expect(newQrToken(() => i++ % TOKEN_ALPHABET.length)).toBe(TOKEN_ALPHABET.slice(0, 8));
    });

    it('is printed with its prefix and encoded as the store URL of the token', () => {
      expect(qrLabelCode('7KX9M2QA')).toBe(`${QR_LABEL_PREFIX}7KX9M2QA`);
      expect(qrUrl('https://app.wapsell.com/', 'mi negocio', '7KX9M2QA')).toBe(
        'https://app.wapsell.com/tienda/mi%20negocio/p/7KX9M2QA',
      );
    });
  });

  describe('classifying what was read', () => {
    it('reads the QR URL, the printed code and the bare token as the same QR', () => {
      const expected = { kind: 'qr', token: '7KX9M2QA' };
      expect(classifyCode('https://app.wapsell.com/tienda/almacen/p/7KX9M2QA')).toEqual(expected);
      expect(classifyCode('https://app.wapsell.com/tienda/almacen/p/7kx9m2qa/')).toEqual(expected);
      expect(classifyCode('WPS-7KX9M2QA')).toEqual(expected);
      expect(classifyCode('wps7kx9m2qa')).toEqual(expected);
      expect(classifyCode('7KX9M2QA')).toEqual(expected);
    });

    it('drops the control characters a 2D scanner sends around a code', () => {
      expect(classifyCode('\u0002WPS-7KX9M2QA\r\n')).toEqual({ kind: 'qr', token: '7KX9M2QA' });
    });

    it('reads a GTIN only when its check digit is right', () => {
      expect(classifyCode('7790895000997')).toEqual({
        kind: 'gtin',
        digits: '7790895000997',
        tipo: 'EAN13',
      });
      expect(classifyCode('036000291452')).toMatchObject({ kind: 'gtin', tipo: 'UPC' });
      expect(classifyCode('96385074')).toMatchObject({ kind: 'gtin', tipo: 'EAN8' });
      // 13 digits with a wrong check digit: an internal or supplier code, not a GTIN.
      expect(classifyCode('7790895000998')).toEqual({ kind: 'text', value: '7790895000998' });
    });

    it('reads anything else as a text code in upper case', () => {
      expect(classifyCode(' cc-225 ')).toEqual({ kind: 'text', value: 'CC-225' });
      expect(classifyCode('https://otro.sitio/producto/123')).toMatchObject({ kind: 'text' });
    });

    it('gives nothing for an empty read', () => {
      expect(classifyCode('  \r\n')).toBeNull();
    });
  });

  it('treats a UPC and its zero-padded EAN-13 and GTIN-14 as the same code', () => {
    expect(gtinVariants('036000291452')).toEqual(
      expect.arrayContaining(['036000291452', '0036000291452', '00036000291452']),
    );
    expect(gtinVariants('7790895000997')).toEqual(
      expect.arrayContaining(['7790895000997', '07790895000997']),
    );
    expect(gtinVariants('7790895000997')).not.toContain('790895000997');
  });

  describe('normalizing an external identifier', () => {
    it('keeps a valid GTIN of the chosen type', () => {
      expect(normalizeExternal('EAN13', '779 0895 00099-7')).toEqual({
        ok: true,
        valor: '7790895000997',
      });
    });

    it('refuses a GTIN of another length or with a wrong check digit', () => {
      expect(normalizeExternal('EAN13', '036000291452')).toMatchObject({ ok: false });
      expect(normalizeExternal('EAN13', '7790895000998')).toMatchObject({ ok: false });
    });

    it('upper-cases supplier and own codes and refuses the QR type', () => {
      expect(normalizeExternal('PROVEEDOR', ' cc-225 ')).toEqual({ ok: true, valor: 'CC-225' });
      expect(normalizeExternal('OTRO', '   ')).toMatchObject({ ok: false });
      expect(normalizeExternal('OTRO', 'X'.repeat(65))).toMatchObject({ ok: false });
      expect(normalizeExternal('QR_WAPSELL', 'ABC')).toMatchObject({ ok: false });
    });
  });

  describe('D-INVQR-09: the type of a code attached from the count', () => {
    it('is the GTIN type for a barcode with a right check digit', () => {
      expect(externalCodeOf('7791234567898')).toEqual({
        ok: true,
        tipo: 'EAN13',
        valor: '7791234567898',
      });
      expect(externalCodeOf('96385074')).toEqual({ ok: true, tipo: 'EAN8', valor: '96385074' });
      expect(externalCodeOf('036000291452')).toMatchObject({ ok: true, tipo: 'UPC' });
    });

    it("is the business's own code for anything else, in upper case", () => {
      expect(externalCodeOf(' granel-07 ')).toEqual({ ok: true, tipo: 'OTRO', valor: 'GRANEL-07' });
      // 13 digits with a wrong check digit are an own number, not a barcode.
      expect(externalCodeOf('7791234567899')).toMatchObject({ ok: true, tipo: 'OTRO' });
      // A bare 8-character code shaped like a token is an own code too.
      expect(externalCodeOf('ABCD2345')).toEqual({ ok: true, tipo: 'OTRO', valor: 'ABCD2345' });
    });

    it('refuses a printed Wapsell QR and an empty read', () => {
      expect(externalCodeOf('WPS-ABCD2345')).toMatchObject({ ok: false });
      expect(externalCodeOf(qrUrl('https://app.wapsell.com', 'tienda', 'ABCD2345'))).toMatchObject({
        ok: false,
      });
      expect(externalCodeOf('  ')).toMatchObject({ ok: false });
    });

    it('tells a printed QR or a link from a bare code', () => {
      expect(looksLikeWapsellQr('WPS-ABCD2345')).toBe(true);
      expect(looksLikeWapsellQr('https://app.wapsell.com/tienda/x/p/ABCD2345')).toBe(true);
      expect(looksLikeWapsellQr('ABCD2345')).toBe(false);
      expect(looksLikeWapsellQr('7791234567898')).toBe(false);
    });
  });
});
