import { Injectable, Logger } from '@nestjs/common';
import { ArcaWsaa } from './arca-wsaa';
import { escapeXml, parsePersona, type ArcaLookup, type Ticket } from './arca-xml';

export type { ArcaLookup } from './arca-xml';

const SERVICE = 'ws_sr_constancia_inscripcion';
const URLS = {
  homo: 'https://awshomo.afip.gov.ar/sr-padron/webservices/personaServiceA5',
  prod: 'https://aws.afip.gov.ar/sr-padron/webservices/personaServiceA5',
};

/**
 * OR-B4-058 — ARCA's «Consulta de Constancia de Inscripción» (ws_sr_constancia_inscripcion),
 * signed in through WSAA with Wapsell's certificate (ArcaWsaa). ARCA_PADRON_URL exists for tests.
 */
@Injectable()
export class ArcaPadronClient {
  private readonly logger = new Logger(ArcaPadronClient.name);

  constructor(private readonly wsaa: ArcaWsaa) {}

  isConfigured(): boolean {
    return this.wsaa.isConfigured();
  }

  async lookup(cuit: string): Promise<ArcaLookup> {
    if (!this.isConfigured()) {
      return { kind: 'unavailable', reason: 'La consulta a ARCA todavía no está habilitada' };
    }
    let ticket: Ticket;
    try {
      ticket = await this.wsaa.ticket(SERVICE);
    } catch (error) {
      this.logger.warn(
        JSON.stringify({ event: 'arca.wsaa.failed', error: String(error).slice(0, 200) }),
      );
      return { kind: 'unavailable', reason: 'ARCA no respondió' };
    }
    const envelope =
      '<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" ' +
      'xmlns:a5="http://a5.soap.ws.server.puc.sr/"><soapenv:Header/><soapenv:Body>' +
      `<a5:getPersona_v2><token>${escapeXml(ticket.token)}</token><sign>${escapeXml(ticket.sign)}</sign>` +
      `<cuitRepresentada>${this.wsaa.cuit()}</cuitRepresentada><idPersona>${cuit}</idPersona>` +
      '</a5:getPersona_v2></soapenv:Body></soapenv:Envelope>';
    let xml: string;
    try {
      xml = await this.wsaa.post(process.env.ARCA_PADRON_URL || URLS[this.wsaa.env()], envelope);
    } catch (error) {
      this.logger.warn(
        JSON.stringify({ event: 'arca.padron.failed', error: String(error).slice(0, 200) }),
      );
      return { kind: 'unavailable', reason: 'ARCA no respondió' };
    }
    return parsePersona(xml);
  }
}
