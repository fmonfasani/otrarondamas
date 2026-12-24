import {
  type PhotoRowStore,
  ProfilePhotoService,
  photoVersion,
} from '../../profile-photo/profile-photo.service';
import { ensureBuyerPerson } from '../person';
import { createHash, randomBytes } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import bcrypt from 'bcryptjs';
import { PrismaService } from '../../prisma/prisma.service';
import { EmailService } from '../../email/email.service';
import { BusinessContextService } from '../../business-context/business-context.service';
import { AuthCustomerService, CLAIM_UNCONFIRMED } from '../auth.customer.service';
import { DEFAULT_WEB_APP_URL } from '../password-reset.service';
import type { GoogleProfile } from '../google.strategy';
import type { FacebookProfile } from './facebook-login.service';
import { Prisma } from '@prisma/client';
import { anonymizeNetworkPerson } from '../../network-profiles/network-profiles.service';
import { forgetPersonInReports } from '../../moderation/forget-person';
import { assertTakesCustomers, STORE_ON } from '../../moderation/suspension';

/** A buyer is a customer of at most this many stores in one answer. */
const MAX_STORES = 100;
/** The name a business sees on the orders of a customer who deleted their account. */
export const DELETED_CUSTOMER = 'Cliente eliminado';
/** Orders that are over: an account can be deleted only when every order is one of these. */
const CLOSED_ORDER_STATES = [
  'ENTREGADO',
  'PARCIALMENTE_ENTREGADO',
  'CANCELADO',
  'RECHAZADO',
] as const;

/**
 * ADR-IDN-001/008/011 — the universal buyer: one Wapsell account to buy in any business.
 *
 * - Sign-up with email and password; the account works once the email is verified (a
 *   single-use link, 3 days). With Google the email is already verified by Google; with Facebook
 *   a code sent to it proves it the first time (OR-B4-061).
 * - The buyer session is a signed token with `typ: 'comprador'`. JwtStrategy refuses every token
 *   that carries `typ`, so it can never be used as a staff or store-customer session.
 * - Entering a business: the business keeps its own Cliente, linked to the buyer (created if
 *   needed, or an existing account with the same email is linked). The store then works with
 *   its usual customer session.
 */
export const BUYER_SESSION_TTL = '30d';
const VERIFY_TTL_MS = 3 * 24 * 3600 * 1000;
const MAX_SIGNUPS_PER_HOUR = 60;
/** Login por rol: the email link that joins the accounts lasts 30 minutes. */
const LINK_TTL_MS = 30 * 60 * 1000;
/** Login por rol: wrong buyer passwords allowed per work account in 15 minutes. */
const LINK_TRIES = 5;
/** A plausible email without a backtracking-prone regular expression. */
export function isEmail(value: string): boolean {
  const at = value.indexOf('@');
  if (at < 1 || at !== value.lastIndexOf('@') || /\s/.test(value)) return false;
  const domain = value.slice(at + 1);
  const dot = domain.lastIndexOf('.');
  return dot > 0 && dot < domain.length - 1;
}

type BuyerSession = { sub: string; typ: 'comprador' };
/** What an outside sign-in leaves on the account it enters. */
type OutsideIdentity = { googleId: string; fotoUrl: string | null } | { facebookId: string };
type Buyer = { id: string; nombre: string; email: string; foto?: string | null };

const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');
export const escapeHtml = (value: string) =>
  value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');

/** Login por rol — the email that confirms joining the customer account to the work account. */
export function linkEmailHtml(nombre: string, link: string): string {
  return `<div style="font-family:Inter,Arial,sans-serif;max-width:480px;margin:0 auto;color:#1a1a19">
  <h2 style="margin:0 0 12px">Uní tus cuentas de Wapsell</h2>
  <p>Hola ${escapeHtml(nombre)}, pediste usar tu cuenta de trabajo también para comprar.</p>
  <p><a href="${escapeHtml(link)}" style="display:inline-block;background:#d97757;color:#fff;padding:12px 20px;border-radius:10px;text-decoration:none;font-weight:600">Unir mis cuentas</a></p>
  <p style="font-size:12px;color:#6b6a65">El enlace vale 30 minutos. Si no lo pediste, ignorá este mail: nada cambia.</p>
</div>`;
}

/** SSD-IAM-002 C3 — the email that confirms, from the buyer side, joining the work account. */
export function joinEmailHtml(nombre: string, link: string): string {
  return `<div style="font-family:Inter,Arial,sans-serif;max-width:480px;margin:0 auto;color:#1a1a19">
  <h2 style="margin:0 0 12px">Uní tus cuentas de Wapsell</h2>
  <p>Hola ${escapeHtml(nombre)}, pediste unir tu cuenta para comprar con tu cuenta de trabajo.</p>
  <p><a href="${escapeHtml(link)}" style="display:inline-block;background:#d97757;color:#fff;padding:12px 20px;border-radius:10px;text-decoration:none;font-weight:600">Unir mis cuentas</a></p>
  <p style="font-size:12px;color:#6b6a65">Abrilo en el mismo dispositivo donde lo pediste. Vale 30 minutos. Si no lo pediste, ignorá este mail: nada cambia.</p>
</div>`;
}

export function verifyEmailHtml(nombre: string, link: string): string {
  return `<div style="font-family:Inter,Arial,sans-serif;max-width:520px;margin:0 auto;color:#141413">
  <h1 style="font-size:22px">¡Hola, ${escapeHtml(nombre.split(' ')[0] || nombre)}!</h1>
  <p>Ya casi tenés tu cuenta de Wapsell para comprar en los negocios cerca tuyo.</p>
  <p>Confirmá tu email con este enlace. Sirve una sola vez y vence en 3 días.</p>
  <p><a href="${escapeHtml(link)}" style="display:inline-block;background:#d97757;color:#141413;padding:12px 20px;border-radius:999px;text-decoration:none;font-weight:600">Confirmar mi email</a></p>
  <p style="font-size:12px;color:#6b6a65">Si no creaste una cuenta en Wapsell, ignorá este mail.</p>
</div>`;
}

@Injectable()
export class CompradorService {
  private readonly logger = new Logger(CompradorService.name);
  private recent: number[] = [];

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly email: EmailService,
    private readonly businessContext: BusinessContextService,
    private readonly customers: AuthCustomerService,
    private readonly photos: ProfilePhotoService,
  ) {}

  /** The photo columns of a buyer, for the profile photo service (Owner, 2026-12-11). */
  private photoRows(compradorId: string): PhotoRowStore {
    const select = { fotoKey: true, fotoPropia: true, fotoOrigenUrl: true } as const;
    return {
      owner: { kind: 'comprador', id: compradorId },
      read: () => this.prisma.comprador.findUnique({ where: { id: compradorId }, select }),
      save: async (data) => {
        await this.prisma.comprador.update({ where: { id: compradorId }, data });
      },
    };
  }

  /** Profile photo of the session's buyer: the stored copy. */
  async photoFile(token: string) {
    const buyer = await this.fromSession(token);
    return this.photos.file((await this.photoRows(buyer.id).read())?.fotoKey);
  }

  /** The buyer's own photo (JPG, PNG or WebP, up to 5 MB); Google won't replace it. */
  async uploadPhoto(token: string, file: { buffer: Buffer; size: number } | undefined) {
    const buyer = await this.fromSession(token);
    return this.photos.upload(this.photoRows(buyer.id), file);
  }

  /** Removes the buyer's photo: initials are shown, and Google won't put one back. */
  async removePhoto(token: string) {
    const buyer = await this.fromSession(token);
    return this.photos.remove(this.photoRows(buyer.id));
  }

  private linkTries = new Map<string, number[]>();

  /** Login por rol: at most 5 wrong buyer passwords per work account every 15 minutes. */
  private linkThrottle(userId: string, now = Date.now()) {
    const recent = (this.linkTries.get(userId) ?? []).filter((t) => now - t < 15 * 60_000);
    if (recent.length >= LINK_TRIES) {
      throw new HttpException(
        'Probaste muchas veces. Esperá unos minutos o pedí el enlace por mail.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    recent.push(now);
    this.linkTries.set(userId, recent);
  }

  /** The person behind a work (staff) session: their global User. Never a store customer. */
  private async workPerson(auth: { id: string; type?: string }) {
    if (auth.type && auth.type !== 'usuario') {
      throw new ForbiddenException('Solo con tu cuenta de trabajo.');
    }
    const user = await this.prisma.user.findUnique({
      where: { usuarioId: auth.id },
      select: { id: true, email: true, nombre: true },
    });
    // A session from before the person was removed from the team opens nothing either.
    const active = await this.prisma.usuario.count({ where: { id: auth.id, activo: true } });
    if (!user || !active) throw new ForbiddenException('Solo con tu cuenta de trabajo.');
    return { ...user, email: user.email.trim().toLowerCase() };
  }

  /**
   * Login por rol (Owner, 2026-11-26) — how the work account stands with a customer account:
   * joined, one with the same email to confirm (with its password, or by email when it has
   * none), or none yet (one click creates it).
   */
  async linkStatus(auth: { id: string; type?: string }) {
    const person = await this.workPerson(auth);
    const joined = await this.prisma.comprador.findUnique({ where: { userId: person.id } });
    if (joined?.activo) return { estado: 'unida' as const, email: joined.email };
    const same = await this.prisma.comprador.findUnique({ where: { email: person.email } });
    if (same?.activo && same.emailVerificadoAt && !same.userId) {
      return {
        estado: 'por-confirmar' as const,
        email: same.email,
        tieneClave: Boolean(same.passwordHash),
      };
    }
    if (same?.userId && same.userId !== person.id) {
      return { estado: 'ocupada' as const, email: same.email };
    }
    return { estado: 'sin-cuenta' as const, email: person.email };
  }

  /** Joined already: a buyer session for the same person («Comprar en Wapsell»). */
  async enterAsBuyer(auth: { id: string; type?: string }) {
    const person = await this.workPerson(auth);
    const joined = await this.prisma.comprador.findUnique({ where: { userId: person.id } });
    if (!joined?.activo || !joined.emailVerificadoAt) {
      throw new ConflictException('Primero uní tu cuenta de cliente.');
    }
    return this.session(joined);
  }

  /** Joins with the customer account's password (same email), once. */
  async linkWithPassword(auth: { id: string; type?: string }, password: string) {
    const person = await this.workPerson(auth);
    this.linkThrottle(person.id);
    const buyer = await this.prisma.comprador.findUnique({ where: { email: person.email } });
    const ok =
      buyer?.activo &&
      buyer.emailVerificadoAt &&
      buyer.passwordHash &&
      !buyer.userId &&
      (await bcrypt.compare(password, buyer.passwordHash));
    if (!buyer || !ok)
      throw new UnauthorizedException('La contraseña de tu cuenta de cliente no es correcta.');
    const joined = await this.prisma.comprador.update({
      where: { id: buyer.id },
      data: { userId: person.id },
    });
    this.linkTries.delete(person.id);
    return this.session(joined);
  }

  /**
   * No customer account with this email: one is created and joined. The email is already proven
   * by the work account (its password was set from an emailed link, or Google verified it).
   */
  async linkCreate(auth: { id: string; type?: string }, now = new Date()) {
    const person = await this.workPerson(auth);
    const same = await this.prisma.comprador.findUnique({ where: { email: person.email } });
    if (same?.emailVerificadoAt) {
      throw new ConflictException(
        'Ya tenés una cuenta de cliente con ese mail: confirmala para unirlas.',
      );
    }
    const joined = same
      ? // An unverified sign-up with this email: the proven owner of the email keeps it.
        await this.prisma.comprador.update({
          where: { id: same.id },
          data: {
            userId: person.id,
            emailVerificadoAt: now,
            passwordHash: null,
            nombre: person.nombre,
          },
        })
      : await this.prisma.comprador.create({
          data: {
            email: person.email,
            nombre: person.nombre,
            emailVerificadoAt: now,
            userId: person.id,
          },
        });
    return this.session(joined);
  }

  /** The customer account has no password (Google): the confirmation goes by email. */
  async linkByEmail(auth: { id: string; type?: string }, now = new Date()) {
    const person = await this.workPerson(auth);
    const buyer = await this.prisma.comprador.findUnique({ where: { email: person.email } });
    if (!buyer?.activo || !buyer.emailVerificadoAt || buyer.userId) {
      throw new ConflictException('No hay una cuenta de cliente para unir.');
    }
    this.linkThrottle(person.id);
    const token = randomBytes(32).toString('base64url');
    await this.prisma.$transaction([
      this.prisma.compradorToken.updateMany({
        where: { compradorId: buyer.id, tipo: 'UNIR_CUENTA', usedAt: null },
        data: { usedAt: now },
      }),
      this.prisma.compradorToken.create({
        data: {
          compradorId: buyer.id,
          tipo: 'UNIR_CUENTA',
          tokenHash: hashToken(token),
          expiresAt: new Date(now.getTime() + LINK_TTL_MS),
        },
      }),
    ]);
    const base = (process.env.WEB_APP_URL || DEFAULT_WEB_APP_URL).replace(/\/+$/, '');
    const sent = await this.email.send(
      buyer.email,
      'Uní tus cuentas de Wapsell',
      linkEmailHtml(buyer.nombre, `${base}/entrar/unir?token=${encodeURIComponent(token)}`),
    );
    return { email: buyer.email, mailEnviado: sent };
  }

  /**
   * The emailed link, opened with the work session: both proofs (the work account and the
   * email inbox) belong to the same person, so the accounts join.
   */
  async linkWithToken(auth: { id: string; type?: string }, token: string, now = new Date()) {
    const person = await this.workPerson(auth);
    const record = await this.prisma.compradorToken.findUnique({
      where: { tokenHash: hashToken(token) },
      select: { id: true, tipo: true, usedAt: true, expiresAt: true, Comprador: true },
    });
    if (
      record?.tipo !== 'UNIR_CUENTA' ||
      record.usedAt ||
      record.expiresAt < now ||
      !record.Comprador.activo ||
      record.Comprador.userId ||
      record.Comprador.email.toLowerCase() !== person.email
    ) {
      throw new UnauthorizedException(
        'El enlace venció, ya se usó o es de otra cuenta. Pedí uno nuevo.',
      );
    }
    const joined = await this.prisma.$transaction(async (tx) => {
      await tx.compradorToken.update({ where: { id: record.id }, data: { usedAt: now } });
      return tx.comprador.update({
        where: { id: record.Comprador.id },
        data: { userId: person.id },
      });
    });
    return this.session(joined);
  }

  /**
   * SSD-IAM-002 C3 — the buyer side of «Login por rol»: a buyer whose email is also a work
   * account's confirms, from the buyer session, that both are theirs. Only a work account that
   * proved the email itself qualifies (its password was created from an emailed link, or Google
   * verified it): a business registered with someone else's email never proved it, and joining
   * it would hand the buyer account to whoever registered it. An account removed from its team
   * (OR-B4-060) opens nothing any more, so its password is not asked for: the inbox proves it.
   */
  private async buyerAndWork(token: string) {
    const session = await this.fromSession(token);
    const buyer = await this.prisma.comprador.findUniqueOrThrow({
      where: { id: session.id },
      select: { id: true, nombre: true, email: true, userId: true },
    });
    const user = buyer.userId
      ? null
      : await this.prisma.user.findFirst({
          where: {
            email: { equals: buyer.email.trim(), mode: 'insensitive' },
            usuarioId: { not: null },
          },
          select: { id: true, usuarioId: true, Comprador: { select: { id: true } } },
        });
    const usuario = user?.usuarioId
      ? await this.prisma.usuario.findUnique({
          where: { id: user.usuarioId },
          select: { activo: true, passwordHash: true, googleId: true },
        })
      : null;
    const proven = Boolean(usuario?.passwordHash || usuario?.googleId);
    const work =
      user && !user.Comprador && proven
        ? { userId: user.id, passwordHash: usuario?.activo ? usuario.passwordHash : null }
        : null;
    return { buyer, work };
  }

  /** How the buyer stands: joined, a work account to confirm (and how), or nothing to join. */
  async joinStatus(token: string) {
    const { buyer, work } = await this.buyerAndWork(token);
    if (buyer.userId) return { estado: 'unida' as const };
    if (!work) return { estado: 'nada' as const };
    return {
      estado: 'por-confirmar' as const,
      metodo: work.passwordHash ? ('clave' as const) : ('mail' as const),
    };
  }

  /** Fixes the person once: only while the buyer is still unjoined. */
  private async joinBuyer(compradorId: string, userId: string) {
    try {
      const { count } = await this.prisma.comprador.updateMany({
        where: { id: compradorId, userId: null },
        data: { userId },
      });
      if (count !== 1) throw new ConflictException('Tu cuenta ya está unida.');
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('Esa cuenta de trabajo ya está unida a otra.');
      }
      throw error;
    }
    return { estado: 'unida' as const };
  }

  /** Joins with the work account's password (the one used to enter the panel). */
  async joinWithWorkPassword(token: string, password: string) {
    const { buyer, work } = await this.buyerAndWork(token);
    if (!work?.passwordHash) {
      throw new ConflictException('No hay una cuenta de trabajo para unir.');
    }
    this.linkThrottle(`comprador:${buyer.id}`);
    if (!(await bcrypt.compare(password, work.passwordHash))) {
      throw new UnauthorizedException('La contraseña de tu cuenta de trabajo no es correcta.');
    }
    this.linkTries.delete(`comprador:${buyer.id}`);
    return this.joinBuyer(buyer.id, work.userId);
  }

  /** The work account has no password to ask for (Google only, or removed): a fresh link proves it. */
  async joinByEmail(token: string, now = new Date()) {
    const { buyer, work } = await this.buyerAndWork(token);
    if (!work || work.passwordHash) {
      throw new ConflictException('No hay una cuenta de trabajo para unir por mail.');
    }
    this.linkThrottle(`comprador:${buyer.id}`);
    const link = randomBytes(32).toString('base64url');
    await this.prisma.$transaction([
      this.prisma.compradorToken.updateMany({
        where: { compradorId: buyer.id, tipo: 'UNIR_CUENTA', usedAt: null },
        data: { usedAt: now },
      }),
      this.prisma.compradorToken.create({
        data: {
          compradorId: buyer.id,
          tipo: 'UNIR_CUENTA',
          tokenHash: hashToken(link),
          expiresAt: new Date(now.getTime() + LINK_TTL_MS),
        },
      }),
    ]);
    const base = (process.env.WEB_APP_URL || DEFAULT_WEB_APP_URL).replace(/\/+$/, '');
    const sent = await this.email.send(
      buyer.email,
      'Uní tus cuentas de Wapsell',
      joinEmailHtml(buyer.nombre, `${base}/cuenta/unir?token=${encodeURIComponent(link)}`),
    );
    return { email: buyer.email, mailEnviado: sent };
  }

  /** The emailed link, opened with the same buyer session that asked for it. */
  async joinWithToken(token: string, link: string, now = new Date()) {
    const { buyer, work } = await this.buyerAndWork(token);
    const record = await this.prisma.compradorToken.findUnique({
      where: { tokenHash: hashToken(link) },
      select: { id: true, tipo: true, usedAt: true, expiresAt: true, compradorId: true },
    });
    if (
      record?.tipo !== 'UNIR_CUENTA' ||
      record.usedAt ||
      record.expiresAt < now ||
      record.compradorId !== buyer.id ||
      !work ||
      work.passwordHash
    ) {
      throw new UnauthorizedException(
        'El enlace venció, ya se usó o es de otra cuenta. Pedí uno nuevo.',
      );
    }
    const used = await this.prisma.compradorToken.updateMany({
      where: { id: record.id, usedAt: null },
      data: { usedAt: now },
    });
    if (used.count !== 1) {
      throw new UnauthorizedException('El enlace ya se usó. Pedí uno nuevo.');
    }
    return this.joinBuyer(buyer.id, work.userId);
  }

  private throttle(now = Date.now()) {
    this.recent = this.recent.filter((t) => now - t < 3_600_000);
    if (this.recent.length >= MAX_SIGNUPS_PER_HOUR) {
      throw new HttpException(
        'Hay muchos registros en este momento. Probá en un rato.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    this.recent.push(now);
  }

  /**
   * SSD-IAM-002: a buyer whose email is proven (verified link, password sign-in of a verified
   * account, or Google) gets their one User now, unless that email is already someone's User.
   * Never blocks the sign-in: if it fails, the buyer enters as before and it is tried next time.
   */
  private async signIn(buyer: Buyer & { userId: string | null }) {
    try {
      await ensureBuyerPerson(this.prisma, buyer);
    } catch (error) {
      this.logger.error(
        `Buyer person could not be created (comprador ${buyer.id}): ${String(error)}`,
      );
    }
    return this.session(buyer);
  }

  private session(buyer: Buyer) {
    return this.jwt
      .signAsync({ sub: buyer.id, typ: 'comprador' } satisfies BuyerSession, {
        expiresIn: BUYER_SESSION_TTL,
      })
      .then((accessToken) => ({
        accessToken,
        comprador: { id: buyer.id, nombre: buyer.nombre, email: buyer.email },
      }));
  }

  /**
   * SSD-PRF-001 — the person (`User.id`) behind a buyer session, for the person-level modules of
   * Wapsell Red. A buyer not yet joined to their person gets 409 IDENTIDAD_SIN_UNIR (SSD-IAM-002).
   */
  async personOf(token: string): Promise<string> {
    const session = await this.fromSession(token);
    const buyer = await this.prisma.comprador.findUniqueOrThrow({
      where: { id: session.id },
      select: { userId: true },
    });
    if (!buyer.userId) {
      throw new ConflictException({
        code: 'IDENTIDAD_SIN_UNIR',
        message: 'Confirmá que esta cuenta es tuya para usar tu perfil.',
      });
    }
    return buyer.userId;
  }

  /** The active buyer behind a buyer session token, or 401. */
  async fromSession(token: string): Promise<Buyer> {
    let payload: BuyerSession;
    try {
      payload = await this.jwt.verifyAsync<BuyerSession>(token);
    } catch {
      throw new UnauthorizedException('Tu sesión venció. Ingresá de nuevo.');
    }
    if (payload.typ !== 'comprador' || !payload.sub)
      throw new UnauthorizedException('Sesión inválida.');
    const buyer = await this.prisma.comprador.findUnique({
      where: { id: payload.sub },
      select: {
        id: true,
        nombre: true,
        email: true,
        activo: true,
        emailVerificadoAt: true,
        fotoKey: true,
      },
    });
    if (!buyer?.activo || !buyer.emailVerificadoAt)
      throw new UnauthorizedException('Sesión inválida.');
    return {
      id: buyer.id,
      nombre: buyer.nombre,
      email: buyer.email,
      foto: photoVersion(buyer.fotoKey),
    };
  }

  private async sendVerification(buyer: Buyer, now = new Date()) {
    const token = randomBytes(32).toString('base64url');
    await this.prisma.$transaction([
      this.prisma.compradorToken.updateMany({
        where: { compradorId: buyer.id, tipo: 'VERIFICAR_EMAIL', usedAt: null },
        data: { usedAt: now },
      }),
      this.prisma.compradorToken.create({
        data: {
          compradorId: buyer.id,
          tipo: 'VERIFICAR_EMAIL',
          tokenHash: hashToken(token),
          expiresAt: new Date(now.getTime() + VERIFY_TTL_MS),
        },
      }),
    ]);
    const base = (process.env.WEB_APP_URL || DEFAULT_WEB_APP_URL).replace(/\/+$/, '');
    const link = `${base}/registro/verificar?token=${encodeURIComponent(token)}`;
    const sent = await this.email.send(
      buyer.email,
      'Confirmá tu email para comprar en Wapsell',
      verifyEmailHtml(buyer.nombre, link),
    );
    if (!sent) this.logger.error(`Verification email could not be sent (comprador ${buyer.id})`);
    return sent;
  }

  /** Sign-up with email. Nothing tells whether the email belonged to someone (same answer). */
  async register(input: { nombre: string; email: string; password: string }) {
    this.throttle();
    const nombre = input.nombre.trim();
    const email = input.email.trim().toLowerCase();
    if (nombre.length < 2) throw new BadRequestException('Escribí tu nombre.');
    if (!isEmail(email)) throw new BadRequestException('Revisá el email.');
    if (input.password.length < 8)
      throw new BadRequestException('La contraseña tiene que tener al menos 8 caracteres.');

    const existing = await this.prisma.comprador.findUnique({ where: { email } });
    if (existing?.emailVerificadoAt) {
      // Same answer as before, but pointing to the way that account actually signs in.
      if (!existing.passwordHash && existing.googleId)
        throw new ConflictException(
          'Ya tenés una cuenta con ese email, creada con Google. Entrá con «Ingresar con Google».',
        );
      if (!existing.passwordHash && existing.facebookId)
        throw new ConflictException(
          'Ya tenés una cuenta con ese email, creada con Facebook. Entrá con «Continuar con Facebook».',
        );
      throw new ConflictException(
        'Ya tenés una cuenta con ese email. Ingresá o usá «Olvidé mi contraseña».',
      );
    }
    const passwordHash = await bcrypt.hash(input.password, 10);
    // An unverified account can be claimed again: whoever proves the email keeps it.
    const buyer = existing
      ? await this.prisma.comprador.update({
          where: { id: existing.id },
          data: { nombre, passwordHash },
        })
      : await this.prisma.comprador.create({ data: { nombre, email, passwordHash } });
    const sent = await this.sendVerification(buyer);
    return { email, mailEnviado: sent };
  }

  /** The link of the verification email: confirms the email and opens a session. */
  async verify(token: string, now = new Date()) {
    const record = await this.prisma.compradorToken.findUnique({
      where: { tokenHash: hashToken(token) },
      select: { id: true, tipo: true, usedAt: true, expiresAt: true, Comprador: true },
    });
    if (
      record?.tipo !== 'VERIFICAR_EMAIL' ||
      record.usedAt ||
      record.expiresAt < now ||
      !record.Comprador.activo
    ) {
      throw new UnauthorizedException(
        'El enlace venció o ya se usó. Pedí uno nuevo registrándote otra vez.',
      );
    }
    const buyer = await this.prisma.$transaction(async (tx) => {
      await tx.compradorToken.update({ where: { id: record.id }, data: { usedAt: now } });
      return tx.comprador.update({
        where: { id: record.Comprador.id },
        data: { emailVerificadoAt: record.Comprador.emailVerificadoAt ?? now },
      });
    });
    return this.signIn(buyer);
  }

  /** Email and password of a verified buyer. Same message for every failure. */
  async login(emailRaw: string, password: string) {
    const email = emailRaw.trim().toLowerCase();
    const buyer = await this.prisma.comprador.findUnique({ where: { email } });
    const ok =
      buyer?.activo &&
      buyer.passwordHash &&
      buyer.emailVerificadoAt &&
      (await bcrypt.compare(password, buyer.passwordHash));
    if (!buyer || !ok)
      throw new UnauthorizedException('El email o la contraseña no son correctos.');
    return this.signIn(buyer);
  }

  /**
   * The account of an email proven outside (by Google, or by the code of the first time with
   * Facebook): the one that has that email, now joined to that identity, or a new one.
   */
  private async enterByEmail(email: string, nombre: string, identity: OutsideIdentity) {
    const existing = await this.prisma.comprador.findUnique({ where: { email } });
    if (existing && !existing.activo) throw new UnauthorizedException('Cuenta deshabilitada');
    const now = new Date();
    return existing
      ? this.claim(existing, identity, now)
      : this.prisma.comprador.create({
          data: {
            email,
            nombre: nombre || email.split('@')[0],
            ...identity,
            emailVerificadoAt: now,
          },
        });
  }

  /**
   * An account whose email was never verified may have been started by someone else with this
   * email (pre-hijack): its password and pending links are dropped, so only the email's real
   * owner gets in. A verified account keeps its password.
   */
  private async claim(
    existing: { id: string; emailVerificadoAt: Date | null },
    identity: OutsideIdentity,
    now: Date,
  ) {
    const unverified = !existing.emailVerificadoAt;
    return this.prisma.$transaction(async (tx) => {
      if (unverified) {
        await tx.compradorToken.updateMany({
          where: { compradorId: existing.id, usedAt: null },
          data: { usedAt: now },
        });
      }
      return tx.comprador.update({
        where: { id: existing.id },
        data: {
          ...identity,
          emailVerificadoAt: existing.emailVerificadoAt ?? now,
          ...(unverified ? { passwordHash: null } : {}),
        },
      });
    });
  }

  /** Google: the email is verified by Google; the account is found by Google id or email, or created. */
  async loginWithGoogle(profile: GoogleProfile) {
    if (profile.emailVerified !== true)
      throw new UnauthorizedException('Google debe confirmar que el email está verificado');
    const byGoogle = await this.prisma.comprador.findUnique({
      where: { googleId: profile.googleId },
    });
    if (byGoogle) {
      if (!byGoogle.activo) throw new UnauthorizedException('Cuenta deshabilitada');
      void this.photos.syncFromGoogle(this.photoRows(byGoogle.id), profile.fotoUrl);
      return this.signIn(byGoogle);
    }
    const buyer = await this.enterByEmail(profile.email.trim().toLowerCase(), profile.nombre, {
      googleId: profile.googleId,
      fotoUrl: profile.fotoUrl,
    });
    // Profile photo (Owner, 2026-12-11): a copy of the Google photo, in the background.
    void this.photos.syncFromGoogle(this.photoRows(buyer.id), profile.fotoUrl);
    return this.signIn(buyer);
  }

  /** Facebook already joined to an account: signs in directly. Null the first time (OR-B4-061). */
  async loginWithFacebook(profile: FacebookProfile) {
    const buyer = await this.prisma.comprador.findUnique({
      where: { facebookId: profile.facebookId },
    });
    if (!buyer) return null;
    if (!buyer.activo) throw new UnauthorizedException('Cuenta deshabilitada');
    void this.photos.fillFromFacebook(this.photoRows(buyer.id), profile.fotoUrl);
    return this.signIn(buyer);
  }

  /** The first time with Facebook, once the code sent to `email` proved it is theirs. */
  async joinFacebook(profile: FacebookProfile, email: string) {
    try {
      const buyer = await this.enterByEmail(email, profile.nombre, {
        facebookId: profile.facebookId,
      });
      void this.photos.fillFromFacebook(this.photoRows(buyer.id), profile.fotoUrl);
      return await this.signIn(buyer);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        // Joined meanwhile from another tab: starting again signs in directly.
        throw new ConflictException('Tu Facebook ya está unido a una cuenta. Volvé a entrar.');
      }
      throw error;
    }
  }

  /** Businesses on Wapsell, for «comprá en tu negocio más cercano». Only public store data. */
  async businesses() {
    const rows = await this.prisma.empresa.findMany({
      where: { interno: false, ...STORE_ON },
      select: { nombre: true, slug: true, configuracion: true },
      orderBy: { nombre: 'asc' },
      take: 200,
    });
    return rows.map((row) => {
      const perfil =
        ((row.configuracion ?? {}) as { perfil?: Record<string, unknown> }).perfil ?? {};
      const text = (k: string) => (typeof perfil[k] === 'string' ? (perfil[k] as string) : null);
      return {
        nombre: row.nombre,
        slug: row.slug,
        ciudad: text('ciudad'),
        provincia: text('provincia'),
        rubro: text('subrubro') ?? text('rubro'),
      };
    });
  }

  /**
   * OR-B4-063 — the stores where the buyer already is a customer, each with the cart they left there
   * (quantities in base units, with the units of each pack).
   */
  async storeAccounts(compradorId: string) {
    const rows = await this.prisma.cliente.findMany({
      where: { compradorId, activo: true, Empresa: { interno: false } },
      select: {
        id: true,
        businessId: true,
        esMayorista: true,
        Empresa: { select: { slug: true } },
        Cart: {
          select: {
            CartItem: {
              select: { productoId: true, presentacionId: true, cantidad: true, factor: true },
              orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
            },
          },
        },
      },
      take: MAX_STORES,
    });
    return rows.map((row) => ({
      clienteId: row.id,
      businessId: row.businessId,
      slug: row.Empresa.slug,
      esMayorista: row.esMayorista,
      carrito: row.Cart.flatMap((cart) => cart.CartItem),
    }));
  }

  /**
   * Enter one business with the buyer account: that business's Cliente for this buyer — already
   * linked, or an account of that store with the same email (linked now), or a new one.
   * `onlyIfCustomer` (OR-B4-063) is for merely visiting the store: it opens the account they already
   * have there and never gives the business their name and email for the first time.
   */
  async enterBusiness(token: string, businessSlug: string, onlyIfCustomer = false) {
    const buyer = await this.fromSession(token);
    const { businessId } = await this.businessContext.resolveForAnonymous(businessSlug);
    let cliente = await this.prisma.cliente.findFirst({
      where: { businessId: businessId, compradorId: buyer.id },
      include: { Empresa: true },
    });
    if (!cliente && onlyIfCustomer)
      throw new NotFoundException('Todavía no compraste en este negocio.');
    if (!cliente) {
      const sameEmail = await this.prisma.cliente.findFirst({
        where: {
          businessId: businessId,
          compradorId: null,
          email: { equals: buyer.email, mode: 'insensitive' },
        },
        include: { Empresa: true },
        orderBy: { createdAt: 'asc' },
      });
      if (!sameEmail) await assertTakesCustomers(this.prisma, businessId);
      cliente = sameEmail
        ? await this.prisma.cliente.update({
            where: { id: sameEmail.id },
            // 7A — the buyer's email is confirmed: an unconfirmed sign-up with it is claimed.
            data: sameEmail.emailVerificadoAt
              ? { compradorId: buyer.id }
              : { compradorId: buyer.id, ...CLAIM_UNCONFIRMED, emailVerificadoAt: new Date() },
            include: { Empresa: true },
          })
        : await this.prisma.cliente.create({
            data: {
              businessId: businessId,
              nombre: buyer.nombre,
              email: buyer.email,
              compradorId: buyer.id,
              emailVerificadoAt: new Date(),
              esMayorista: false,
            },
            include: { Empresa: true },
          });
    }
    if (cliente.activo === false)
      throw new UnauthorizedException('Tu cuenta en este negocio está deshabilitada.');
    return this.customers.issueCustomerSession(cliente);
  }

  /**
   * Google Play account deletion (Owner, 2026-12-08: anonymize). The buyer account goes away;
   * each business keeps its orders and sales under «Cliente eliminado», so its cash and numbers
   * do not change. Gone: name, email, phone, addresses, delivery points, chats and logins, and
   * what they showed and wrote as a creator, with the Instagram they connected (OR-B4-061), and
   * what they wrote in the reports they sent (OR-B4-065).
   * Kept: the fiscal data of the business's customer (CUIT, razón social, IVA), which issued
   * invoices may need. Refused while an order is still open, so no delivery loses its address.
   */
  async deleteAccount(token: string, input: { confirmacion: string; password?: string }) {
    const buyer = await this.fromSession(token);
    if (input.confirmacion !== 'ELIMINAR')
      throw new BadRequestException('Escribí ELIMINAR para confirmar.');
    const account = await this.prisma.comprador.findUniqueOrThrow({
      where: { id: buyer.id },
      select: { passwordHash: true, userId: true, fotoKey: true },
    });
    if (
      account.passwordHash &&
      !(input.password && (await bcrypt.compare(input.password, account.passwordHash)))
    )
      throw new UnauthorizedException('La contraseña no es correcta.');

    const clientes = await this.prisma.cliente.findMany({
      where: { compradorId: buyer.id },
      select: { id: true, businessId: true },
    });
    const clienteIds = clientes.map((c) => c.id);
    const open = await this.prisma.pedido.count({
      where: { clienteId: { in: clienteIds }, estado: { notIn: [...CLOSED_ORDER_STATES] } },
    });
    if (open > 0)
      throw new ConflictException(
        'Tenés pedidos en curso. Cuando terminen (o los canceles) vas a poder borrar tu cuenta.',
      );

    const now = new Date();
    const mine = { clienteId: { in: clienteIds } };
    // A creator writes as their person (`User`), not as a customer of the business.
    const persons = account.userId ? [account.userId] : [];
    const written = {
      OR: [{ authorCustomerId: { in: clienteIds } }, { authorExternalUserId: { in: persons } }],
    };
    const instagram = await this.prisma.creatorInstagram.findFirst({
      where: { userId: { in: persons } },
      select: { fotoKey: true },
    });
    await this.prisma.$transaction(async (tx) => {
      const ids = (await tx.message.findMany({ where: written, select: { id: true } })).map(
        (m) => m.id,
      );
      await tx.attachment.updateMany({
        where: { messageId: { in: ids }, deletedAt: null },
        data: { deletedAt: now, filename: 'eliminado', metadata: Prisma.DbNull },
      });
      await tx.message.updateMany({
        where: written,
        data: { content: null, deletedAt: now },
      });
      const noPlace = {
        direccionEntrega: null,
        indicacionesEntrega: null,
        latEntrega: null,
        lngEntrega: null,
      };
      await tx.pedido.updateMany({ where: mine, data: noPlace });
      await tx.checkoutPedido.updateMany({ where: mine, data: noPlace });
      await tx.pushSubscription.deleteMany({ where: { customerId: { in: clienteIds } } });
      await tx.scheduledMessage.deleteMany({ where: written });
      await tx.pollVote.deleteMany({
        where: {
          OR: [{ voterCustomerId: { in: clienteIds } }, { voterExternalUserId: { in: persons } }],
        },
      });
      await tx.phoneNumber.deleteMany({ where: mine });
      await tx.emailPreference.deleteMany({ where: mine });
      await tx.legajo.updateMany({
        where: mine,
        data: { telefono: null, direccion: null, identidadNombre: null },
      });
      await tx.cliente.updateMany({
        where: { id: { in: clienteIds } },
        data: {
          nombre: DELETED_CUSTOMER,
          email: null,
          telefono: null,
          direccion: null,
          googleId: null,
          passwordHash: null,
          activo: false,
          compradorId: null,
          suspendidoAt: null,
          suspensionMotivo: null,
        },
      });
      await tx.compradorDireccion.deleteMany({ where: { compradorId: buyer.id } });
      await tx.compradorFavorito.deleteMany({ where: { compradorId: buyer.id } });
      // Their blocks as a buyer go with the account; these are of an old account of one store.
      await tx.tiendaBloqueada.deleteMany({ where: { clienteId: { in: clienteIds } } });
      // OR-B4-067: nor is anyone left to stay blocked by a business.
      await tx.personaBloqueada.deleteMany({
        where: { OR: [{ clienteId: { in: clienteIds } }, { personaId: { in: persons } }] },
      });
      await forgetPersonInReports(tx, { compradorId: buyer.id, clienteIds, persons }, now);
      await tx.comprador.delete({ where: { id: buyer.id } });
      // SSD-IAM-002 BR-IAM2-009: their person-only User goes too. A User that works in a
      // Business stays (it is their staff account, with its own deletion rules).
      if (account.userId) {
        // SSD-PRF-001 BR-PRF-008: the network profile is anonymized, never deleted (its alias is
        // reserved 90 days). A person-only User with a profile stays as an empty, anonymous anchor.
        const hadProfile = await anonymizeNetworkPerson(tx, account.userId, now);
        const personOnly = { id: account.userId, usuarioId: null, Membership: { none: {} } };
        if (hadProfile) {
          await tx.user.updateMany({
            where: personOnly,
            data: {
              email: `borrado+${account.userId}@wapsell.invalid`,
              nombre: DELETED_CUSTOMER,
              passwordHash: null,
              googleId: null,
              fotoUrl: null,
              fotoKey: null,
              fotoOrigenUrl: null,
            },
          });
        } else {
          await tx.user.deleteMany({ where: personOnly });
        }
      }
    });
    for (const key of [account.fotoKey, instagram?.fotoKey ?? null]) {
      await this.photos
        .removeFile(key)
        .catch((error: Error) =>
          this.logger.error(`Deleted buyer's photo stays: ${error.message}`),
        );
    }
    this.logger.log(`Buyer account deleted (${clientes.length} business customers anonymized)`);
    return { eliminada: true };
  }
}
