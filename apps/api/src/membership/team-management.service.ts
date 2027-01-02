import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { MembershipStatus } from '@prisma/client';
import type { AuthenticatedUser } from '../auth/auth.types';
import { BusinessContextService } from '../business-context/business-context.service';
import { CompanyScopedPrismaService } from '../prisma/company-scoped-prisma.service';
import {
  WITH_STORED_ROLE,
  hasCanonicalPermission,
  holderOf,
  permissionsOf,
  profilePermissions,
  profilesInForce,
  storedRoleAllows,
  type RoleHolder,
} from '../authorization/canonical-permissions';
import { recordAudit } from '../auditoria/audit-catalog';
import { closeProfiles, reasonForRisk } from './added-profiles';
import { INVITABLE_ROLES } from '../invitations/dto/create-invitation.dto';
import { managesTeam, storedGrantRefusal, type Granter } from './role-grants';
import { ROLE_LIBRARY, planOffers, profileOf } from '../authorization/role-library';
import {
  ROLE_FOR_GRANT,
  resolveGrant,
  roleSource,
  type GrantedRole,
  type RoleChoice,
} from './role-assignment';

type ScopedDb = ReturnType<CompanyScopedPrismaService['forCompany']>;
type Tx = Parameters<Parameters<ScopedDb['$transaction']>[0]>[0];
type Member = Awaited<ReturnType<TeamManagementService['target']>>;

/** Deliveries handed to a courier that have not left yet: they can go to someone else. */
const HANDED_OVER = ['ASIGNADO'] as const;
/** Deliveries already on the street: the goods are with that person, they stay with them. */
const ON_THE_WAY = ['EN_CAMINO'] as const;

/**
 * Team management, stage A (OR-B4-060): change a person's role and hand their pending work
 * (customer chats, deliveries not yet on the way) to someone else. USERS_MANAGE (Owner and
 * Admin); only the Owner touches an Admin or an Owner, nobody changes their own role, and the
 * Owner role is never given or taken here, so a Business always keeps its Owner. Every check
 * reads the role from the database, so a change applies on the person's next request.
 */
@Injectable()
export class TeamManagementService {
  constructor(
    private readonly prismaFactory: CompanyScopedPrismaService,
    private readonly businessContext: BusinessContextService,
  ) {}

  async managerContext(auth: AuthenticatedUser) {
    const context = await this.businessContext.resolveForAuthenticatedUser(auth);
    if (!hasCanonicalPermission(context, 'USERS_MANAGE')) {
      throw new ForbiddenException('Requiere el permiso USERS_MANAGE para gestionar el equipo');
    }
    return context;
  }

  /** The acting manager, as grantRefusal needs them (role + Owner's delegation). */
  async granter(
    context: RoleHolder & { businessId: string; membershipId: string | null },
  ): Promise<Granter> {
    const own = context.membershipId
      ? await this.prismaFactory.forCompany(context.businessId).membership.findFirst({
          where: { id: context.membershipId, businessId: context.businessId },
          select: { asignaRoles: true },
        })
      : null;
    return {
      role: context.role ?? '',
      storedPermissions: context.storedPermissions,
      asignaRoles: own?.asignaRoles ?? false,
    };
  }

  /**
   * OR-B4-084: the roles of the Business this person may give, for the panel's choices, and the
   * ready-made profiles its plan offers (OR-B4-087). One not used yet has no `id`: it is given by
   * its `codigo`, as `perfil`.
   */
  async storedRoles(auth: AuthenticatedUser) {
    const context = await this.managerContext(auth);
    const granter = await this.granter(context);
    const db = this.prismaFactory.forCompany(context.businessId);
    const [plan, rows] = await Promise.all([
      roleSource(db, context.businessId).plan(),
      // The inactive ones too: a removed role keeps its code, so its profile is not offered again.
      db.rolNegocio.findMany({
        where: { businessId: context.businessId },
        orderBy: [{ plantilla: 'desc' }, { nombre: 'asc' }],
        select: ROLE_FOR_GRANT,
      }),
    ]);
    const used = new Set(rows.map((row) => row.codigo));
    return [
      ...rows.map((row) => ({ ...row, permisos: row.Permisos.map((p) => p.permiso) })),
      ...ROLE_LIBRARY.filter((p) => !used.has(p.codigo)).map((p) => ({
        ...p,
        id: null as string | null,
        plantilla: true,
        activo: true,
      })),
    ]
      .filter((role) => storedGrantRefusal(granter, role) === null && planOffers(plan, role))
      .map((role) => ({
        id: role.id,
        codigo: role.codigo,
        nombre: role.nombre,
        descripcion: role.descripcion,
        familia: role.plantilla ? (profileOf(role.codigo)?.familia ?? null) : null,
        base: role.base,
        permisos: role.permisos,
      }));
  }

  /**
   * OR-B4-060 C2 — the Owner lets an Administrador assign (lesser) roles, or takes it back.
   * Only the Owner; only on an active Administrador; audited (EQUIPO_DELEGACION_ROLES).
   */
  async setRoleDelegation(auth: AuthenticatedUser, membershipId: string, asignaRoles: boolean) {
    const context = await this.managerContext(auth);
    if (context.role !== 'OWNER') {
      throw new ForbiddenException('Solo el Owner habilita a un Administrador para asignar roles');
    }
    const member = await this.target(context.businessId, membershipId);
    if (member.role !== 'ADMIN') {
      throw new BadRequestException('Solo un Administrador puede asignar roles');
    }
    if (member.status !== MembershipStatus.ACTIVE) {
      throw new ConflictException('Esa persona no tiene acceso activo');
    }
    const db = this.prismaFactory.forCompany(context.businessId);
    return db.$transaction(async (tx) => {
      const changed = await tx.membership.updateMany({
        where: { id: member.id, businessId: context.businessId, role: 'ADMIN' },
        data: { asignaRoles },
      });
      if (changed.count !== 1) {
        throw new ConflictException('La persona cambió mientras la editabas; recargá');
      }
      await recordAudit(tx, context.businessId, auth.id, {
        accion: 'EQUIPO_DELEGACION_ROLES',
        entidad: 'Membership',
        entidadId: member.id,
        despues: { nombre: member.User.nombre, asignaRoles },
      });
      return { membershipId: member.id, asignaRoles };
    });
  }

  async target(
    businessId: string,
    membershipId: string,
    db: ScopedDb | Tx = this.prismaFactory.forCompany(businessId),
  ) {
    const member = await db.membership.findFirst({
      where: { id: membershipId, businessId },
      select: {
        id: true,
        userId: true,
        role: true,
        status: true,
        ...WITH_STORED_ROLE,
        User: { select: { nombre: true, email: true, usuarioId: true } },
      },
    });
    if (!member) throw new NotFoundException('Esa persona no es parte del equipo');
    return member;
  }

  /** Changes the role of a team member (never to or from Owner). */
  async changeRole(
    auth: AuthenticatedUser,
    membershipId: string,
    choice: RoleChoice & { motivo?: string },
  ) {
    const context = await this.managerContext(auth);
    if (choice.rol && !(INVITABLE_ROLES as readonly string[]).includes(choice.rol)) {
      throw new BadRequestException('Ese rol no se puede asignar desde el equipo');
    }
    const member = await this.target(context.businessId, membershipId);
    if (member.id === context.membershipId) {
      throw new ConflictException('No podés cambiar tu propio rol');
    }
    if (member.role === 'OWNER') {
      throw new ForbiddenException('El rol del Owner no se cambia desde el equipo');
    }
    // OR-B4-060 C2: the Owner, or an Administrador the Owner let assign (lesser roles only).
    const db = this.prismaFactory.forCompany(context.businessId);
    const granted = await resolveGrant(
      await this.granter(context),
      choice,
      roleSource(db, context.businessId),
    );
    const { role, rolNegocioId } = granted;
    if (managesTeam(holderOf(member)) && context.role !== 'OWNER') {
      throw new ForbiddenException('Solo el Owner quita el rol de Administrador');
    }
    const current = member.rolNegocioId ?? null;
    if (member.role === role && current === rolNegocioId) {
      throw new ConflictException('Esa persona ya tiene ese rol');
    }
    await db.$transaction(async (tx) => {
      // Compare-and-set: a concurrent change of the same person loses with a conflict.
      const changed = await tx.membership.updateMany({
        where: {
          id: member.id,
          businessId: context.businessId,
          role: member.role,
          rolNegocioId: current,
        },
        // Whoever stops being Administrador loses the delegation to assign roles.
        data:
          role === 'ADMIN' ? { role, rolNegocioId } : { role, rolNegocioId, asignaRoles: false },
      });
      if (changed.count !== 1) {
        throw new ConflictException(
          'El rol cambió mientras lo editabas; recargá e intentá de nuevo',
        );
      }
      const kept = await this.settleProfiles(tx, context, member, granted, choice.motivo);
      // The legacy account mirrors the role, as on activation (invitations.service).
      if (member.User.usuarioId) {
        await tx.usuario.updateMany({
          where: { id: member.User.usuarioId, businessId: context.businessId },
          data: { rol: role, rolNegocioId },
        });
        await tx.userEmpresa.updateMany({
          where: { usuarioId: member.User.usuarioId, businessId: context.businessId },
          data: { role: role === 'ADMIN' ? 'admin' : 'user' },
        });
      }
      await recordAudit(tx, context.businessId, auth.id, {
        accion: 'EQUIPO_ROL_CAMBIADO',
        entidad: 'Membership',
        entidadId: member.id,
        antes: { nombre: member.User.nombre, rol: member.RolNegocio?.nombre ?? member.role },
        despues: {
          nombre: member.User.nombre,
          email: member.User.email,
          rol: granted.nombre ?? role,
          ...(kept.motivo ? { motivo: kept.motivo, riesgos: kept.riesgos } : {}),
          ...(kept.cerrados.length ? { perfilesQuitados: kept.cerrados } : {}),
        },
      });
    });
    return { membershipId: member.id, role, rolNegocioId };
  }

  /**
   * OR-B4-088 D-PRO-03 — what happens to the added profiles when the main role changes: all of them
   * end when the new one is Administrador (it already includes the rest), and so does the one that
   * becomes the main role. The others stay and keep adding up; if together with the new main role
   * they make a risky combination the person did not have, it takes the Owner and a reason.
   */
  private async settleProfiles(
    tx: Tx,
    context: RoleHolder & { businessId: string },
    before: Member,
    granted: GrantedRole,
    motivo?: string,
  ) {
    // Read again under the lock of the update above: a profile added meanwhile counts.
    const added = (await this.target(context.businessId, before.id, tx)).Perfiles ?? [];
    const ends = (p: (typeof added)[number]) =>
      (granted.role === 'ADMIN' && !granted.rolNegocioId) ||
      (granted.rolNegocioId ? p.rolId === granted.rolNegocioId : p.Rol.codigo === granted.role);
    const ending = added.filter(ends);
    if (ending.length) {
      await closeProfiles(tx, context.businessId, { id: { in: ending.map((p) => p.id) } });
    }
    const kept = profilesInForce({ Perfiles: added.filter((p) => !ends(p)) });
    const risk = kept.length
      ? reasonForRisk(
          context,
          [...granted.permisos, ...kept.flatMap((p) => profilePermissions(p.Rol))],
          [permissionsOf(holderOf(before)), granted.permisos],
          motivo,
        )
      : { motivo: null, riesgos: [] };
    return { ...risk, cerrados: ending.map((p) => p.Rol.nombre) };
  }

  /** What a person still has in their hands: chats assigned to them and deliveries. */
  async pending(auth: AuthenticatedUser, membershipId: string) {
    const context = await this.managerContext(auth);
    const member = await this.target(context.businessId, membershipId);
    const db = this.prismaFactory.forCompany(context.businessId);
    const usuarioId = member.User.usuarioId;
    const [chats, handed, onTheWay] = await Promise.all([
      db.conversation.count({
        where: { businessId: context.businessId, assignedUserId: member.userId },
      }),
      usuarioId
        ? db.pedido.count({ where: { repartidorId: usuarioId, estado: { in: [...HANDED_OVER] } } })
        : 0,
      usuarioId
        ? db.pedido.count({ where: { repartidorId: usuarioId, estado: { in: [...ON_THE_WAY] } } })
        : 0,
    ]);
    return { chats, entregas: handed, entregasEnCamino: onTheWay };
  }

  /**
   * Hands a person's assigned chats and their deliveries not yet on the way to another active
   * team member. Deliveries already on the way stay: the goods are with that person.
   */
  async handOver(auth: AuthenticatedUser, membershipId: string, toMembershipId: string) {
    const context = await this.managerContext(auth);
    if (membershipId === toMembershipId) {
      throw new BadRequestException('Elegí a otra persona para el traspaso');
    }
    const from = await this.target(context.businessId, membershipId);
    if (from.role === 'OWNER' && context.role !== 'OWNER') {
      throw new ForbiddenException('Solo el Owner gestiona el trabajo de un Owner');
    }
    const to = await this.target(context.businessId, toMembershipId);
    if (to.status !== MembershipStatus.ACTIVE) {
      throw new BadRequestException('El traspaso va a alguien con acceso activo');
    }
    const db = this.prismaFactory.forCompany(context.businessId);
    return db.$transaction((tx) => this.moveWork(tx, context.businessId, auth.id, from, to));
  }

  /**
   * Moves the assigned chats and the deliveries not yet on the way from one person to another,
   * inside the caller's transaction, and audits it (EQUIPO_TRASPASO).
   */
  private async moveWork(tx: Tx, businessId: string, actorId: string, from: Member, to: Member) {
    const context = { businessId };
    const auth = { id: actorId };
    const fromUsuario = from.User.usuarioId;
    const toUsuario = to.User.usuarioId;
    const conversations = await tx.conversation.findMany({
      where: { businessId: context.businessId, assignedUserId: from.userId },
      select: { id: true, createdAt: true },
    });
    if (conversations.length && !storedRoleAllows(to, 'MESSAGING_USE')) {
      throw new BadRequestException('El rol de esa persona no atiende chats');
    }
    for (const conversation of conversations) {
      const present = await tx.conversationParticipant.findFirst({
        where: {
          conversationId: conversation.id,
          businessId: context.businessId,
          userId: to.userId,
          leftAt: null,
          removedAt: null,
        },
        select: { id: true },
      });
      if (!present) {
        await tx.conversationParticipant.create({
          data: {
            conversationId: conversation.id,
            businessId: context.businessId,
            userId: to.userId,
            // The whole history, like the person who had the chat before (inbox.service).
            joinedAt: conversation.createdAt,
          },
        });
      }
      // The previous person leaves the chat unless they read every chat anyway.
      if (!hasCanonicalPermission(holderOf(from), 'MESSAGING_MANAGE')) {
        await tx.conversationParticipant.updateMany({
          where: {
            conversationId: conversation.id,
            businessId: context.businessId,
            userId: from.userId,
            isAdmin: false,
            leftAt: null,
            removedAt: null,
          },
          data: { removedAt: new Date() },
        });
      }
    }
    if (conversations.length) {
      await tx.conversation.updateMany({
        where: { businessId: context.businessId, assignedUserId: from.userId },
        data: { assignedUserId: to.userId, assignedAt: new Date() },
      });
    }

    const deliveries = fromUsuario ? await this.moveDeliveries(tx, fromUsuario, toUsuario) : 0;

    await recordAudit(tx, context.businessId, auth.id, {
      accion: 'EQUIPO_TRASPASO',
      entidad: 'Membership',
      entidadId: from.id,
      antes: { nombre: from.User.nombre },
      despues: {
        a: to.User.nombre,
        chats: conversations.length,
        entregas: deliveries,
      },
    });
    return { chats: conversations.length, entregas: deliveries };
  }

  /** The deliveries of moveWork: to an active, approved person whose role may carry them. */
  private async moveDeliveries(tx: Tx, fromUsuario: string, toUsuario: string | null) {
    const waiting = { repartidorId: fromUsuario, estado: { in: [...HANDED_OVER] } };
    if (!(await tx.pedido.count({ where: waiting }))) return 0;
    const courier = toUsuario
      ? await tx.usuario.findFirst({
          where: { id: toUsuario, activo: true, estadoLegajo: 'APROBADO' },
          select: { id: true, ...WITH_STORED_ROLE },
        })
      : null;
    if (!courier) {
      throw new BadRequestException(
        'Esa persona todavía no puede llevar pedidos (su legajo no está aprobado)',
      );
    }
    if (!storedRoleAllows(courier, 'DELIVERIES_OWN')) {
      throw new BadRequestException('El rol de esa persona no lleva pedidos');
    }
    const result = await tx.pedido.updateMany({
      where: waiting,
      data: { repartidorId: courier.id },
    });
    return result.count;
  }

  /**
   * OR-B4-060 — removes a person from the team for good (logical: the Membership becomes
   * INACTIVE with the date, the account stops working, the history stays). Their pending work
   * goes to `toMembershipId` first; with deliveries already on the way it waits until they end.
   * Never an Owner, never yourself; only the Owner removes an Admin. Not reversible from here.
   */
  async remove(auth: AuthenticatedUser, membershipId: string, toMembershipId?: string) {
    const context = await this.managerContext(auth);
    const from = await this.target(context.businessId, membershipId);
    if (from.id === context.membershipId) {
      throw new ConflictException('No podés darte de baja a vos mismo');
    }
    if (from.role === 'OWNER') {
      throw new ForbiddenException('Al Owner no se lo da de baja desde el equipo');
    }
    if (managesTeam(holderOf(from)) && context.role !== 'OWNER') {
      throw new ForbiddenException('Solo el Owner da de baja a un Administrador');
    }
    if (from.status === MembershipStatus.INACTIVE) {
      throw new ConflictException('Esa persona ya fue dada de baja');
    }
    const pending = await this.pending(auth, membershipId);
    if (pending.entregasEnCamino > 0) {
      throw new ConflictException(
        `Tiene ${pending.entregasEnCamino} ${pending.entregasEnCamino === 1 ? 'entrega' : 'entregas'} en camino: esperá a que termine antes de darla de baja`,
      );
    }
    const hasWork = pending.chats > 0 || pending.entregas > 0;
    if (hasWork && !toMembershipId) {
      throw new ConflictException(
        'Tiene chats o entregas pendientes: elegí a quién se los pasás antes de darla de baja',
      );
    }
    let to: Member | null = null;
    if (hasWork && toMembershipId) {
      if (toMembershipId === membershipId) {
        throw new BadRequestException('Elegí a otra persona para el traspaso');
      }
      to = await this.target(context.businessId, toMembershipId);
      if (to.status !== MembershipStatus.ACTIVE) {
        throw new BadRequestException('El traspaso va a alguien con acceso activo');
      }
    }
    const db = this.prismaFactory.forCompany(context.businessId);
    return db.$transaction(async (tx) => {
      const moved = to
        ? await this.moveWork(tx, context.businessId, auth.id, from, to)
        : { chats: 0, entregas: 0 };
      const changed = await tx.membership.updateMany({
        where: { id: from.id, businessId: context.businessId, status: from.status },
        data: { status: MembershipStatus.INACTIVE, bajaAt: new Date() },
      });
      if (changed.count !== 1) {
        throw new ConflictException('La persona cambió mientras la dabas de baja; recargá');
      }
      await closeProfiles(tx, context.businessId, { membershipId: from.id });
      // The legacy account stops working too (PermissionsGuard refuses inactive accounts).
      if (from.User.usuarioId) {
        await tx.usuario.updateMany({
          where: { id: from.User.usuarioId, businessId: context.businessId },
          data: { activo: false },
        });
      }
      await recordAudit(tx, context.businessId, auth.id, {
        accion: 'EQUIPO_BAJA',
        entidad: 'Membership',
        entidadId: from.id,
        antes: {
          nombre: from.User.nombre,
          rol: from.RolNegocio?.nombre ?? from.role,
          estado: from.status,
        },
        despues: {
          nombre: from.User.nombre,
          email: from.User.email,
          estado: 'INACTIVE',
          traspasoA: to?.User.nombre ?? null,
          ...moved,
        },
      });
      return { membershipId: from.id, status: 'INACTIVE' as const, ...moved };
    });
  }
}
