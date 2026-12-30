import { AccountService } from './account.service';
import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../prisma/prisma.service';
import { SLUG_PATTERN, createBusinessWithOwner } from '../platform-admin/create-business';
import { recordAudit } from '../auditoria/audit-catalog';
import { PasswordResetService } from './password-reset.service';
import { MfaService } from './mfa/mfa.service';
import { MfaPolicyService } from './mfa/mfa-policy.service';
import { AuthService } from './auth.service';
import type { GoogleProfile } from './google.strategy';
import { Prisma } from '@prisma/client';
import { emailHasStaffUser } from './person';
import { BusinessProfile, PROVINCIAS, RUBROS, normalizeCuit } from './signup-catalog';

const SIGNUP_TICKET_TTL = '30m';
/** Sign-ups arrive through the web server (no visitor IP here): a platform-wide cap. */
const MAX_PER_HOUR = 20;

type SignupTicket = {
  typ: 'signup-google';
  googleId: string;
  email: string;
  nombre: string;
  fotoUrl: string | null;
};

/** What «Vendé en Wapsell» sends about the business (ADR-IDN-008). All optional for old clients. */
export type ProfileInput = {
  apellido?: string;
  cuit?: string;
  direccion?: string;
  ciudad?: string;
  provincia?: string;
  codigoPostal?: string;
  rubro?: string;
  subrubro?: string;
};

const POSTAL_CODE = /^[A-Za-z]?\d{4}[A-Za-z]{0,3}$/;

/**
 * Validates the business profile. Nothing sent → null (the older one-step form). Anything sent →
 * the whole address and the type are required; the CUIT stays optional (ADR-IDN-004) but, when
 * typed, must have a valid check digit. A typed CUIT is not verified: the level stays INICIAL.
 */
export function profileFrom(input: ProfileInput): BusinessProfile | null {
  const t = (v?: string) => (v ?? '').trim();
  const fields = [
    input.cuit,
    input.direccion,
    input.ciudad,
    input.provincia,
    input.codigoPostal,
    input.rubro,
    input.subrubro,
  ];
  if (fields.every((v) => !t(v))) return null;
  if (t(input.direccion).length < 3)
    throw new BadRequestException('Escribí la dirección del negocio.');
  if (t(input.ciudad).length < 2) throw new BadRequestException('Escribí la ciudad.');
  if (!PROVINCIAS.includes(t(input.provincia)))
    throw new BadRequestException('Elegí la provincia.');
  if (!POSTAL_CODE.test(t(input.codigoPostal)))
    throw new BadRequestException('Revisá el código postal.');
  const subrubros = RUBROS[t(input.rubro)];
  if (!subrubros) throw new BadRequestException('Elegí el rubro de tu negocio.');
  if (!subrubros.includes(t(input.subrubro))) throw new BadRequestException('Elegí el subrubro.');
  let cuit: string | null = null;
  if (t(input.cuit)) {
    cuit = normalizeCuit(t(input.cuit));
    if (!cuit) throw new BadRequestException('El CUIT no es válido. Revisá los 11 números.');
  }
  return {
    cuit,
    nivel: 'INICIAL',
    direccion: t(input.direccion),
    ciudad: t(input.ciudad),
    provincia: t(input.provincia),
    codigoPostal: t(input.codigoPostal).toUpperCase(),
    rubro: t(input.rubro),
    subrubro: t(input.subrubro),
  };
}

/** «Otra Ronda Más» → «otra-ronda-mas» (3 to 40 characters). */
export function slugFrom(name: string): string {
  const base = name
    .normalize('NFD')
    .replaceAll(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/g, '-')
    .replace(/^-/, '')
    .replace(/-$/, '')
    .slice(0, 34)
    .replace(/-$/, '');
  return base.length >= 3 ? base : `negocio-${base || 'nuevo'}`;
}

/**
 * OR-B4-045 — anyone can register a Business of their own and becomes its Owner:
 * - with email: no password on the form; a welcome email with a single-use link (7 days) proves
 *   the address and lets them create it;
 * - with Google: the identity Google verified, after the Google sign-in found no account.
 * The second factor is the Owner's choice (OR-B4-073). Nobody joins an existing Business this
 * way: staff accounts still come from an invitation (RF-17). At most 20 sign-ups per hour overall.
 */
@Injectable()
export class SignupService {
  private recent: number[] = [];

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly passwords: PasswordResetService,
    private readonly mfa: MfaService,
    private readonly account: AccountService,
    private readonly mfaPolicy: MfaPolicyService,
    private readonly auth: AuthService,
  ) {}

  private throttle(now = Date.now()) {
    this.recent = this.recent.filter((t) => now - t < 3_600_000);
    if (this.recent.length >= MAX_PER_HOUR) {
      throw new HttpException(
        'Hay muchos registros en este momento. Probá en un rato.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    this.recent.push(now);
  }

  /** A free store address from the name: «mi-kiosco», else «mi-kiosco-2», «mi-kiosco-3»… */
  private async freeSlug(name: string): Promise<string> {
    const base = slugFrom(name);
    for (let n = 1; n < 50; n += 1) {
      const slug = n === 1 ? base : `${base}-${n}`;
      if (!SLUG_PATTERN.test(slug)) continue;
      if (!(await this.prisma.empresa.findUnique({ where: { slug }, select: { id: true } })))
        return slug;
    }
    throw new ConflictException(
      'No encontramos una dirección libre para la tienda. Probá otro nombre.',
    );
  }

  private async assertFree(nombreNegocio: string, email: string) {
    const [byName, usuario, user] = await Promise.all([
      this.prisma.empresa.findUnique({ where: { nombre: nombreNegocio }, select: { id: true } }),
      this.prisma.usuario.findFirst({
        where: { email: { equals: email, mode: 'insensitive' } },
        select: { id: true },
      }),
      // SSD-IAM-002: a buyer's own (person-only) User does not block it; it becomes the Owner's.
      emailHasStaffUser(this.prisma, email),
    ]);
    if (usuario || user) {
      throw new ConflictException(
        'Ya hay una cuenta con ese email. Ingresá o usá «Olvidé mi contraseña».',
      );
    }
    if (byName)
      throw new ConflictException('Ya hay un negocio con ese nombre en Wapsell. Probá con otro.');
  }

  private async create(input: {
    nombreNegocio: string;
    nombre: string;
    email: string;
    googleId?: string;
    fotoUrl?: string | null;
    via: 'email' | 'google';
    profile?: ProfileInput;
  }) {
    const nombreNegocio = input.nombreNegocio.trim();
    const apellido = (input.profile?.apellido ?? '').trim();
    const nombre = [input.nombre.trim(), apellido].filter(Boolean).join(' ');
    const perfil = profileFrom(input.profile ?? {});
    const email = input.email.trim().toLowerCase();
    if (nombreNegocio.length < 2) throw new BadRequestException('Escribí el nombre de tu negocio.');
    if (nombre.length < 2) throw new BadRequestException('Escribí tu nombre.');
    await this.assertFree(nombreNegocio, email);
    const slug = await this.freeSlug(nombreNegocio);
    return this.prisma.$transaction(async (tx) => {
      const created = await createBusinessWithOwner(tx, {
        nombre: nombreNegocio,
        slug,
        ownerNombre: nombre,
        ownerEmail: email,
        // OR-B4-075: a Business that registers itself pays its plan, card first.
        cobraPlan: true,
      });
      if (perfil) {
        // The structured profile, and the address the store shows (Ajustes → Contacto).
        await tx.empresa.update({
          where: { id: created.businessId },
          data: {
            configuracion: {
              perfil,
              negocio: {
                telefono: '',
                direccion: `${perfil.direccion}, ${perfil.ciudad}, ${perfil.provincia}`,
                horario: '',
                descripcion: '',
              },
            } as Prisma.InputJsonValue,
          },
        });
      }
      if (input.googleId) {
        await tx.usuario.update({
          where: { id: created.usuarioId },
          data: { googleId: input.googleId, fotoUrl: input.fotoUrl ?? null },
        });
      }
      await recordAudit(tx, created.businessId, created.usuarioId, {
        accion: 'NEGOCIO_REGISTRADO',
        entidad: 'Empresa',
        entidadId: created.businessId,
        despues: {
          nombre: nombreNegocio,
          slug,
          owner: nombre,
          email,
          via: input.via,
          ...(perfil
            ? {
                rubro: perfil.rubro,
                subrubro: perfil.subrubro,
                provincia: perfil.provincia,
                cuitDeclarado: Boolean(perfil.cuit),
              }
            : {}),
        },
      });
      return { ...created, slug, nombreNegocio, email };
    });
  }

  /** With email: the welcome email carries the link to create the password. */
  async registerWithEmail(
    input: { nombreNegocio: string; nombre: string; email: string } & ProfileInput,
  ) {
    this.throttle();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email.trim())) {
      throw new BadRequestException('Revisá el email.');
    }
    const { nombreNegocio, nombre, email, ...profile } = input;
    const created = await this.create({ nombreNegocio, nombre, email, via: 'email', profile });
    const { sent } = await this.passwords.issueWelcomeLink(
      created.usuarioId,
      created.nombreNegocio,
    );
    return {
      negocio: created.nombreNegocio,
      tienda: created.slug,
      email: created.email,
      mailEnviado: sent,
    };
  }

  // ---------------------------------------------------------------- Google

  /** After a Google sign-in with no account: a 30-minute ticket to register a Business. */
  signupTicket(profile: GoogleProfile): Promise<string> {
    return this.jwt.signAsync(
      {
        typ: 'signup-google',
        googleId: profile.googleId,
        email: profile.email,
        nombre: profile.nombre,
        fotoUrl: profile.fotoUrl,
      } satisfies SignupTicket,
      { expiresIn: SIGNUP_TICKET_TTL },
    );
  }

  private async readTicket(ticket: string): Promise<SignupTicket> {
    try {
      const t = await this.jwt.verifyAsync<SignupTicket>(ticket);
      if (t.typ !== 'signup-google' || !t.googleId || !t.email)
        throw new Error('not a signup ticket');
      return t;
    } catch {
      throw new UnauthorizedException('El registro con Google venció. Volvé a empezar.');
    }
  }

  /** Who is registering (shown on the form): name and email from Google. */
  async googleDetails(ticket: string) {
    const t = await this.readTicket(ticket);
    return { nombre: t.nombre, email: t.email };
  }

  /** With Google: the Business is created and its Owner is signed in. */
  async registerWithGoogle(ticket: string, nombreNegocio: string, profile: ProfileInput = {}) {
    this.throttle();
    const t = await this.readTicket(ticket);
    const created = await this.create({
      nombreNegocio,
      nombre: t.nombre || t.email.split('@')[0],
      email: t.email,
      googleId: t.googleId,
      fotoUrl: t.fotoUrl,
      via: 'google',
      // Google gives the full name: no apellido field with Google.
      profile: { ...profile, apellido: undefined },
    });
    // Profile photo (Owner, 2026-12-11): a copy of the Google photo, in the background.
    void this.account.syncGooglePhoto(created.usuarioId, t.fotoUrl ?? null);
    const business = { negocio: created.nombreNegocio, tienda: created.slug };
    // Only a Wapsell administrator still has to enrol the second factor first (OR-B4-073).
    if (await this.mfaPolicy.requiresMfa(created.usuarioId)) {
      const ticketMfa = await this.mfa.issueTicket(created.usuarioId);
      return { ...business, mfa: 'activar' as const, ticket: ticketMfa };
    }
    return { ...business, ...(await this.auth.sessionOf(created.usuarioId)) };
  }
}
