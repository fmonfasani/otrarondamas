import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import bcrypt from 'bcryptjs';
import * as crypto from 'crypto';
import { MembershipStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { recordAudit } from '../auditoria/audit-catalog';
import { assertWithinPlan } from '../negocio/plan-limits';
import { ROLE_FOR_GRANT, resolveGrant } from '../membership/role-assignment';
import { isAssignable } from '../membership/role-grants';
import { WITH_STORED_ROLE, storedPermissionsOf } from '../authorization/canonical-permissions';
import { EmailService } from '../email/email.service';
import { AuthService } from '../auth/auth.service';
import { AuthCustomerService } from '../auth/auth.customer.service';
import { CreateInvitationDto } from './dto/create-invitation.dto';
import { ActivateInvitationDto } from './dto/activate-invitation.dto';
import { CreateWholesaleInvitationDto } from './dto/create-wholesale-invitation.dto';
import { claimStaffUser } from '../auth/person';
import { ActivateWholesaleInvitationDto } from './dto/activate-wholesale-invitation.dto';
import { businessWebUrl } from '../common/web-sites';

// The invitation stops being valid after 7 days — an old or leaked link
// must not remain usable indefinitely. Fixed for now (not configurable via
// env var): unlike the loyalty or inventory thresholds, this is not a
// business parameter of the owner, it is a reasonable security decision
// with no real case asking to change it.
const INVITATION_EXPIRATION_DAYS = 7;
const DEFAULT_WEB_APP_URL = 'https://app.wapsell.com';
const webAppUrl = () =>
  (process.env.WEB_APP_URL || process.env.FRONTEND_URL || DEFAULT_WEB_APP_URL).replace(/\/+$/, '');

/**
 * RF-17 (docs/spec-login-roles.md): sign-up by invitation, never public
 * self-registration. The Owner creates the invitation from the panel (with
 * the role already chosen); the invited person activates it with the token
 * received by email — only then is the real Usuario created, in PENDIENTE
 * status (dossier not yet completed).
 */
@Injectable()
export class InvitationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly emailService: EmailService,
    private readonly authService: AuthService,
    private readonly authCustomerService: AuthCustomerService,
  ) {}

  /**
   * Refuses a second pending invitation for the same email in the Business and returns when a
   * new one expires (shared by staff and wholesale invitations).
   */
  private async newInvitationExpiry(companyId: string, email: string) {
    const invitationPending = await this.prisma.invitacion.findFirst({
      where: { businessId: companyId, email, usadaEn: null, expiraEn: { gt: new Date() } },
    });
    if (invitationPending) {
      throw new BadRequestException(`Ya hay una invitación pendiente para ${email}`);
    }
    const expiresIn = new Date();
    expiresIn.setDate(expiresIn.getDate() + INVITATION_EXPIRATION_DAYS);
    return expiresIn;
  }

  async create(companyId: string, invitedById: string, dto: CreateInvitationDto) {
    // OR-B4-060 C2: inviting with a role is giving that role — same rule as changing one.
    const inviter = await this.prisma.membership.findFirst({
      where: { businessId: companyId, User: { usuarioId: invitedById } },
      select: { role: true, asignaRoles: true, ...WITH_STORED_ROLE },
    });
    const granted = await resolveGrant(
      {
        role: inviter?.role ?? '',
        storedPermissions: inviter ? storedPermissionsOf(inviter) : null,
        asignaRoles: inviter?.asignaRoles ?? false,
      },
      dto,
      (id) =>
        this.prisma.rolNegocio.findFirst({
          where: { id, businessId: companyId },
          select: ROLE_FOR_GRANT,
        }),
    );
    const alreadyExists = await this.prisma.usuario.findUnique({ where: { email: dto.email } });
    if (alreadyExists) {
      throw new BadRequestException(`Ya existe una cuenta con el email ${dto.email}`);
    }

    await assertWithinPlan(
      this.prisma,
      companyId,
      'equipo',
      await this.teamPlaces(this.prisma, companyId, true),
    );

    const expiresIn = await this.newInvitationExpiry(companyId, dto.email);

    const invitation = await this.prisma.invitacion.create({
      data: {
        businessId: companyId,
        email: dto.email,
        rol: granted.role,
        rolNegocioId: granted.rolNegocioId,
        token: crypto.randomBytes(32).toString('hex'),
        invitadoPorId: invitedById,
        expiraEn: expiresIn,
      },
    });
    // OR-B4-041. The token never goes to the audit trail.
    await recordAudit(this.prisma, companyId, invitedById, {
      accion: 'EQUIPO_INVITACION',
      entidad: 'Invitacion',
      entidadId: invitation.id,
      despues: { email: invitation.email, rol: granted.nombre ?? invitation.rol },
    });

    const { link, sent } = await this.sendInvitation(
      companyId,
      invitation.email,
      granted.nombre ?? this.roleName(invitation.rol),
      invitation.token,
    );

    return {
      invitacion: invitation,
      linkActivacion: link,
      emailEnviado: sent,
    };
  }

  /**
   * Builds the activation link and mails it. Sending may fail (Resend not configured, quota
   * limit, etc.) without that undoing the invitation: the link is returned so the owner can
   * copy it and send it by hand (see EmailService).
   */
  private async sendInvitation(companyId: string, email: string, roleName: string, token: string) {
    // The panel's activation page. Same base URL as the password-reset link.
    // SSD-IAM-003: someone joining a team activates on Wapsell Negocios' site.
    const activationLink = new URL('/es/auth/activar', businessWebUrl(webAppUrl()));
    activationLink.searchParams.set('token', token);
    const business = await this.prisma.empresa.findUnique({
      where: { id: companyId },
      select: { nombre: true },
    });
    const businessName = business?.nombre ?? 'Wapsell';
    const sent = await this.emailService.send(
      email,
      `Te invitaron a ${businessName}`,
      `<p>Te invitaron a sumarte a ${businessName} con el rol ${roleName}.</p>
       <p><a href="${activationLink.toString()}">Activar mi cuenta</a></p>
       <p>Este link vence en ${INVITATION_EXPIRATION_DAYS} días.</p>`,
    );
    return { link: activationLink.toString(), sent };
  }

  /** A team invitation of this Business that was not used yet (never a wholesale one). */
  private async openInvitation(companyId: string, invitationId: string) {
    const invitation = await this.prisma.invitacion.findFirst({
      where: { id: invitationId, businessId: companyId, mayorista: false },
      include: { RolNegocio: { select: { nombre: true } } },
    });
    if (!invitation) throw new NotFoundException('Invitación no encontrada');
    if (invitation.usadaEn) {
      throw new BadRequestException('Esa invitación ya fue usada: la persona ya está en el equipo');
    }
    return invitation;
  }

  /**
   * D-PLT-03: how many places of the plan's team the Business uses — people on the team (not
   * removed) plus, when inviting, the invitations still waiting, except `exceptInvitationId`.
   */
  private async teamPlaces(
    db: Pick<Prisma.TransactionClient, 'membership' | 'invitacion'>,
    companyId: string,
    withPending: boolean,
    exceptInvitationId?: string,
  ) {
    const people = await db.membership.count({
      where: { businessId: companyId, status: { not: MembershipStatus.INACTIVE } },
    });
    if (!withPending) return people;
    const pending = await db.invitacion.count({
      where: {
        businessId: companyId,
        mayorista: false,
        usadaEn: null,
        expiraEn: { gt: new Date() },
        ...(exceptInvitationId ? { id: { not: exceptInvitationId } } : {}),
      },
    });
    return people + pending;
  }

  /**
   * OR-B4-060: cancels an invitation. Logical: the row stays and expires now, so its link stops
   * working; the audit trail says who cancelled it.
   */
  async cancel(companyId: string, actorId: string, invitationId: string) {
    const invitation = await this.openInvitation(companyId, invitationId);
    const now = new Date();
    if (invitation.expiraEn <= now) {
      throw new BadRequestException('Esa invitación ya no está vigente');
    }
    const result = await this.prisma.invitacion.updateMany({
      where: { id: invitation.id, businessId: companyId, usadaEn: null },
      data: { expiraEn: now },
    });
    if (result.count !== 1)
      throw new BadRequestException('La invitación cambió; recargá la página');
    await recordAudit(this.prisma, companyId, actorId, {
      accion: 'EQUIPO_INVITACION_ANULADA',
      entidad: 'Invitacion',
      entidadId: invitation.id,
      antes: { email: invitation.email, rol: invitation.RolNegocio?.nombre ?? invitation.rol },
    });
    return { id: invitation.id, anulada: true };
  }

  /**
   * OR-B4-060: sends an invitation again (pending or expired) with a new link and 7 more days.
   * The previous link stops working because its token is replaced.
   */
  async resend(companyId: string, actorId: string, invitationId: string) {
    const invitation = await this.openInvitation(companyId, invitationId);
    const taken = await this.prisma.usuario.findUnique({ where: { email: invitation.email } });
    if (taken) {
      throw new BadRequestException(`Ya existe una cuenta con el email ${invitation.email}`);
    }
    await assertWithinPlan(
      this.prisma,
      companyId,
      'equipo',
      await this.teamPlaces(this.prisma, companyId, true, invitation.id),
    );
    const expiresIn = new Date();
    expiresIn.setDate(expiresIn.getDate() + INVITATION_EXPIRATION_DAYS);
    const token = crypto.randomBytes(32).toString('hex');
    const result = await this.prisma.invitacion.updateMany({
      where: { id: invitation.id, businessId: companyId, usadaEn: null },
      data: { token, expiraEn: expiresIn },
    });
    if (result.count !== 1)
      throw new BadRequestException('La invitación cambió; recargá la página');
    // The token never goes to the audit trail.
    await recordAudit(this.prisma, companyId, actorId, {
      accion: 'EQUIPO_INVITACION_REENVIADA',
      entidad: 'Invitacion',
      entidadId: invitation.id,
      despues: { email: invitation.email, rol: invitation.RolNegocio?.nombre ?? invitation.rol },
    });
    const { link, sent } = await this.sendInvitation(
      companyId,
      invitation.email,
      invitation.RolNegocio?.nombre ?? this.roleName(invitation.rol),
      token,
    );
    return { id: invitation.id, expiraEn: expiresIn, linkActivacion: link, emailEnviado: sent };
  }

  /**
   * Creates the real Usuario from a valid invitation — the invitation itself
   * NEVER had credentials, this is the first time the account really
   * exists. It is born with estadoLegajo=PENDIENTE (schema default): it
   * cannot operate until the owner approves its dossier (see
   * DossierController.approve()).
   */
  async activate(dto: ActivateInvitationDto) {
    const invitation = await this.prisma.invitacion.findUnique({ where: { token: dto.token } });
    // OR-B4-080: a wholesale customer's link never makes a team member.
    if (!invitation || invitation.mayorista || !invitation.rol) {
      throw new NotFoundException('Invitación no encontrada');
    }
    if (invitation.usadaEn) {
      throw new BadRequestException('Esta invitación ya fue utilizada');
    }
    if (invitation.expiraEn < new Date()) {
      throw new BadRequestException(
        'Esta invitación venció — pedile al dueño que te invite de nuevo',
      );
    }
    if (!dto.password) {
      // No Google login on the Usuario side yet for this flow
      // (auth.google.service.ts only covers automatic sign-up via
      // GOOGLE_SIGNUP_EMPRESA_ID, not the activation of a specific invitation) —
      // for now activation requires a password. Linking Google after the account
      // is activated keeps working the same as today (auth.google.service.ts
      // looks up by existing email).
      throw new BadRequestException('La contraseña es obligatoria para activar la cuenta');
    }

    const passwordHash = await bcrypt.hash(dto.password, 10);
    const role = invitation.rol;

    // The account and its Membership are born together: the panel resolves every request
    // through the canonical User + Membership (BusinessContext). Activating used to create
    // only the legacy Usuario, so the new person was refused everywhere.
    const user = await this.prisma.$transaction(async (tx) => {
      // D-PLT-03: an invitation sent before the plan was lowered can't go past it.
      await assertWithinPlan(
        tx,
        invitation.businessId,
        'equipo',
        await this.teamPlaces(tx, invitation.businessId, false),
      );
      // OR-B4-084: the role may have been removed since the invitation; it never turns into its base.
      const storedRole = invitation.rolNegocioId
        ? await tx.rolNegocio.findFirst({
            where: { id: invitation.rolNegocioId, businessId: invitation.businessId },
            select: { id: true, nombre: true, codigo: true, base: true, fijo: true, activo: true },
          })
        : null;
      if (
        invitation.rolNegocioId &&
        (!storedRole || storedRole.base !== role || !isAssignable({ ...storedRole, permisos: [] }))
      ) {
        throw new BadRequestException(
          'El rol de esta invitación ya no existe — pedile al dueño que te invite de nuevo',
        );
      }
      const usuario = await tx.usuario.create({
        data: {
          businessId: invitation.businessId,
          nombre: dto.nombre,
          email: invitation.email,
          passwordHash,
          // OR-B4-027: a pending invitation created before the change activates as VENDEDOR.
          rol: role,
          rolNegocioId: storedRole?.id ?? null,
          activo: true,
          // Explicit, NOT the schema default (APROBADO — correct for OWNER and for
          // migrating accounts that already existed before this increment, but an
          // account activated by invitation is ALWAYS born without a complete
          // dossier).
          estadoLegajo: 'PENDIENTE',
        },
        include: { UsuarioPermiso: { include: { Permiso: true } }, Empresa: true },
      });
      // SSD-IAM-002: a buyer who joins a team keeps their one User.
      const canonicalUser = await claimStaffUser(tx, {
        email: invitation.email,
        nombre: dto.nombre,
        usuarioId: usuario.id,
      });
      await tx.membership.create({
        data: {
          userId: canonicalUser.id,
          businessId: invitation.businessId,
          role,
          rolNegocioId: storedRole?.id ?? null,
          status: MembershipStatus.ACTIVE,
        },
      });
      await tx.userEmpresa.create({
        data: {
          usuarioId: usuario.id,
          businessId: invitation.businessId,
          role: role === 'ADMIN' ? 'admin' : 'user',
        },
      });
      // Compare-and-set (OR-B4-060): an invitation cancelled or resent while this request was
      // running is no longer valid; the whole activation rolls back.
      const claimed = await tx.invitacion.updateMany({
        where: { id: invitation.id, token: dto.token, usadaEn: null, expiraEn: { gt: new Date() } },
        data: { usadaEn: new Date() },
      });
      if (claimed.count !== 1) {
        throw new BadRequestException('Esta invitación ya no es válida — pedí una nueva');
      }
      await recordAudit(tx, invitation.businessId, usuario.id, {
        accion: 'EQUIPO_ALTA',
        entidad: 'Usuario',
        entidadId: usuario.id,
        despues: { nombre: usuario.nombre, email: usuario.email, rol: storedRole?.nombre ?? role },
      });
      return usuario;
    });

    return this.authService.issueSession(user, []);
  }

  /**
   * Creates an invitation for a wholesale Cliente (B2B): an `Invitacion` marked `mayorista`, with
   * no team role (OR-B4-080). Its token works ONLY at the wholesale activation endpoint, and a
   * team invitation's token never works there.
   */
  async createWholesale(companyId: string, invitedById: string, dto: CreateWholesaleInvitationDto) {
    // Verify that no Cliente or Usuario already exists with that email
    const customerAlreadyExists = await this.prisma.cliente.findFirst({
      where: { businessId: companyId, email: dto.email },
    });
    if (customerAlreadyExists) {
      throw new BadRequestException(`Ya existe un cliente con el email ${dto.email}`);
    }

    const expiresIn = await this.newInvitationExpiry(companyId, dto.email);

    const invitation = await this.prisma.invitacion.create({
      data: {
        businessId: companyId,
        email: dto.email,
        mayorista: true,
        token: crypto.randomBytes(32).toString('hex'),
        invitadoPorId: invitedById,
        expiraEn: expiresIn,
      },
    });

    const storeUrl = process.env.TIENDA_FRONTEND_URL || process.env.FRONTEND_URL;
    if (!storeUrl) {
      throw new Error('TIENDA_FRONTEND_URL / FRONTEND_URL no configurado');
    }
    const activationLink = new URL('/activar-invitacion-mayorista', storeUrl);
    activationLink.searchParams.set('token', invitation.token);

    const sent = await this.emailService.send(
      dto.email,
      'Te invitaron a Otra Roonda Más como cliente mayorista',
      `<p>Hola${dto.nombreComercial ? ` ${dto.nombreComercial}` : ''}!</p>
       <p>Te invitaron a acceder a la tienda de Otra Roonda Más como cliente mayorista.</p>
       <p><a href="${activationLink.toString()}">Activar mi cuenta</a></p>
       <p>Este link vence en ${INVITATION_EXPIRATION_DAYS} días.</p>`,
    );

    return {
      invitacion: invitation,
      linkActivacion: activationLink.toString(),
      emailEnviado: sent,
    };
  }

  /**
   * Activates the invitation by creating a Cliente with esMayorista=true and
   * estadoLegajo=PENDIENTE — it does not operate until the owner approves the
   * dossier.
   */
  async activateWholesale(dto: ActivateWholesaleInvitationDto) {
    const invitation = await this.prisma.invitacion.findUnique({ where: { token: dto.token } });
    // OR-B4-080: only a wholesale invitation makes a wholesale customer.
    if (!invitation || !invitation.mayorista) {
      throw new NotFoundException('Invitación no encontrada');
    }
    if (invitation.usadaEn) {
      throw new BadRequestException('Esta invitación ya fue utilizada');
    }
    if (invitation.expiraEn < new Date()) {
      throw new BadRequestException(
        'Esta invitación venció — pedile al dueño que te invite de nuevo',
      );
    }

    const passwordHash = await bcrypt.hash(dto.password, 10);

    const [customer] = await this.prisma.$transaction([
      this.prisma.cliente.create({
        data: {
          businessId: invitation.businessId,
          nombre: dto.nombre,
          email: invitation.email,
          passwordHash,
          esMayorista: true,
          // Explicit PENDIENTE — same as Usuario invitations. Null would be 'retail
          // customer without dossier'; PENDIENTE is 'wholesaler awaiting owner
          // approval' (see spec-login-roles.md).
          estadoLegajo: 'PENDIENTE',
        },
        include: { Empresa: true },
      }),
      this.prisma.invitacion.update({
        where: { id: invitation.id },
        data: { usadaEn: new Date() },
      }),
    ]);

    return this.authCustomerService.issueCustomerSession(customer);
  }

  private roleName(role: string | null): string {
    const names: Record<string, string> = {
      ADMIN: 'Administrador',
      VENDEDOR: 'Vendedor',
      GESTOR_DE_STOCK: 'Gestor de stock',
      REPARTIDOR: 'Repartidor',
    };
    return names[role ?? ''] ?? role ?? '';
  }
}
