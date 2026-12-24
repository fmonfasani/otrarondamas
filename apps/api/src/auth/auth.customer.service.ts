import { BadRequestException, Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import bcrypt from 'bcryptjs';
import { createHash, randomBytes } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import { EmailService } from '../email/email.service';
import { DEFAULT_WEB_APP_URL } from './password-reset.service';
import { JwtPayload, DossierStatus } from './auth.types';
import { CustomerRegistrationDto } from './dto/customer-registration.dto';
import { LoginDto } from './dto/login.dto';
import { GoogleProfile } from './google.strategy';
import { assertTakesCustomers } from '../moderation/suspension';

/** 7A — the confirmation link of a store account lasts 3 days, like the buyer's. */
const CONFIRM_TTL_MS = 3 * 24 * 3600 * 1000;
const escapeHtml = (value: string) =>
  value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
/** 7A — the answer to a correct password on an unconfirmed account (the store page matches it). */
export const EMAIL_NOT_CONFIRMED = 'Confirmá tu email: te mandamos un enlace cuando te registraste';
const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

/** Clears a pending sign-up that was never confirmed: its password and its link stop working. */
export const CLAIM_UNCONFIRMED = {
  passwordHash: null,
  emailTokenHash: null,
  emailTokenVenceAt: null,
} as const;

export function confirmStoreEmailHtml(nombre: string, tienda: string, link: string): string {
  return `<div style="font-family:Inter,Arial,sans-serif;max-width:520px;margin:0 auto;color:#141413">
  <h1 style="font-size:22px">¡Hola, ${escapeHtml(nombre.split(' ')[0] || nombre)}!</h1>
  <p>Creaste tu cuenta para comprar en <strong>${escapeHtml(tienda)}</strong>.</p>
  <p>Confirmá tu email con este enlace. Sirve una sola vez y vence en 3 días.</p>
  <p><a href="${escapeHtml(link)}" style="display:inline-block;background:#d97757;color:#141413;padding:12px 20px;border-radius:999px;text-decoration:none;font-weight:600">Confirmar mi email</a></p>
  <p style="font-size:12px;color:#6b6a65">Si no creaste esta cuenta, ignorá este mail.</p>
</div>`;
}

/**
 * RF-17 (docs/spec-login-roles.md): Customer-side authentication.
 * Separate from AuthService (which is exclusive to Usuario) because the
 * data model is different — Cliente has no `empresaId` of its own but
 * inherits the scope via Pedido/CuentaCorriente, has no `permisos` no
 * `rol` (the business attributes of Usuario do not apply to a buyer),
 * and `estadoLegajo` only exists for the wholesaler.
 *
 * The JWT issued here carries `type: 'cliente'` so that guards can
 * tell a Usuario token from a Cliente one (same secret, same Passport
 * strategy — see jwt.strategy.ts).
 */
@Injectable()
export class AuthCustomerService {
  private readonly logger = new Logger(AuthCustomerService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly email?: EmailService,
  ) {}

  /**
   * Public self-registration — only for retail (see
   * CustomerRegistrationDto). It does not allow registering with an email
   * that already exists in `Cliente`; if the email already exists as
   * `Usuario`, it also fails (emails are unique across the whole system
   * at the security level, even if they are separate tables).
   */
  async register(companyId: string, dto: CustomerRegistrationDto, slug?: string) {
    const existing = await this.prisma.cliente.findFirst({
      where: { businessId: companyId, email: { equals: dto.email, mode: 'insensitive' } },
      orderBy: { createdAt: 'asc' },
    });
    // 7A — an account nobody confirmed does not block the email: whoever registers again gets a
    // new link (and the old password stops working). A confirmed one does.
    if (existing?.emailVerificadoAt || (existing && !existing.passwordHash)) {
      throw new BadRequestException(`Ya existe una cuenta con el email ${dto.email}`);
    }

    if (!existing) await assertTakesCustomers(this.prisma, companyId);

    const passwordHash = await bcrypt.hash(dto.password, 10);
    const token = randomBytes(32).toString('base64url');
    const pending = {
      nombre: dto.nombre,
      passwordHash,
      emailTokenHash: hashToken(token),
      emailTokenVenceAt: new Date(Date.now() + CONFIRM_TTL_MS),
    };
    const customer = existing
      ? await this.prisma.cliente.update({
          where: { id: existing.id },
          data: pending,
          include: { Empresa: true },
        })
      : await this.prisma.cliente.create({
          data: {
            ...pending,
            businessId: companyId,
            email: dto.email,
            esMayorista: false,
            // estadoLegajo null para minorista — no aplica (solo mayorista
            // pasa por el flujo de legajo + aprobación del dueño).
          },
          include: { Empresa: true },
        });

    const mailEnviado = await this.sendConfirmation(customer, token, slug);
    return { pendienteConfirmacion: true, email: customer.email, mailEnviado };
  }

  private async sendConfirmation(
    customer: { email: string; nombre: string; Empresa: { nombre: string; slug?: string | null } },
    token: string,
    slug?: string,
  ): Promise<boolean> {
    const storeSlug = slug ?? customer.Empresa.slug;
    if (!this.email || !storeSlug) return false;
    const base = (process.env.WEB_APP_URL || DEFAULT_WEB_APP_URL).replace(/\/+$/, '');
    const link = `${base}/tienda/${encodeURIComponent(storeSlug)}/cuenta/confirmar?token=${encodeURIComponent(token)}`;
    try {
      await this.email.send(
        customer.email,
        `Confirmá tu email para comprar en ${customer.Empresa.nombre}`,
        confirmStoreEmailHtml(customer.nombre, customer.Empresa.nombre, link),
      );
      return true;
    } catch (error) {
      this.logger.warn(`store confirmation email failed: ${(error as Error).message}`);
      return false;
    }
  }

  /** 7A — the link of the confirmation email: confirms the account and signs the customer in. */
  async confirmEmail(companyId: string, token: string) {
    const customer = token
      ? await this.prisma.cliente.findFirst({
          where: { businessId: companyId, emailTokenHash: hashToken(token) },
          include: { Empresa: true },
        })
      : null;
    if (!customer?.emailTokenVenceAt || customer.emailTokenVenceAt.getTime() < Date.now()) {
      throw new BadRequestException('El enlace no es válido o venció. Registrate de nuevo.');
    }
    if (customer.activo === false) throw new UnauthorizedException('Cuenta deshabilitada');
    const confirmed = await this.prisma.cliente.update({
      where: { id: customer.id },
      data: { emailVerificadoAt: new Date(), emailTokenHash: null, emailTokenVenceAt: null },
      include: { Empresa: true },
    });
    return this.issueCustomerSession(confirmed);
  }

  async login(companyId: string, dto: LoginDto) {
    const customer = await this.prisma.cliente.findFirst({
      where: { businessId: companyId, email: dto.email },
      include: { Empresa: true },
    });

    if (!customer || !customer.passwordHash) {
      throw new UnauthorizedException('Credenciales inválidas');
    }

    const passwordValid = await bcrypt.compare(dto.password, customer.passwordHash);
    if (!passwordValid) {
      throw new UnauthorizedException('Credenciales inválidas');
    }
    // 7A — checked after the password, so the answer does not reveal pending accounts.
    if (!customer.emailVerificadoAt) {
      throw new UnauthorizedException(EMAIL_NOT_CONFIRMED);
    }

    return this.issueCustomerSession(customer);
  }

  /**
   * ADR-IDN-007 — «Continuar con Google» in the store of one Business (accounts are pe
   * Business until the global buyer identity, ADR-IDN-001). The account is the Cliente of this
   * Business with the email Google verified: it is reused if it exists and created otherwise.
   * `Cliente.googleId` is globally unique, so it is only recorded when no other store's account
   * holds it; the email is what identifies the person inside each store.
   */
  async loginWithGoogleInBusiness(companyId: string, profile: GoogleProfile) {
    if (profile.emailVerified !== true) {
      throw new UnauthorizedException('Google debe confirmar que el email está verificado');
    }
    const email = profile.email.trim().toLowerCase();
    const holder = await this.prisma.cliente.findUnique({
      where: { googleId: profile.googleId },
      select: { id: true },
    });

    // Store accounts keep the email as it was typed, so the match ignores case.
    let customer = await this.prisma.cliente.findFirst({
      where: { businessId: companyId, email: { equals: email, mode: 'insensitive' } },
      include: { Empresa: true },
      orderBy: { createdAt: 'asc' },
    });
    if (customer) {
      if (customer.activo === false) throw new UnauthorizedException('Cuenta deshabilitada');
      // 7A — Google proves the email: an unconfirmed sign-up with it is claimed (its password,
      // typed by whoever registered it, stops working).
      const claim = customer.emailVerificadoAt
        ? {}
        : { ...CLAIM_UNCONFIRMED, emailVerificadoAt: new Date() };
      const link = !customer.googleId && !holder ? { googleId: profile.googleId } : {};
      if (Object.keys(claim).length || Object.keys(link).length) {
        customer = await this.prisma.cliente.update({
          where: { id: customer.id },
          data: { ...claim, ...link },
          include: { Empresa: true },
        });
      }
    } else {
      await assertTakesCustomers(this.prisma, companyId);
      customer = await this.prisma.cliente.create({
        data: {
          businessId: companyId,
          nombre: profile.nombre,
          email,
          googleId: holder ? null : profile.googleId,
          emailVerificadoAt: new Date(),
          esMayorista: false,
        },
        include: { Empresa: true },
      });
    }
    return this.issueCustomerSession(customer);
  }

  /**
   * Cliente JWT shape — parallel to AuthService.issueSession() fo
   * Usuario. `permisos: []` always (Clientes have no granular permissions
   * of the internal system). `rol` uses 'OWNER' as a typed placeholde
   * (AuthenticatedUser.rol is UserRole, non-nullable); the field
   * `type: 'cliente'` is the real discriminator for the guards.
   */
  issueCustomerSession(customer: {
    id: string;
    nombre: string;
    email: string;
    businessId: string;
    esMayorista: boolean;
    estadoLegajo: DossierStatus | null;
    googleId: string | null;
    Empresa: { nombre: string };
    createdAt: Date;
  }) {
    const dossierStatus: DossierStatus = customer.estadoLegajo ?? 'APROBADO';
    // estadoLegajo null = retail, treated as APROBADO so that
    // ApprovedDossierGuard does not block it (a retail customer has no
    // dossier to approve; the guard only blocks if it is explicitly
    // PENDIENTE).

    const payload: JwtPayload = {
      sub: customer.id,
      email: customer.email,
      nombre: customer.nombre,
      businessId: customer.businessId,
      permisos: [],
      rol: 'OWNER', // placeholder — `type: 'cliente'` es el discriminador real
      estadoLegajo: dossierStatus,
      type: 'cliente',
      esMayorista: customer.esMayorista,
    };

    return {
      accessToken: this.jwtService.sign(payload),
      cliente: {
        id: customer.id,
        nombre: customer.nombre,
        email: customer.email,
        businessId: customer.businessId,
        empresaNombre: customer.Empresa.nombre,
        esMayorista: customer.esMayorista,
        estadoLegajo: dossierStatus,
        metodoLogin: (customer.googleId ? 'google' : 'password') as 'google' | 'password',
        createdAt: customer.createdAt.toISOString(),
      },
    };
  }
}
