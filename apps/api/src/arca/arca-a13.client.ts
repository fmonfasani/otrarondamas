import { Injectable, Logger } from '@nestjs/common';
import {
  A13_SERVICE,
  A13_URLS,
  idsByDocumentRequest,
  parseIds,
  parsePerson,
  personRequest,
  type A13Person,
} from './arca-a13';
import { ArcaWsaa } from './arca-wsaa';
import type { Ticket } from './arca-xml';

export type A13Lookup =
  { kind: 'people'; people: A13Person[] } | { kind: 'unavailable'; reason: string };

/**
 * OR-B4-059 — who ARCA's padrón A13 says owns a DNI: the keys (CUIL/CUIT) of the document, then
 * each one's name and state. The certificate needs ws_sr_padron_a13 authorized in ARCA (it is
 * separate from the constancia service). ARCA_A13_URL exists for tests.
 */
@Injectable()
export class ArcaA13Client {
  private readonly logger = new Logger(ArcaA13Client.name);

  constructor(private readonly wsaa: ArcaWsaa) {}

  isConfigured(): boolean {
    return this.wsaa.isConfigured();
  }

  async peopleByDni(dni: string): Promise<A13Lookup> {
    if (!this.isConfigured()) {
      return { kind: 'unavailable', reason: 'La consulta a ARCA todavía no está habilitada' };
    }
    const url = process.env.ARCA_A13_URL || A13_URLS[this.wsaa.env()];
    try {
      const ticket: Ticket = await this.wsaa.ticket(A13_SERVICE);
      const ids = parseIds(
        await this.wsaa.post(url, idsByDocumentRequest(ticket, this.wsaa.cuit(), dni)),
      );
      if (ids.kind === 'missing') return { kind: 'people', people: [] };
      if (ids.kind === 'unavailable')
        return { kind: 'unavailable', reason: 'ARCA no pudo responder la consulta' };
      const people: A13Person[] = [];
      for (const id of ids.ids.slice(0, 5)) {
        const answer = parsePerson(
          await this.wsaa.post(url, personRequest(ticket, this.wsaa.cuit(), id)),
        );
        if (answer.kind === 'unavailable')
          return { kind: 'unavailable', reason: 'ARCA no pudo responder la consulta' };
        if (answer.kind === 'person') people.push(answer.person);
      }
      return { kind: 'people', people };
    } catch (error) {
      this.logger.warn(
        JSON.stringify({ event: 'arca.a13.failed', error: String(error).slice(0, 200) }),
      );
      return { kind: 'unavailable', reason: 'ARCA no respondió' };
    }
  }
}
