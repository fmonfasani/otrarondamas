import { createHmac, randomInt, randomUUID } from 'node:crypto';
import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { hit } from '../../common/rate-limit/rate-limit';
import { EmailService } from '../../email/email.service';
import { decryptSecret, encryptSecret } from '../../payments/mercadopago/mercadopago-crypto';
import { sameText } from '../store-google.service';
import { CompradorService, escapeHtml, isEmail } from './comprador.service';

/** What Wapsell takes from Facebook, and nothing else: name, email and photo. */
export interface FacebookProfile {
  facebookId: string;
  nombre: string;
  /** Null when the account has none or the person did not share it. */
  email: string | null;
  fotoUrl: string | null;
}

/** What waits between Facebook's answer and the code of the email. */
type Ticket = FacebookProfile & { exp: number; envio?: string; codigo?: string };

const VERSION = 'v27.0';
const TICKET_TTL_MS = 30 * 60_000;
const DAY_MS = 24 * 3_600_000;
/** Codes per day to one email, and asked by one Facebook account. */
const CODES_PER_DAY = 10;
const TRIES_PER_CODE = 5;

const ticketKey = () =>
  createHmac('sha256', process.env.JWT_SECRET ?? '')
    .update('facebook-alta')
    .digest();

const seal = (ticket: Omit<Ticket, 'exp'>) =>
  encryptSecret(JSON.stringify({ ...ticket, exp: Date.now() + TICKET_TTL_MS }), ticketKey());

function open(alta: string): Ticket {
  try {
    const ticket = JSON.parse(decryptSecret(alta, ticketKey())) as Ticket;
    if (ticket.exp > Date.now()) return ticket;
  } catch {
    // Forged or damaged: the same answer as an old one.
  }
  throw new UnauthorizedException('Pasó mucho tiempo. Empezá de nuevo con Facebook.');
}

function brake(key: string, limit: number, windowMs: number, message: string) {
  if (hit(key, limit, windowMs) > 0) {
    throw new HttpException(message, HttpStatus.TOO_MANY_REQUESTS);
  }
}

export function facebookCodeHtml(nombre: string, codigo: string): string {
  return `<div style="font-family:Inter,Arial,sans-serif;max-width:480px;margin:0 auto;color:#141413">
  <p>Hola${nombre ? ` ${escapeHtml(nombre)}` : ''}, este es tu código para entrar en Wapsell con Facebook:</p>
  <p style="font-size:32px;font-weight:700;letter-spacing:6px;margin:16px 0">${codigo}</p>
  <p style="font-size:12px;color:#6b6a65">Vale 30 minutos y lo pedimos solo esta vez. Si no lo pediste, ignorá este mail: nadie entra sin el código.</p>
</div>`;
}

/**
 * «Continuar con Facebook» (OR-B4-061), for the universal buyer only: never a staff sign-in.
 *
 * Facebook does not say whether the email it gives was ever confirmed, so here it proves nothing:
 * the first time, a 6-digit code goes to that email (or to the one the person types) and only
 * whoever reads the inbox gets the account. From then on the Facebook id signs in directly.
 *
 * Nothing is stored until then: what Facebook answered waits in a ticket sealed by this API
 * (AES-256-GCM, 30 minutes), which the web server keeps. Facebook's own token is used once, to
 * read the profile, and dropped.
 *
 * Configuration (env): FACEBOOK_APP_ID, FACEBOOK_APP_SECRET and FACEBOOK_CALLBACK_URL. Without
 * them the API starts and works as always; only this entry is not available. FACEBOOK_GRAPH_URL
 * exists for tests.
 */
@Injectable()
export class FacebookLoginService {
  constructor(
    private readonly buyers: CompradorService,
    private readonly email: EmailService,
  ) {}

  private config() {
    const { FACEBOOK_APP_ID: id, FACEBOOK_APP_SECRET: secret } = process.env;
    const callback = process.env.FACEBOOK_CALLBACK_URL;
    return id && secret && callback ? { id, secret, callback } : null;
  }

  /** Facebook's own screen, where the person accepts. Null while the keys are missing. */
  dialogUrl(state: string): string | null {
    const app = this.config();
    if (!app) return null;
    return `https://www.facebook.com/${VERSION}/dialog/oauth?${new URLSearchParams({
      client_id: app.id,
      redirect_uri: app.callback,
      state,
      scope: 'public_profile,email',
    })}`;
  }

  private async graph<T>(path: string, params: Record<string, string>): Promise<T> {
    const base = process.env.FACEBOOK_GRAPH_URL || `https://graph.facebook.com/${VERSION}`;
    const response = await fetch(`${base}${path}?${new URLSearchParams(params)}`, {
      signal: AbortSignal.timeout(15_000),
    });
    const body = (await response.json().catch(() => ({}))) as T & { error?: { code?: number } };
    if (!response.ok) {
      // Only the numbers: the address carries the app secret and the message may carry data.
      throw new Error(`${path} answered ${response.status} (code ${body.error?.code ?? '-'})`);
    }
    return body;
  }

  private async profile(code: string): Promise<FacebookProfile> {
    const app = this.config();
    if (!app) throw new ServiceUnavailableException('Facebook no está disponible.');
    const { access_token: token } = await this.graph<{ access_token?: string }>(
      '/oauth/access_token',
      {
        client_id: app.id,
        client_secret: app.secret,
        redirect_uri: app.callback,
        code,
      },
    );
    if (!token) throw new UnauthorizedException('Facebook no confirmó el ingreso.');
    const me = await this.graph<{
      id?: string;
      name?: string;
      email?: string;
      picture?: { data?: { url?: string; is_silhouette?: boolean } };
    }>('/me', {
      fields: 'id,name,email,picture.width(400).height(400)',
      access_token: token,
      appsecret_proof: createHmac('sha256', app.secret).update(token).digest('hex'),
    });
    if (!me.id) throw new UnauthorizedException('Facebook no confirmó el ingreso.');
    const email = me.email?.trim().toLowerCase() ?? '';
    const photo = me.picture?.data;
    return {
      facebookId: me.id,
      nombre: me.name?.trim() ?? '',
      email: isEmail(email) ? email : null,
      fotoUrl: (!photo?.is_silhouette && photo?.url) || null,
    };
  }

  /** Back from Facebook: a session if this Facebook has an account, or the ticket to prove the email. */
  async finish(code: string): Promise<{ token: string } | { alta: string }> {
    const profile = await this.profile(code);
    const session = await this.buyers.loginWithFacebook(profile);
    return session ? { token: session.accessToken } : { alta: seal(profile) };
  }

  /**
   * Sends the code to the email the person types or, without one, to the one Facebook gave. The
   * answer carries a new ticket with that email and its code inside, sealed. With no email at all
   * nothing is sent: the web asks for it.
   */
  async sendCode(alta: string, typed?: string) {
    const { facebookId, nombre, fotoUrl, ...before } = open(alta);
    const email = (typed ?? before.email ?? '').trim().toLowerCase();
    if (!email) return { alta, nombre, email: null };
    if (!isEmail(email)) throw new BadRequestException('Revisá el email.');
    for (const who of [email, facebookId]) {
      brake(
        `facebook-codigo:${who}`,
        CODES_PER_DAY,
        DAY_MS,
        'Pediste muchos códigos hoy. Probá mañana o entrá de otra forma.',
      );
    }
    const codigo = String(randomInt(1_000_000)).padStart(6, '0');
    const sent = await this.email.send(
      email,
      `${codigo} es tu código de Wapsell`,
      facebookCodeHtml(nombre, codigo),
    );
    if (!sent) {
      throw new ServiceUnavailableException(
        'No pudimos enviar el email ahora. Probá de nuevo en unos minutos.',
      );
    }
    return {
      alta: seal({ facebookId, nombre, fotoUrl, email, codigo, envio: randomUUID() }),
      nombre,
      email,
    };
  }

  /** The code read in the inbox: the email is theirs, so its account (or a new one) opens. */
  async confirm(alta: string, codigo: string) {
    const ticket = open(alta);
    if (!ticket.codigo || !ticket.email) throw new BadRequestException('Primero pedí el código.');
    brake(
      `facebook-intento:${ticket.envio}`,
      TRIES_PER_CODE,
      TICKET_TTL_MS,
      'Probaste muchas veces. Pedí otro código.',
    );
    if (!sameText(codigo, ticket.codigo)) {
      throw new UnauthorizedException('Ese código no es correcto.');
    }
    return this.buyers.joinFacebook(ticket, ticket.email);
  }
}
