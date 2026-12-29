import { Injectable, Logger } from '@nestjs/common';
import { ArcaWsaa } from './arca-wsaa';
import {
  WSCDC_ACTION,
  WSCDC_SERVICE,
  WSCDC_URLS,
  constatarRequest,
  parseConstatacion,
  wsaaRefusal,
  type Constatacion,
  type ReceiptToCheck,
} from './arca-wscdc';

export type { Constatacion, ReceiptToCheck } from './arca-wscdc';

/**
 * Plan v2 stage F — asks ARCA whether a supplier's receipt is registered and authorized (WSCDC),
 * signed in through WSAA with the platform's certificate. It never throws: when ARCA does not
 * answer, or the certificate is not associated with `wscdc`, it says why and the load stays as it
 * is (Owner: «no bloquees nada»). ARCA_WSCDC_URL exists for tests.
 */
@Injectable()
export class ArcaWscdcClient {
  private readonly logger = new Logger(ArcaWscdcClient.name);

  constructor(private readonly wsaa: ArcaWsaa) {}

  async check(receipt: ReceiptToCheck): Promise<Constatacion> {
    if (!this.wsaa.isConfigured()) {
      return { kind: 'unavailable', reason: 'La consulta a ARCA todavía no está habilitada' };
    }
    let ticket;
    try {
      ticket = await this.wsaa.ticket(WSCDC_SERVICE);
    } catch (error) {
      this.logger.warn(
        JSON.stringify({ event: 'arca.wscdc.wsaa.failed', error: String(error).slice(0, 200) }),
      );
      return { kind: 'unavailable', reason: wsaaRefusal(error) };
    }
    try {
      const xml = await this.wsaa.post(
        process.env.ARCA_WSCDC_URL || WSCDC_URLS[this.wsaa.env()],
        constatarRequest(ticket, this.wsaa.cuit(), receipt),
        WSCDC_ACTION,
      );
      return parseConstatacion(xml);
    } catch (error) {
      this.logger.warn(
        JSON.stringify({ event: 'arca.wscdc.failed', error: String(error).slice(0, 200) }),
      );
      return { kind: 'unavailable', reason: 'ARCA no respondió' };
    }
  }
}
