import { parsePersona, parseTicket } from './arca-xml';

/** Shapes of real answers from ARCA's test environment (synthetic register), trimmed. */
const envelope = (inner: string) =>
  '<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body>' +
  `<ns2:getPersona_v2Response xmlns:ns2="http://a5.soap.ws.server.puc.sr/"><personaReturn>${inner}` +
  '</personaReturn></ns2:getPersona_v2Response></soap:Body></soap:Envelope>';

describe('ARCA padrón answers (OR-B4-058)', () => {
  it('reads an active company', () => {
    const xml = envelope(
      '<datosGenerales><domicilioFiscal><direccion>X 1</direccion></domicilioFiscal>' +
        '<estadoClave>ACTIVO</estadoClave><idPersona>30500010912</idPersona>' +
        '<razonSocial>EMPRESA &amp; CIA SA</razonSocial><tipoPersona>JURIDICA</tipoPersona></datosGenerales>',
    );
    expect(parsePersona(xml)).toEqual({
      kind: 'found',
      active: true,
      state: 'ACTIVO',
      name: 'EMPRESA & CIA SA',
      warnings: [],
      domicilio: 'X 1',
    });
  });

  it('reads the fiscal address and the IVA condition, for a supplier made from its invoice', () => {
    const ri = envelope(
      '<datosGenerales><domicilioFiscal><codPostal>5000</codPostal>' +
        '<descripcionProvincia>CORDOBA</descripcionProvincia><direccion>SANTA FE 7516</direccion>' +
        '<localidad>BARRIO YAPEYU                    *</localidad></domicilioFiscal>' +
        '<estadoClave>ACTIVO</estadoClave><razonSocial>DISTRIBUIDORA SA</razonSocial></datosGenerales>' +
        '<datosRegimenGeneral><impuesto><descripcionImpuesto>GANANCIAS</descripcionImpuesto>' +
        '<idImpuesto>10</idImpuesto></impuesto><impuesto><descripcionImpuesto>IVA</descripcionImpuesto>' +
        '<idImpuesto>30</idImpuesto></impuesto></datosRegimenGeneral>',
    );
    expect(parsePersona(ri)).toMatchObject({
      domicilio: 'SANTA FE 7516, BARRIO YAPEYU, CORDOBA',
      condicionIva: 'RESPONSABLE_INSCRIPTO',
    });
    const mono = envelope(
      '<datosGenerales><apellido>PEREZ</apellido><estadoClave>ACTIVO</estadoClave></datosGenerales>' +
        '<datosMonotributo><impuesto><idImpuesto>20</idImpuesto></impuesto></datosMonotributo>',
    );
    expect(parsePersona(mono)).toMatchObject({ condicionIva: 'MONOTRIBUTO' });
    // Another regime only (a specific duty): nothing is guessed.
    const other = envelope(
      '<datosGenerales><apellido>X</apellido><estadoClave>ACTIVO</estadoClave></datosGenerales>' +
        '<datosRegimenGeneral><impuesto><idImpuesto>2015</idImpuesto></impuesto></datosRegimenGeneral>',
    );
    expect(parsePersona(other)).not.toHaveProperty('condicionIva');
  });

  it('reads an active person with ARCA warnings', () => {
    const xml = envelope(
      '<datosGenerales><apellido>PEREZ</apellido><estadoClave>ACTIVO</estadoClave>' +
        '<nombre>DARIO</nombre><tipoPersona>FISICA</tipoPersona></datosGenerales>' +
        '<errorMonotributo><error>La CUIT registra datos del monotributo incompletos.</error>' +
        '<mensaje>No cumple</mensaje></errorMonotributo>',
    );
    expect(parsePersona(xml)).toEqual({
      kind: 'found',
      active: true,
      state: 'ACTIVO',
      name: 'PEREZ DARIO',
      warnings: ['La CUIT registra datos del monotributo incompletos.'],
    });
  });

  it('reads a cancelled or blocked CUIT and an unknown one', () => {
    const blocked = envelope(
      '<errorConstancia><apellido>X</apellido><error>La CUIT fue cancelada.</error>' +
        '<error>La constancia se encuentra bloqueada.</error><idPersona>20000000516</idPersona></errorConstancia>',
    );
    expect(parsePersona(blocked)).toEqual({
      kind: 'blocked',
      reasons: ['La CUIT fue cancelada.', 'La constancia se encuentra bloqueada.'],
    });
    const fault = (text: string) =>
      `<soap:Envelope><soap:Body><soap:Fault><faultcode>soap:Server</faultcode><faultstring>${text}</faultstring></soap:Fault></soap:Body></soap:Envelope>`;
    expect(parsePersona(fault('No existe persona con ese Id'))).toEqual({ kind: 'missing' });
    expect(parsePersona(fault('Error interno')).kind).toBe('unavailable');
  });

  it('reads the access ticket WSAA returns escaped', () => {
    const ta =
      '<loginTicketResponse><header><expirationTime>2026-12-01T09:04:06.943-03:00</expirationTime></header>' +
      '<credentials><token>TOK</token><sign>SIG</sign></credentials></loginTicketResponse>';
    const escaped = ta.replace(/</g, '&lt;').replace(/>/g, '&gt;');
    expect(parseTicket(`<loginCmsReturn>${escaped}</loginCmsReturn>`)).toEqual({
      token: 'TOK',
      sign: 'SIG',
      expiresAt: Date.parse('2026-12-01T09:04:06.943-03:00'),
    });
    expect(parseTicket('<faultstring>x</faultstring>')).toBeNull();
  });
});
