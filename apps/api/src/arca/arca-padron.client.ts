import { execFile } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Injectable, Logger } from '@nestjs/common';
import {
  escapeXml,
  parsePersona,
  parseTicket,
  tag,
  type ArcaLookup,
  type Ticket,
} from './arca-xml';

export type { ArcaLookup } from './arca-xml';

const SERVICE = 'ws_sr_constancia_inscripcion';
/** The openssl binary by absolute path (never looked up in PATH); the API image has it here. */
const OPENSSL = process.env.ARCA_OPENSSL_PATH || '/usr/bin/openssl';
const URLS = {
  homo: {
    wsaa: 'https://wsaahomo.afip.gov.ar/ws/services/LoginCms',
    padron: 'https://awshomo.afip.gov.ar/sr-padron/webservices/personaServiceA5',
  },
  prod: {
    wsaa: 'https://wsaa.afip.gov.ar/ws/services/LoginCms',
    padron: 'https://aws.afip.gov.ar/sr-padron/webservices/personaServiceA5',
  },
};
/** A ticket is not reused in its last minutes. */
const TICKET_MARGIN_MS = 10 * 60 * 1000;

/**
 * OR-B4-058 — ARCA's «Consulta de Constancia de Inscripción» (ws_sr_constancia_inscripcion),
 * signed in through WSAA with Wapsell's certificate.
 *
 * Platform configuration (env): ARCA_CUIT (the CUIT the certificate belongs to), ARCA_CERT_PATH
 * and ARCA_KEY_PATH (files; the key never leaves the server), ARCA_ENV (homo | prod, default
 * homo) and ARCA_TA_DIR (optional: where the 12-hour access ticket is kept, so a restart reuses
 * it — WSAA refuses a second ticket while one is valid). ARCA_WSAA_URL / ARCA_PADRON_URL exist
 * for tests. The CMS signature is made by the openssl binary the API image already has.
 */
@Injectable()
export class ArcaPadronClient {
  private readonly logger = new Logger(ArcaPadronClient.name);
  private ticket: Ticket | null = null;

  private config() {
    const env = process.env.ARCA_ENV === 'prod' ? 'prod' : 'homo';
    return {
      cuit: process.env.ARCA_CUIT ?? '',
      cert: process.env.ARCA_CERT_PATH ?? '',
      key: process.env.ARCA_KEY_PATH ?? '',
      taDir: process.env.ARCA_TA_DIR ?? '',
      wsaa: process.env.ARCA_WSAA_URL || URLS[env].wsaa,
      padron: process.env.ARCA_PADRON_URL || URLS[env].padron,
    };
  }

  isConfigured(): boolean {
    const c = this.config();
    return Boolean(c.cuit && c.cert && c.key);
  }

  async lookup(cuit: string): Promise<ArcaLookup> {
    if (!this.isConfigured()) {
      return { kind: 'unavailable', reason: 'La consulta a ARCA todavía no está habilitada' };
    }
    const c = this.config();
    let ticket: Ticket;
    try {
      ticket = await this.validTicket();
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
      `<cuitRepresentada>${c.cuit}</cuitRepresentada><idPersona>${cuit}</idPersona>` +
      '</a5:getPersona_v2></soapenv:Body></soapenv:Envelope>';
    let xml: string;
    try {
      xml = await this.post(c.padron, envelope);
    } catch (error) {
      this.logger.warn(
        JSON.stringify({ event: 'arca.padron.failed', error: String(error).slice(0, 200) }),
      );
      return { kind: 'unavailable', reason: 'ARCA no respondió' };
    }
    return parsePersona(xml);
  }

  private async validTicket(): Promise<Ticket> {
    const now = Date.now();
    if (this.ticket && this.ticket.expiresAt - now > TICKET_MARGIN_MS) return this.ticket;
    const cached = await this.readCachedTicket();
    if (cached && cached.expiresAt - now > TICKET_MARGIN_MS) {
      this.ticket = cached;
      return cached;
    }

    const c = this.config();
    const iso = (ms: number) => new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z');
    const tra =
      '<?xml version="1.0" encoding="UTF-8"?><loginTicketRequest version="1.0"><header>' +
      `<uniqueId>${Math.floor(now / 1000)}</uniqueId><generationTime>${iso(now - 600_000)}</generationTime>` +
      `<expirationTime>${iso(now + 600_000)}</expirationTime></header><service>${SERVICE}</service>` +
      '</loginTicketRequest>';
    const cms = await this.sign(tra, c.cert, c.key);
    const response = await this.post(
      c.wsaa,
      '<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" ' +
        'xmlns:wsaa="http://wsaa.view.sua.dvadac.desein.afip.gov"><soapenv:Header/><soapenv:Body>' +
        `<wsaa:loginCms><wsaa:in0>${cms}</wsaa:in0></wsaa:loginCms></soapenv:Body></soapenv:Envelope>`,
    );
    const ticket = parseTicket(response);
    if (!ticket) {
      throw new Error(`WSAA: ${tag(response, 'faultstring') ?? 'respuesta sin ticket'}`);
    }
    this.ticket = ticket;
    await this.writeCachedTicket(response);
    return ticket;
  }

  private async readCachedTicket(): Promise<Ticket | null> {
    const { taDir } = this.config();
    if (!taDir) return null;
    try {
      return parseTicket(await readFile(join(taDir, `${SERVICE}.xml`), 'utf8'));
    } catch {
      return null;
    }
  }

  private async writeCachedTicket(response: string) {
    const { taDir } = this.config();
    if (!taDir) return;
    try {
      await mkdir(taDir, { recursive: true, mode: 0o700 });
      await writeFile(join(taDir, `${SERVICE}.xml`), response, { mode: 0o600 });
    } catch (error) {
      this.logger.warn(
        JSON.stringify({ event: 'arca.ticket.cache.failed', error: String(error).slice(0, 120) }),
      );
    }
  }

  private sign(tra: string, cert: string, key: string): Promise<string> {
    return new Promise((resolve, reject) => {
      const child = execFile(
        OPENSSL,
        ['cms', '-sign', '-signer', cert, '-inkey', key, '-nodetach', '-outform', 'DER'],
        { encoding: 'buffer', timeout: 10_000, maxBuffer: 1024 * 1024 },
        (error, stdout) => {
          if (error) return reject(new Error('No se pudo firmar el pedido a ARCA'));
          resolve(Buffer.from(stdout).toString('base64'));
        },
      );
      child.stdin?.end(tra);
    });
  }

  private async post(url: string, body: string): Promise<string> {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/xml; charset=utf-8', SOAPAction: '""' },
      body,
      signal: AbortSignal.timeout(20_000),
    });
    const text = await response.text();
    // A SOAP fault comes with status 500 and is an answer, not an outage.
    if (!response.ok && !text.includes('faultstring')) {
      throw new Error(`HTTP ${response.status}`);
    }
    return text;
  }
}
