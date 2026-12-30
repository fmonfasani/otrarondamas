import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { createHash, randomBytes } from 'crypto';
import type { Prisma } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { PrismaService } from '../prisma/prisma.service';
import { EmailService } from '../email/email.service';
import { businessWebUrl, withoutTrailingSlashes } from '../common/web-sites';

/** Lifetime of a recovery link. */
export const PASSWORD_RESET_TTL_MS = 60 * 60 * 1000;
/** Lifetime of the welcome link a new Owner gets to create their password (OR-B4-039). */
export const WELCOME_LINK_TTL_MS = 7 * 24 * 60 * 60 * 1000;
/** Minimum time between two recovery emails for the same account. */
export const PASSWORD_RESET_COOLDOWN_MS = 60 * 1000;
/** Default web app origin for the link; WEB_APP_URL overrides it. */
export const DEFAULT_WEB_APP_URL = 'https://app.wapsell.com';

export const INVALID_RESET_LINK = 'El enlace no es válido o ya venció. Pide uno nuevo.';

/** The recovery links of a buyer, among their other links (CompradorToken.tipo). */
export const BUYER_RESET = 'RECUPERAR_CLAVE';

const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

const ACCOUNT = { id: true, nombre: true, email: true, activo: true } as const;

/** Still good: neither used nor expired. */
const isOpen = (link: { usedAt: Date | null; expiresAt: Date }, now: Date) =>
  !link.usedAt && link.expiresAt > now;

/**
 * Password recovery (Figma "Recuperar contraseña" → "Revisa tu correo" → "Nueva contraseña"), for
 * whoever signs in with that email: the work account, the buyer account (ADR-IDN-008), or both,
 * since the inbox proves both and people have one password for one email. The request never reveals
 * whether an account exists; the link is single-use, expires in one hour and only its hash is
 * stored.
 */
@Injectable()
export class PasswordResetService {
  private readonly logger = new Logger(PasswordResetService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly email: EmailService,
  ) {}

  /**
   * Always resolves the same way, whether the account exists or not. With `app` (SSD-IAM-003,
   * BR-IAM3-006) only that app's account gets the link: Wapsell Negocios the work account, Wapsell
   * the buyer one.
   */
  async requestReset(
    rawEmail: string,
    now: Date = new Date(),
    app?: 'negocios' | 'clientes',
  ): Promise<void> {
    // Same lookups as the sign-in: the work account by its exact email, the buyer in lower case.
    const email = rawEmail.trim();
    const [usuario, comprador] = await Promise.all([
      this.prisma.usuario.findUnique({ where: { email }, select: ACCOUNT }),
      this.prisma.comprador.findUnique({ where: { email: email.toLowerCase() }, select: ACCOUNT }),
    ]);
    const work = usuario?.activo && app !== 'clientes' ? usuario : null;
    const buyer = comprador?.activo && app !== 'negocios' ? comprador : null;
    const person = work ?? buyer;
    if (!person || (await this.justAsked(work?.id, buyer?.id, now))) return;

    const token = randomBytes(32).toString('base64url');
    const link = {
      tokenHash: hashToken(token),
      // Same clock as the cooldown check above.
      createdAt: now,
      expiresAt: new Date(now.getTime() + PASSWORD_RESET_TTL_MS),
    };
    await this.prisma.$transaction(async (tx) => {
      // Only the newest link works.
      if (work) {
        await tx.passwordResetToken.updateMany({
          where: { usuarioId: work.id, usedAt: null },
          data: { usedAt: now },
        });
        await tx.passwordResetToken.create({ data: { usuarioId: work.id, ...link } });
      }
      if (buyer) {
        await tx.compradorToken.updateMany({
          where: { compradorId: buyer.id, tipo: BUYER_RESET, usedAt: null },
          data: { usedAt: now },
        });
        await tx.compradorToken.create({
          data: { compradorId: buyer.id, tipo: BUYER_RESET, ...link },
        });
      }
    });

    const customers = withoutTrailingSlashes(process.env.WEB_APP_URL || DEFAULT_WEB_APP_URL);
    // SSD-IAM-003: a work account changes its password on Wapsell Negocios' site.
    const base = work ? businessWebUrl(customers) : customers;
    const sent = await this.email.send(
      person.email,
      'Recupera tu acceso a Wapsell',
      resetEmailHtml(
        person.nombre,
        `${base}/es/auth/nueva-contrasena?token=${encodeURIComponent(token)}`,
      ),
    );
    if (!sent) {
      this.logger.error(
        `Password reset email could not be sent (${work ? 'usuario' : 'comprador'} ${person.id})`,
      );
    }
  }

  /** Whether one of these accounts asked for a link less than a minute ago. */
  private async justAsked(
    usuarioId: string | undefined,
    compradorId: string | undefined,
    now: Date,
  ) {
    const createdAt = { gt: new Date(now.getTime() - PASSWORD_RESET_COOLDOWN_MS) };
    const [work, buyer] = await Promise.all([
      usuarioId ? this.prisma.passwordResetToken.count({ where: { usuarioId, createdAt } }) : 0,
      compradorId
        ? this.prisma.compradorToken.count({ where: { compradorId, tipo: BUYER_RESET, createdAt } })
        : 0,
    ]);
    return work + buyer > 0;
  }

  /**
   * OR-B4-039 — a new Owner's single-use link to create their password (7 days), sent by
   * email and also returned so the platform administrator can pass it on if the email
   * does not arrive. Older links of the account stop working.
   */
  async issueWelcomeLink(usuarioId: string, businessName: string, now: Date = new Date()) {
    const usuario = await this.prisma.usuario.findUniqueOrThrow({
      where: { id: usuarioId },
      select: { id: true, nombre: true, email: true },
    });
    const token = randomBytes(32).toString('base64url');
    await this.prisma.$transaction([
      this.prisma.passwordResetToken.updateMany({
        where: { usuarioId: usuario.id, usedAt: null },
        data: { usedAt: now },
      }),
      this.prisma.passwordResetToken.create({
        data: {
          usuarioId: usuario.id,
          tokenHash: hashToken(token),
          createdAt: now,
          expiresAt: new Date(now.getTime() + WELCOME_LINK_TTL_MS),
        },
      }),
    ]);
    // SSD-IAM-003: the new business's owner starts on Wapsell Negocios' site.
    const base = businessWebUrl(process.env.WEB_APP_URL || DEFAULT_WEB_APP_URL);
    const link = `${base}/es/auth/nueva-contrasena?token=${encodeURIComponent(token)}`;
    const sent = await this.email.send(
      usuario.email,
      `Tu negocio ${businessName} ya está en Wapsell`,
      welcomeEmailHtml(usuario.nombre, businessName, link),
    );
    if (!sent) this.logger.error(`Welcome email could not be sent (usuario ${usuario.id})`);
    return { link, sent, expiresAt: new Date(now.getTime() + WELCOME_LINK_TTL_MS) };
  }

  /** Sets a new password from a valid link and consumes it. */
  async resetPassword(token: string, password: string, now: Date = new Date()): Promise<void> {
    const where = { tokenHash: hashToken(token) };
    const [workLink, buyerLink] = await Promise.all([
      this.prisma.passwordResetToken.findUnique({
        where,
        include: { Usuario: { select: { activo: true } } },
      }),
      this.prisma.compradorToken.findUnique({
        where,
        include: { Comprador: { select: { activo: true, emailVerificadoAt: true } } },
      }),
    ]);
    const work = workLink?.Usuario.activo && isOpen(workLink, now) ? workLink : null;
    const buyer =
      buyerLink?.tipo === BUYER_RESET && buyerLink.Comprador.activo && isOpen(buyerLink, now)
        ? buyerLink
        : null;
    if (!work && !buyer) throw new BadRequestException(INVALID_RESET_LINK);

    const passwordHash = await bcrypt.hash(password, 10);
    await this.prisma.$transaction(async (tx) => {
      if (work) await resetWork(tx, work, passwordHash, now);
      if (buyer) await resetBuyer(tx, buyer, passwordHash, now);
    });
  }
}

/**
 * The new password of a work account; its link is used up. Compare-and-set: two concurrent
 * submissions of the same link cannot both win.
 */
async function resetWork(
  tx: Prisma.TransactionClient,
  link: { id: string; usuarioId: string },
  passwordHash: string,
  now: Date,
) {
  const used = await tx.passwordResetToken.updateMany({
    where: { id: link.id, usedAt: null },
    data: { usedAt: now },
  });
  if (used.count !== 1) throw new BadRequestException(INVALID_RESET_LINK);
  await tx.usuario.update({ where: { id: link.usuarioId }, data: { passwordHash } });
  await tx.passwordResetToken.updateMany({
    where: { usuarioId: link.usuarioId, usedAt: null },
    data: { usedAt: now },
  });
}

/**
 * The same for a buyer. The link also proves the email: an account that never confirmed it is
 * theirs from now on, and every other link sent before stops working.
 */
async function resetBuyer(
  tx: Prisma.TransactionClient,
  link: { id: string; compradorId: string; Comprador: { emailVerificadoAt: Date | null } },
  passwordHash: string,
  now: Date,
) {
  const used = await tx.compradorToken.updateMany({
    where: { id: link.id, usedAt: null },
    data: { usedAt: now },
  });
  if (used.count !== 1) throw new BadRequestException(INVALID_RESET_LINK);
  await tx.comprador.update({
    where: { id: link.compradorId },
    data: { passwordHash, emailVerificadoAt: link.Comprador.emailVerificadoAt ?? now },
  });
  await tx.compradorToken.updateMany({
    where: { compradorId: link.compradorId, usedAt: null },
    data: { usedAt: now },
  });
}

const escapeHtml = (value: string) =>
  value.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

/** Brand colours from Figma "Fundamentos de marca y UI". */
export function resetEmailHtml(nombre: string, link: string): string {
  const safeName = escapeHtml(nombre.split(' ')[0] || nombre);
  const safeLink = escapeHtml(link);
  return `<!doctype html><html lang="es"><body style="margin:0;background:#faf9f5;font-family:Inter,Arial,sans-serif;color:#141413">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#faf9f5;padding:32px 16px"><tr><td align="center">
<table role="presentation" width="480" cellpadding="0" cellspacing="0" style="max-width:480px;background:#fffefd;border-radius:14px;padding:32px">
<tr><td style="font-size:11px;font-weight:600;letter-spacing:1px">VOLVAMOS A CONECTAR</td></tr>
<tr><td style="padding-top:16px;font-size:28px;font-weight:700;letter-spacing:-1px">Recupera tu acceso.</td></tr>
<tr><td style="padding-top:16px;font-size:14px;line-height:1.6">Hola ${safeName}, recibimos un pedido para crear una nueva contraseña en Wapsell. El enlace vence en 1 hora y se puede usar una sola vez.</td></tr>
<tr><td style="padding-top:24px"><a href="${safeLink}" style="display:inline-block;background:#f68677;color:#141413;border-radius:999px;padding:14px 24px;font-size:14px;font-weight:600;text-decoration:none">Crear nueva contraseña</a></td></tr>
<tr><td style="padding-top:24px;font-size:12px;line-height:1.6;color:#141413">Si no lo pediste, ignora este correo: tu contraseña no cambia.</td></tr>
</table></td></tr></table></body></html>`;
}

/** OR-B4-039 — welcome email of a new Owner, with the link to create their password. */
export function welcomeEmailHtml(nombre: string, businessName: string, link: string): string {
  return `<div style="font-family:Inter,Arial,sans-serif;max-width:520px;margin:0 auto;color:#141413">
  <h1 style="font-size:22px">¡Hola, ${escapeHtml(nombre)}!</h1>
  <p>Creamos <b>${escapeHtml(businessName)}</b> en Wapsell y vos sos su Owner.</p>
  <p>Para entrar, creá tu contraseña con este enlace. Sirve una sola vez y vence en 7 días.</p>
  <p><a href="${escapeHtml(link)}" style="display:inline-block;background:#f68677;color:#141413;padding:12px 20px;border-radius:999px;text-decoration:none;font-weight:600">Crear mi contraseña</a></p>
  <p style="font-size:12px;color:#6b6a65">Si no esperabas este mail, ignoralo.</p>
</div>`;
}
