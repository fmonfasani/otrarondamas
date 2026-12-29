import { execFile } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Injectable, Logger } from '@nestjs/common';
import { parseTicket, tag, type Ticket } from './arca-xml';

/** The openssl binary by absolute path (never looked up in PATH); the API image has it here. */
const OPENSSL = process.env.ARCA_OPENSSL_PATH || '/usr/bin/openssl';
const WSAA_URLS = {
  homo: 'https://wsaahomo.afip.gov.ar/ws/services/LoginCms',
  prod: 'https://wsaa.afip.gov.ar/ws/services/LoginCms',
};
/** A ticket is not reused in its last minutes. */
const TICKET_MARGIN_MS = 10 * 60 * 1000;

export type ArcaEnv = 'homo' | 'prod';

/**
 * ARCA's WSAA sign-in, shared by every ARCA web service Wapsell uses: one access ticket per
 * service (each service is authorized separately for the certificate), kept in memory and in
 * ARCA_TA_DIR as `<service>.xml`, so a restart reuses it — WSAA refuses a second ticket while one
 * is valid.
 *
 * Platform configuration (env): ARCA_CUIT (the CUIT the certificate belongs to), ARCA_CERT_PATH
 * and ARCA_KEY_PATH (files; the key never leaves the server), ARCA_ENV (homo | prod, default
 * homo) and ARCA_TA_DIR. ARCA_WSAA_URL exists for tests. The CMS signature is made by the openssl
 * binary the API image already has.
 */
@Injectable()
export class ArcaWsaa {
  private readonly logger = new Logger(ArcaWsaa.name);
  private readonly tickets = new Map<string, Ticket>();

  env(): ArcaEnv {
    return process.env.ARCA_ENV === 'prod' ? 'prod' : 'homo';
  }

  /** The CUIT the certificate belongs to: ARCA's `cuitRepresentada`. */
  cuit(): string {
    return process.env.ARCA_CUIT ?? '';
  }

  isConfigured(): boolean {
    return Boolean(this.cuit() && process.env.ARCA_CERT_PATH && process.env.ARCA_KEY_PATH);
  }

  async ticket(service: string): Promise<Ticket> {
    const now = Date.now();
    const known = this.tickets.get(service);
    if (known && known.expiresAt - now > TICKET_MARGIN_MS) return known;
    const cached = await this.readCachedTicket(service);
    if (cached && cached.expiresAt - now > TICKET_MARGIN_MS) {
      this.tickets.set(service, cached);
      return cached;
    }

    const iso = (ms: number) => new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z');
    const tra =
      '<?xml version="1.0" encoding="UTF-8"?><loginTicketRequest version="1.0"><header>' +
      `<uniqueId>${Math.floor(now / 1000)}</uniqueId><generationTime>${iso(now - 600_000)}</generationTime>` +
      `<expirationTime>${iso(now + 600_000)}</expirationTime></header><service>${service}</service>` +
      '</loginTicketRequest>';
    const cms = await this.sign(tra);
    const response = await this.post(
      process.env.ARCA_WSAA_URL || WSAA_URLS[this.env()],
      '<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" ' +
        'xmlns:wsaa="http://wsaa.view.sua.dvadac.desein.afip.gov"><soapenv:Header/><soapenv:Body>' +
        `<wsaa:loginCms><wsaa:in0>${cms}</wsaa:in0></wsaa:loginCms></soapenv:Body></soapenv:Envelope>`,
    );
    const ticket = parseTicket(response);
    if (!ticket) {
      throw new Error(`WSAA: ${tag(response, 'faultstring') ?? 'respuesta sin ticket'}`);
    }
    this.tickets.set(service, ticket);
    await this.writeCachedTicket(service, response);
    return ticket;
  }

  /** A SOAP 1.1 call; an ASMX service (WSCDC) routes by its SOAPAction, the others take it empty. */
  async post(url: string, body: string, soapAction = ''): Promise<string> {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/xml; charset=utf-8', SOAPAction: `"${soapAction}"` },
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

  private async readCachedTicket(service: string): Promise<Ticket | null> {
    const taDir = process.env.ARCA_TA_DIR ?? '';
    if (!taDir) return null;
    try {
      return parseTicket(await readFile(join(taDir, `${service}.xml`), 'utf8'));
    } catch {
      return null;
    }
  }

  private async writeCachedTicket(service: string, response: string) {
    const taDir = process.env.ARCA_TA_DIR ?? '';
    if (!taDir) return;
    try {
      await mkdir(taDir, { recursive: true, mode: 0o700 });
      await writeFile(join(taDir, `${service}.xml`), response, { mode: 0o600 });
    } catch (error) {
      this.logger.warn(
        JSON.stringify({ event: 'arca.ticket.cache.failed', error: String(error).slice(0, 120) }),
      );
    }
  }

  private sign(tra: string): Promise<string> {
    const cert = process.env.ARCA_CERT_PATH ?? '';
    const key = process.env.ARCA_KEY_PATH ?? '';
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
}
