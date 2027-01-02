import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { MembershipStatus } from '@prisma/client';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CompanyScopedPrismaService } from '../prisma/company-scoped-prisma.service';
import {
  holderOf,
  permissionsOf,
  profilePermissions,
  profilesInForce,
} from '../authorization/canonical-permissions';
import { recordAudit } from '../auditoria/audit-catalog';
import { closeProfiles, reasonForRisk } from './added-profiles';
import { resolveAddedProfile, roleSource, type RoleChoice } from './role-assignment';
import { managesTeam, type Granter } from './role-grants';
import { TeamManagementService } from './team-management.service';

type Member = Awaited<ReturnType<TeamManagementService['target']>>;

/** The last instant of a day in Argentina. */
const endOfDay = (day: string) => new Date(`${day}T23:59:59.999-03:00`);

/**
 * OR-B4-088 D-PRO-03 A — a person may hold profiles besides their main role, and the permissions
 * add up. Same rules as giving a role (role-grants.ts): never your own, never more than you hold,
 * only the Owner touches whoever manages the team. Only the Owner gives one with an end date.
 */
@Injectable()
export class TeamProfilesService {
  constructor(
    private readonly prismaFactory: CompanyScopedPrismaService,
    private readonly team: TeamManagementService,
  ) {}

  /** The person whose profiles may be changed by whoever asks. */
  private async editable(
    context: { businessId: string; membershipId: string | null; role: string | null },
    membershipId: string,
  ) {
    const member = await this.team.target(context.businessId, membershipId);
    if (member.id === context.membershipId) {
      throw new ConflictException('No podés cambiar tus propios perfiles');
    }
    if (managesTeam(holderOf(member)) && context.role !== 'OWNER') {
      throw new ForbiddenException('Solo el Owner cambia los perfiles de quien gestiona el equipo');
    }
    return member;
  }

  async add(
    auth: AuthenticatedUser,
    membershipId: string,
    dto: RoleChoice & { motivo?: string; hasta?: string },
  ) {
    const context = await this.team.managerContext(auth);
    const member = await this.editable(context, membershipId);
    if (member.role === 'OWNER' || (member.role === 'ADMIN' && !member.rolNegocioId)) {
      throw new BadRequestException('El Owner y el Administrador ya incluyen a los demás perfiles');
    }
    const hasta = this.endDate(context.role, dto.hasta);
    const db = this.prismaFactory.forCompany(context.businessId);
    const granter: Granter = await this.team.granter(context);
    const profile = await resolveAddedProfile(
      granter,
      { rol: dto.rol, rolNegocioId: dto.rolNegocioId, perfil: dto.perfil },
      roleSource(db, context.businessId),
    );
    return db.$transaction(async (tx) => {
      // Takes the person's row: two changes at once go one after the other, and the second one
      // sees what the first one added (the sum decides the risk).
      const locked = await tx.membership.updateMany({
        where: {
          id: member.id,
          businessId: context.businessId,
          role: member.role,
          rolNegocioId: member.rolNegocioId,
          status: MembershipStatus.ACTIVE,
        },
        data: { updatedAt: new Date() },
      });
      if (locked.count !== 1) {
        throw new ConflictException('Esa persona no tiene acceso activo o cambió: recargá');
      }
      const now: Member = await this.team.target(context.businessId, member.id, tx);
      const isMain = now.rolNegocioId
        ? now.rolNegocioId === profile.rolId
        : now.role === profile.codigo;
      if (isMain || profilesInForce(now).some((p) => p.rolId === profile.rolId)) {
        throw new ConflictException('Esa persona ya tiene ese perfil');
      }
      const held = permissionsOf(holderOf(now));
      const risk = reasonForRisk(context, [...held, ...profile.permisos], [held], dto.motivo);
      // One that expired is still open in the table: it ends before the new one starts.
      await closeProfiles(tx, context.businessId, {
        membershipId: member.id,
        rolId: profile.rolId,
      });
      const motivo = dto.motivo?.trim() || null;
      const added = await tx.membershipPerfil.create({
        data: {
          businessId: context.businessId,
          membershipId: member.id,
          usuarioId: member.User.usuarioId,
          rolId: profile.rolId,
          hasta,
          motivo,
          asignadoPorId: auth.id,
        },
      });
      await recordAudit(tx, context.businessId, auth.id, {
        accion: 'EQUIPO_PERFIL_SUMADO',
        entidad: 'Membership',
        entidadId: member.id,
        despues: {
          nombre: member.User.nombre,
          email: member.User.email,
          perfil: profile.nombre,
          hasta: dto.hasta ?? null,
          motivo,
          riesgos: risk.riesgos,
        },
      });
      return { id: added.id, membershipId: member.id, nombre: profile.nombre, hasta };
    });
  }

  /** Takes a profile back. It only reduces what the person can do, so no reason is asked. */
  async remove(auth: AuthenticatedUser, membershipId: string, perfilId: string) {
    const context = await this.team.managerContext(auth);
    const member = await this.editable(context, membershipId);
    const granter = await this.team.granter(context);
    const profile = (member.Perfiles ?? []).find((p) => p.id === perfilId);
    if (!profile) throw new NotFoundException('Esa persona no tiene ese perfil');
    this.assertMayTake(granter, profilePermissions(profile.Rol));
    const db = this.prismaFactory.forCompany(context.businessId);
    return db.$transaction(async (tx) => {
      const closed = await closeProfiles(tx, context.businessId, {
        id: profile.id,
        membershipId: member.id,
      });
      if (closed.count !== 1) throw new ConflictException('Ese perfil ya estaba quitado');
      await recordAudit(tx, context.businessId, auth.id, {
        accion: 'EQUIPO_PERFIL_QUITADO',
        entidad: 'Membership',
        entidadId: member.id,
        antes: { nombre: member.User.nombre, perfil: profile.Rol.nombre },
        despues: { nombre: member.User.nombre, email: member.User.email },
      });
      return { id: profile.id, membershipId: member.id };
    });
  }

  /** Whoever may not give roles does not take them either, nor one that exceeds their own. */
  private assertMayTake(granter: Granter, permisos: readonly string[]) {
    if (granter.role === 'OWNER') return;
    if (granter.role !== 'ADMIN' || !granter.asignaRoles) {
      throw new ForbiddenException('El Owner todavía no te habilitó para asignar roles');
    }
    const own = new Set(permissionsOf(granter));
    if (!permisos.every((permission) => own.has(permission))) {
      throw new ForbiddenException(
        'Ese perfil puede hacer cosas que el tuyo no: lo quita el Owner',
      );
    }
  }

  private endDate(role: string | null, day?: string): Date | null {
    if (!day) return null;
    if (role !== 'OWNER') {
      throw new ForbiddenException('Solo el Owner da un perfil por un tiempo');
    }
    const end = endOfDay(day);
    if (!(end > new Date())) throw new BadRequestException('La fecha de fin ya pasó');
    return end;
  }
}
