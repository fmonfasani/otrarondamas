import {
  NOT_AUTHORIZED,
  constatarRequest,
  parseConstatacion,
  receiptTypeCode,
  wsaaRefusal,
} from './arca-wscdc';

/** Answers shaped as the WSCDC manual v0.4 (§2.2.3 and §2.2.6) shows them. */
const answer = (inner: string) =>
  '<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body>' +
  '<ComprobanteConstatarResponse xmlns="http://servicios1.afip.gob.ar/wscdc/"><ComprobanteConstatarResult>' +
  `<CmpResp><CbteModo>CAE</CbteModo></CmpResp>${inner}<FchProceso>20261229120000</FchProceso>` +
  '</ComprobanteConstatarResult></ComprobanteConstatarResponse></soap:Body></soap:Envelope>';

describe('plan v2 stage F — constatación de comprobantes (WSCDC)', () => {
  it('maps a kind and letter to ARCA receipt types; remitos and X have none', () => {
    expect(receiptTypeCode('FACTURA', 'A')).toBe(1);
    expect(receiptTypeCode('NOTA_CREDITO', 'b')).toBe(8);
    expect(receiptTypeCode('NOTA_DEBITO', 'C')).toBe(12);
    expect(receiptTypeCode('REMITO', 'R')).toBeNull();
    expect(receiptTypeCode('FACTURA', 'X')).toBeNull();
  });

  it('builds the request with the header only, in the service namespace', () => {
    const xml = constatarRequest({ token: 'T<1>', sign: 'S&2', expiresAt: 0 }, '20275708993', {
      cuitEmisor: '30712345674',
      puntoVenta: 8,
      tipo: 1,
      numero: 475318,
      fecha: '2026-12-20',
      importe: 1000,
      cae: '76123456789012',
    });
    expect(xml).toContain('<ComprobanteConstatar xmlns="http://servicios1.afip.gob.ar/wscdc/">');
    expect(xml).toContain('<Token>T&lt;1&gt;</Token><Sign>S&amp;2</Sign><Cuit>20275708993</Cuit>');
    expect(xml).toContain('<CbteModo>CAE</CbteModo><CuitEmisor>30712345674</CuitEmisor>');
    expect(xml).toContain('<PtoVta>8</PtoVta><CbteTipo>1</CbteTipo><CbteNro>475318</CbteNro>');
    expect(xml).toContain('<CbteFch>20261220</CbteFch><ImpTotal>1000.00</ImpTotal>');
    expect(xml).toContain('<CodAutorizacion>76123456789012</CodAutorizacion>');
    expect(xml).not.toContain('DocNroReceptor');
  });

  it('reads «A», «A» with observations and «R»', () => {
    expect(parseConstatacion(answer('<Resultado>A</Resultado>'))).toEqual({
      kind: 'verified',
      notes: [],
    });
    expect(
      parseConstatacion(
        answer(
          '<Resultado>A</Resultado><Observaciones><Obs><Code>110</Code><Msg>CAEA aún no informado</Msg></Obs></Observaciones>',
        ),
      ),
    ).toEqual({ kind: 'verified', notes: ['110: CAEA aún no informado'] });
    expect(
      parseConstatacion(
        answer(
          '<Resultado>R</Resultado><Observaciones><Obs><Code>100</Code><Msg>No existe en las bases de ARCA</Msg></Obs></Observaciones>',
        ),
      ),
    ).toEqual({ kind: 'rejected', notes: ['100: No existe en las bases de ARCA'] });
  });

  it('a certificate error, a fault or no result is not a rejection of the receipt', () => {
    expect(
      parseConstatacion(
        answer(
          '<Resultado>R</Resultado><Errors><Err><Code>600</Code><Msg>Usuario no autorizado</Msg></Err></Errors>',
        ),
      ),
    ).toEqual({ kind: 'unavailable', reason: NOT_AUTHORIZED });
    expect(
      parseConstatacion(
        '<soap:Envelope><soap:Body><soap:Fault><faultstring>Server</faultstring></soap:Fault></soap:Body></soap:Envelope>',
      ).kind,
    ).toBe('unavailable');
    expect(parseConstatacion(answer('')).kind).toBe('unavailable');
  });

  it('tells WSAA refusing the service apart from ARCA not answering', () => {
    expect(wsaaRefusal(new Error('WSAA: Computador no autorizado a acceder al servicio'))).toBe(
      NOT_AUTHORIZED,
    );
    expect(wsaaRefusal(new Error('WSAA: coe.notAuthorized'))).toBe(NOT_AUTHORIZED);
    expect(wsaaRefusal(new Error('HTTP 503'))).toBe('ARCA no respondió');
  });
});
