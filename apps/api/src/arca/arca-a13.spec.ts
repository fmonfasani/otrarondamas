import { idsByDocumentRequest, parseIds, parsePerson, personRequest } from './arca-a13';

// Answers shaped as in ARCA's manual «Consulta a Padrón Alcance 13», v1.4 (14/08/2026).
const soap = (inner: string) =>
  `<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body>${inner}</soap:Body></soap:Envelope>`;
const fault = (text: string) =>
  soap(
    `<soap:Fault><faultcode>soap:Server</faultcode><faultstring>${text}</faultstring></soap:Fault>`,
  );
const ticket = { token: 'T<1>', sign: 'S&2', expiresAt: 0 };

describe('OR-B4-059 — ARCA padrón A13', () => {
  it('builds the two requests with the manual names, escaping the ticket', () => {
    const ids = idsByDocumentRequest(ticket, '20275708993', '40987654');
    expect(ids).toContain('xmlns:a13="http://a13.soap.ws.server.puc.sr/"');
    expect(ids).toContain(
      '<a13:getIdPersonaListByDocumento><token>T&lt;1&gt;</token><sign>S&amp;2</sign>',
    );
    expect(ids).toContain(
      '<cuitRepresentada>20275708993</cuitRepresentada><documento>40987654</documento>',
    );
    expect(personRequest(ticket, '20275708993', '20409876543')).toContain(
      '<a13:getPersonaV2><token>T&lt;1&gt;</token><sign>S&amp;2</sign><cuitRepresentada>20275708993</cuitRepresentada><idPersona>20409876543</idPersona></a13:getPersonaV2>',
    );
  });

  it('reads the keys of a document (without repeating them)', () => {
    const xml = soap(
      '<ns2:getIdPersonaListByDocumentoResponse xmlns:ns2="http://a13.soap.ws.server.puc.sr/"><idPersonaListReturn>' +
        '<idPersona>23117096769</idPersona><idPersona>27117096764</idPersona><idPersona>27117096764</idPersona>' +
        '<metadata><fechaHora>2025-07-17T16:22:09.168-03:00</fechaHora><servidor>h</servidor></metadata>' +
        '</idPersonaListReturn></ns2:getIdPersonaListByDocumentoResponse>',
    );
    expect(parseIds(xml)).toEqual({ kind: 'ids', ids: ['23117096769', '27117096764'] });
  });

  it('an unknown document is missing; any other fault is an outage', () => {
    expect(parseIds(fault('La Clave (CUIT/CUIL) consultada es inexistente'))).toEqual({
      kind: 'missing',
    });
    expect(
      parseIds(
        soap(
          '<ns2:getIdPersonaListByDocumentoResponse><idPersonaListReturn></idPersonaListReturn></ns2:getIdPersonaListByDocumentoResponse>',
        ),
      ),
    ).toEqual({ kind: 'missing' });
    expect(parseIds(fault('No autorizado, par token/sign invalido.'))).toEqual({
      kind: 'unavailable',
    });
    expect(parseIds('<html>502</html>')).toEqual({ kind: 'unavailable' });
  });

  it('reads only name, surname, key state and whether deceased (never the addresses)', () => {
    const xml = soap(
      '<ns2:getPersonaV2Response xmlns:ns2="http://a13.soap.ws.server.puc.sr/"><personaReturn><metadata><fechaHora>x</fechaHora></metadata><persona>' +
        '<apellido>GEOFFREY WILLIAM</apellido><domicilio><direccion>SAN RAMON 415</direccion><nombre>NO</nombre></domicilio>' +
        '<estadoClave>INACTIVO</estadoClave><fechaFallecimiento>2020-01-01T00:00:00-03:00</fechaFallecimiento>' +
        '<idPersona>20002444233</idPersona><nombre>PHILLIP</nombre><tipoDocumento>DNI</tipoDocumento>' +
        '</persona></personaReturn></ns2:getPersonaV2Response>',
    );
    expect(parsePerson(xml)).toEqual({
      kind: 'person',
      person: {
        cuil: '20002444233',
        nombre: 'PHILLIP',
        apellido: 'GEOFFREY WILLIAM',
        activo: false,
        fallecido: true,
      },
    });
  });

  it('a person ARCA does not have is missing', () => {
    expect(parsePerson(fault('La Clave (CUIT/CUIL) consultada es inexistente'))).toEqual({
      kind: 'missing',
    });
  });
});
