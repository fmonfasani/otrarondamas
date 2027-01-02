import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Subject } from 'rxjs';
import type { AuthenticatedUser } from '../auth/auth.types';
import { BusinessContextService } from '../business-context/business-context.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  WITH_STORED_ROLE,
  hasCanonicalPermission,
  holderOf,
  permissionsOf,
  profilesInForce,
} from '../authorization/canonical-permissions';
import { risksOf } from '../authorization/risky-combinations';
import { recordAudit } from '../auditoria/audit-catalog';

export type MembershipStatusChangedEvent = {
  membershipId: string;
  userId: string;
  businessId: string;
  previousStatus: 'ACTIVE' | 'SUSPENDED';
  newStatus: 'ACTIVE' | 'SUSPENDED';
  occurredAt: string;
};

@Injectable()
export class MembershipRevocationService {
  private readonly statusChangedSubject = new Subject<MembershipStatusChangedEvent>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly businessContext: BusinessContextService,
  ) {}

  /**
   * The Business's team for the panel's Equipo screen: every Membership with the person's
   * name, email, role, status and dossier state (RF-17). USERS_VIEW, checked against the
   * role matrix here too so it holds in every authorization mode. Never credentials.
   */
  async listTeam(auth: AuthenticatedUser) {
    const context = await this.businessContext.resolveForAuthenticatedUser(auth);
    if (!hasCanonicalPermission(context, 'USERS_VIEW')) {
      throw new ForbiddenException('Requiere el permiso USERS_VIEW para ver el equipo');
    }
    const memberships = await this.prisma.membership.findMany({
      where: { businessId: context.businessId },
      orderBy: { createdAt: 'asc' },
      select: {
        id: true,
        role: true,
        ...WITH_STORED_ROLE,
        status: true,
        createdAt: true,
        bajaAt: true,
        asignaRoles: true,
        User: { select: { id: true, nombre: true, email: true, usuarioId: true } },
      },
    });
    const legacyIds = memberships
      .map((m) => m.User.usuarioId)
      .filter((id): id is string => Boolean(id));
    const legacy = await this.prisma.usuario.findMany({
      where: { id: { in: legacyIds }, businessId: context.businessId },
      select: { id: true, estadoLegajo: true },
    });
    const dossierOf = new Map(legacy.map((u) => [u.id, u.estadoLegajo]));
    // OR-B4-059: the identity check (ARCA) is seen only by whoever approves dossiers.
    const identityOf = new Map<
      string,
      {
        estado: string | null;
        motivo: string | null;
        nombreArca: string | null;
        cuil: string | null;
      }
    >();
    // OR-B4-060: why a dossier was sent back, also only for whoever approves dossiers.
    const rejectionOf = new Map<string, string | null>();
    if (hasCanonicalPermission(context, 'USERS_MANAGE')) {
      const dossiers = await this.prisma.legajo.findMany({
        where: { usuarioId: { in: legacyIds }, businessId: context.businessId },
        select: {
          usuarioId: true,
          identidadEstado: true,
          identidadMotivo: true,
          identidadNombre: true,
          cuil: true,
          rechazoMotivo: true,
        },
      });
      for (const d of dossiers) {
        if (!d.usuarioId) continue;
        identityOf.set(d.usuarioId, {
          estado: d.identidadEstado,
          motivo: d.identidadMotivo,
          nombreArca: d.identidadNombre,
          cuil: d.cuil,
        });
        rejectionOf.set(d.usuarioId, d.rechazoMotivo);
      }
    }
    return memberships.map((m) => ({
      membershipId: m.id,
      userId: m.User.id,
      usuarioId: m.User.usuarioId,
      nombre: m.User.nombre,
      email: m.User.email,
      role: m.role,
      // OR-B4-084: the stored role that decides for them, if they were given one.
      rolNegocio: m.rolNegocioId
        ? { id: m.rolNegocioId, nombre: m.RolNegocio?.nombre ?? null }
        : null,
      // OR-B4-088 D-PRO-03: the profiles added to it that count today.
      perfiles: profilesInForce(m).map((p) => ({
        id: p.id,
        rolId: p.rolId,
        codigo: p.Rol.codigo,
        nombre: p.Rol.nombre,
        hasta: p.hasta,
      })),
      // D-PRO-04: what is worth a second look, told to the Owner only.
      ...(context.role === 'OWNER' && m.role !== 'OWNER'
        ? { riesgos: risksOf(permissionsOf(holderOf(m))).map((r) => r.riesgo) }
        : {}),
      status: m.status,
      estadoLegajo: m.User.usuarioId ? (dossierOf.get(m.User.usuarioId) ?? null) : null,
      ...(hasCanonicalPermission(context, 'USERS_MANAGE')
        ? {
            identidad: (m.User.usuarioId && identityOf.get(m.User.usuarioId)) || null,
            rechazoMotivo: (m.User.usuarioId && rejectionOf.get(m.User.usuarioId)) || null,
          }
        : {}),
      since: m.createdAt,
      bajaAt: m.bajaAt,
      // OR-B4-060 C2: whether this Administrador may assign lesser roles (set by the Owner).
      asignaRoles: m.role === 'ADMIN' && m.asignaRoles,
      isViewer: m.id === context.membershipId,
    }));
  }

  onStatusChanged(handler: (event: MembershipStatusChangedEvent) => void): () => void {
    const subscription = this.statusChangedSubject.subscribe(handler);
    return () => subscription.unsubscribe();
  }

  async suspendMembership(auth: AuthenticatedUser, membershipId: string) {
    return this.changeStatus(auth, membershipId, 'ACTIVE', 'SUSPENDED');
  }

  async reactivateMembership(auth: AuthenticatedUser, membershipId: string) {
    return this.changeStatus(auth, membershipId, 'SUSPENDED', 'ACTIVE');
  }

  private async changeStatus(
    auth: AuthenticatedUser,
    membershipId: string,
    expectedStatus: 'ACTIVE' | 'SUSPENDED',
    newStatus: 'ACTIVE' | 'SUSPENDED',
  ) {
    const context = await this.businessContext.resolveForAuthenticatedUser(auth);

    // OR-B4-027: USERS_MANAGE (Owner and Admin); only the Owner acts on an Owner Membership.
    if (!hasCanonicalPermission(context, 'USERS_MANAGE')) {
      throw new ForbiddenException('Requiere el permiso USERS_MANAGE para gestionar Memberships');
    }

    const target = await this.prisma.membership.findFirst({
      where: { id: membershipId, businessId: context.businessId },
      select: { id: true, userId: true, businessId: true, status: true, role: true },
    });

    if (!target) {
      throw new NotFoundException('Membership no encontrada');
    }

    if (target.id === context.membershipId) {
      throw new ConflictException('No podés cambiar el estado de tu propia Membership');
    }

    if (target.role === 'OWNER' && context.role !== 'OWNER') {
      throw new ForbiddenException('Solo el Owner puede gestionar la Membership de un Owner');
    }

    if (target.status !== expectedStatus) {
      throw new ConflictException(
        `Transición de Membership inválida: ${target.status} → ${newStatus}`,
      );
    }

    // Compare-and-set: only the request that still observes the expected
    // state may transition this Membership. A concurrent request that loses
    // the race gets a conflict instead of emitting a duplicate/stale event.
    const result = await this.prisma.membership.updateMany({
      where: {
        id: target.id,
        businessId: context.businessId,
        status: expectedStatus,
      },
      data: { status: newStatus },
    });

    if (result.count !== 1) {
      throw new ConflictException(
        'La Membership cambió durante la operación; recargá el estado e intentá nuevamente',
      );
    }

    const updated = { ...target, status: newStatus };

    // OR-B4-041: who suspended or reactivated whom.
    const person = await this.prisma.user.findUnique({
      where: { id: target.userId },
      select: { nombre: true, email: true },
    });
    await recordAudit(this.prisma, context.businessId, auth.id, {
      accion: newStatus === 'SUSPENDED' ? 'EQUIPO_SUSPENDIDO' : 'EQUIPO_REACTIVADO',
      entidad: 'Membership',
      entidadId: target.id,
      antes: { nombre: person?.nombre, estado: expectedStatus },
      despues: {
        nombre: person?.nombre,
        email: person?.email,
        rol: target.role,
        estado: newStatus,
      },
    });

    const event: MembershipStatusChangedEvent = {
      membershipId: updated.id,
      userId: updated.userId,
      businessId: updated.businessId,
      previousStatus: expectedStatus,
      newStatus: updated.status,
      occurredAt: new Date().toISOString(),
    };

    this.statusChangedSubject.next(event);

    return {
      membershipId: updated.id,
      businessId: updated.businessId,
      status: updated.status,
    };
  }
}
