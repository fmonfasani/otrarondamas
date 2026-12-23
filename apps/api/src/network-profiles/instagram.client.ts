import { createHmac } from 'node:crypto';
import { BadRequestException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { sameText } from '../auth/store-google.service';
import { isAllowedPortfolioUrl } from './creator-rules';

/** What Instagram says of a professional account; nothing here is typed by the person. */
export interface InstagramProfile {
  instagramId: string;
  appUserId: string | null;
  usuario: string;
  nombre: string;
  biografia: string;
  web: string | null;
  tipo: string;
  seguidores: number | null;
  seguidos: number | null;
  publicaciones: number | null;
  fotoUrl: string | null;
}

/** The permission to read that account again, for about 60 days. */
export interface InstagramAccess {
  token: string;
  venceAt: Date;
}

/** Instagram said no. Only numbers: its address carries secrets and its message may carry data. */
export class InstagramError extends Error {
  constructor(
    step: string,
    status: number,
    readonly code?: number,
  ) {
    super(`${step} answered ${status} (code ${code ?? '-'})`);
  }

  /** The person has to connect again: the permission ended, or they took it away. */
  get expired() {
    return this.code === 190;
  }
}

const VERSION = 'v27.0';
const FIELDS =
  'id,user_id,username,name,account_type,profile_picture_url,followers_count,follows_count,media_count';
/** Meta lists these for the account but not for this sign-in: asked for, and done without. */
const MORE_FIELDS = `${FIELDS},biography,website`;
const UNKNOWN_FIELD = 100;
const SIXTY_DAYS_S = 60 * 86_400;

/** Meta's ids may come as numbers longer than JavaScript keeps exact: they are read as text. */
const parse = (json: string) =>
  JSON.parse(json.replaceAll(/"((?:user_)?id)"\s*:\s*(\d+)/g, '"$1":"$2"'));

/** Cut by whole characters: half an emoji cannot be stored. */
const text = (value: string | undefined, max: number) =>
  [...(value ?? '').trim()].slice(0, max).join('');

const count = (value: unknown) =>
  Number.isInteger(value) && (value as number) >= 0 ? (value as number) : null;

type Me = {
  id?: string;
  user_id?: string;
  username?: string;
  name?: string;
  account_type?: string;
  profile_picture_url?: string;
  followers_count?: number;
  follows_count?: number;
  media_count?: number;
  biography?: string;
  website?: string;
};

/**
 * OR-B4-061 — Instagram's own sign-in («Business Login»), only for professional accounts and only
 * to read them: `instagram_business_basic` never lets Wapsell publish or read messages.
 *
 * Configuration (env): INSTAGRAM_APP_ID, INSTAGRAM_APP_SECRET and INSTAGRAM_CALLBACK_URL (the
 * page of the web that receives the answer). Without them the API starts and works as always.
 * INSTAGRAM_BASE_URL exists for tests.
 */
@Injectable()
export class InstagramClient {
  private config() {
    const { INSTAGRAM_APP_ID: id, INSTAGRAM_APP_SECRET: secret } = process.env;
    const callback = process.env.INSTAGRAM_CALLBACK_URL;
    return id && secret && callback ? { id, secret, callback } : null;
  }

  isConfigured(): boolean {
    return this.config() !== null;
  }

  private app() {
    const app = this.config();
    if (!app) throw new ServiceUnavailableException('Instagram todavía no está disponible.');
    return app;
  }

  /** Instagram's own screen, where the person accepts. */
  authorizeUrl(state: string): string {
    const app = this.app();
    return `https://www.instagram.com/oauth/authorize?${new URLSearchParams({
      client_id: app.id,
      redirect_uri: app.callback,
      response_type: 'code',
      scope: 'instagram_business_basic',
      state,
    })}`;
  }

  private async call<T>(url: string, step: string, init: RequestInit = {}): Promise<T> {
    const response = await fetch(url, { ...init, signal: AbortSignal.timeout(15_000) });
    let body: unknown;
    try {
      body = parse(await response.text());
    } catch {
      body = {};
    }
    const { error } = body as { error?: { code?: number } };
    if (!response.ok) throw new InstagramError(step, response.status, error?.code);
    // Instagram wraps some answers in a list of one, and its documents show both shapes.
    const { data } = body as { data?: T[] };
    return Array.isArray(data) ? data[0] : (body as T);
  }

  private graph<T>(path: string, params: Record<string, string>): Promise<T> {
    const base = process.env.INSTAGRAM_BASE_URL || 'https://graph.instagram.com';
    return this.call<T>(`${base}${path}?${new URLSearchParams(params)}`, path);
  }

  private async access(path: string, params: Record<string, string>): Promise<InstagramAccess> {
    const answer = await this.graph<{ access_token?: string; expires_in?: number }>(path, params);
    if (!answer?.access_token) throw new Error(`${path} gave no token`);
    const seconds = answer.expires_in || SIXTY_DAYS_S;
    return { token: answer.access_token, venceAt: new Date(Date.now() + seconds * 1000) };
  }

  /** The code Instagram gave, turned into the 60-day permission. */
  async connect(code: string): Promise<InstagramAccess> {
    const app = this.app();
    const base = process.env.INSTAGRAM_BASE_URL || 'https://api.instagram.com';
    const short = await this.call<{ access_token?: string }>(
      `${base}/oauth/access_token`,
      '/oauth/access_token',
      {
        method: 'POST',
        body: new URLSearchParams({
          client_id: app.id,
          client_secret: app.secret,
          grant_type: 'authorization_code',
          redirect_uri: app.callback,
          // Instagram adds «#_» at the end of the address; it is not part of the code.
          code: code.split('#')[0],
        }),
      },
    );
    if (!short?.access_token) throw new Error('/oauth/access_token gave no token');
    return this.access('/access_token', {
      grant_type: 'ig_exchange_token',
      client_secret: app.secret,
      access_token: short.access_token,
    });
  }

  /** 60 more days, for a permission still valid. */
  renew(token: string): Promise<InstagramAccess> {
    return this.access('/refresh_access_token', {
      grant_type: 'ig_refresh_token',
      access_token: token,
    });
  }

  async profile(token: string): Promise<InstagramProfile> {
    const path = `/${VERSION}/me`;
    const read = (fields: string) => this.graph<Me>(path, { fields, access_token: token });
    const me = await read(MORE_FIELDS).catch((error: unknown) => {
      if (error instanceof InstagramError && error.code === UNKNOWN_FIELD) return read(FIELDS);
      throw error;
    });
    const instagramId = me?.user_id ?? me?.id;
    if (!instagramId || !/^[\w.]{1,30}$/.test(me.username ?? '')) {
      throw new Error(`${path} gave no account`);
    }
    const web = me.website?.trim() ?? '';
    return {
      instagramId,
      appUserId: me.id ?? null,
      usuario: me.username as string,
      nombre: text(me.name, 100),
      biografia: text(me.biography, 500),
      // D-CRE-06: like every link of a showcase, https and never a shortener.
      web: isAllowedPortfolioUrl(web) ? web : null,
      tipo: text(me.account_type, 40).toUpperCase(),
      seguidores: count(me.followers_count),
      seguidos: count(me.follows_count),
      publicaciones: count(me.media_count),
      fotoUrl: me.profile_picture_url || null,
    };
  }

  /**
   * Meta's signed notice (`signed_request`) when someone removes Wapsell in Instagram or asks to
   * delete their data: the account it speaks of. 400 if Meta did not sign it.
   */
  signedUser(signedRequest: unknown): string {
    const [signature = '', payload = ''] =
      typeof signedRequest === 'string' ? signedRequest.split('.') : [];
    const expected = createHmac('sha256', this.app().secret).update(payload).digest('base64url');
    if (payload && sameText(signature.replaceAll('=', ''), expected)) {
      const { user_id: user } = parse(Buffer.from(payload, 'base64url').toString('utf8'));
      if (typeof user === 'string' && user) return user;
    }
    throw new BadRequestException('Pedido inválido.');
  }
}
