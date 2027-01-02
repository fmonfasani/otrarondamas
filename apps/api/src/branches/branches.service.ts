import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { AuthenticatedUser } from '../auth/auth.types';
import { recordAudit } from '../auditoria/audit-catalog';
import { hasCanonicalPermission, type Permission } from '../authorization/canonical-permissions';
import { BusinessContextService } from '../business-context/business-context.service';
import { assertWithinPlan } from '../negocio/plan-limits';
import { planInfo } from '../negocio/planes';
import { CompanyScopedPrismaService } from '../prisma/company-scoped-prisma.service';
import { acrossBranches, currentBranchScope } from './branch-scope';
import { branchesEnabled } from './branches-enabled';
import type {
  CreateBranchDto,
  CreatePointOfSaleDto,
  SetMemberBranchesDto,
  UpdateBranchDto,
  UpdatePointOfSaleDto,
} from './dto/branches.dto';

type ScopedDb = ReturnType<CompanyScopedPrismaService['forCompany']>;
type Tx = Parameters<Parameters<ScopedDb['$transaction']>[0]>[0];

/** Orders that still need something from their branch. */
const FINISHED_ORDERS = ['ENTREGADO', 'CANCELADO', 'RECHAZADO'] as const;
/** Transfers of goods nobody has to do anything about. */
const FINISHED_TRANSFERS = ['RECIBIDA', 'CERRADA', 'RECHAZADA', 'CANCELADA'] as const;

/** «a», «a y b», «a, b y c». */
const inWords = (items: string[]) =>
  [items.slice(0, -1).join(', '), ...items.slice(-1)].filter(Boolean).join(' y ');

const SELECT = {
  id: true,
  codigo: true,
  nombre: true,
  direccion: true,
  telefono: true,
  email: true,
  principal: true,
  atiendeTienda: true,
  estado: true,
  Responsable: { select: { id: true, nombre: true } },
  PuntoDeVenta: {
    select: { id: true, codigo: true, nombre: true, activo: true },
    orderBy: { codigo: 'asc' },
  },
} satisfies Prisma.SucursalSelect;
type Row = Prisma.SucursalGetPayload<{ select: typeof SELECT }>;

const view = ({ Responsable, PuntoDeVenta, ...branch }: Row) => ({
  ...branch,
  responsable: Responsable,
  puntosDeVenta: PuntoDeVenta,
});

/** SSD-SUC-001 stage E1: the branches of a business, their points of sale and who works in each. */
@Injectable()
export class BranchesService {
  constructor(
    private readonly prismaFactory: CompanyScopedPrismaService,
    private readonly businessContext: BusinessContextService,
  ) {}

  /** The acting person, checked here too and not only by the guard. */
  private async actor(user: AuthenticatedUser, permission: Permission) {
    const context = await this.businessContext.resolveForAuthenticatedUser(user);
    // D-SUC-15: only the Owner changes them, even if a stored role (OR-B4-084) lists the permission.
    const allowed = permission === 'BRANCHES_VIEW' || context.role === 'OWNER';
    if (!allowed || !hasCanonicalPermission(context, permission)) {
      throw new ForbiddenException('Solo el Owner administra las sucursales');
    }
    return {
      businessId: context.businessId,
      db: this.prismaFactory.forCompany(context.businessId),
    };
  }

  /** BR-SUC-009: a branch out of reach answers the same as one that does not exist. */
  private reachable(businessId: string): Prisma.SucursalWhereInput {
    const scope = currentBranchScope(businessId);
    return scope ? { id: { in: scope.allowed.map((branch) => branch.id) } } : {};
  }

  /** What the panel's selector needs: the branches this person may work in or look at. */
  async myContext(user: AuthenticatedUser) {
    const { businessId } = await this.businessContext.resolveForAuthenticatedUser(user);
    const branches = await this.prismaFactory.forCompany(businessId).sucursal.findMany({
      where: this.reachable(businessId),
      select: { id: true, codigo: true, nombre: true, principal: true, estado: true },
      orderBy: [{ principal: 'desc' }, { codigo: 'asc' }],
    });
    // There is a scope only with more than one branch: whoever works in one still moves goods to another.
    return { sucursales: branches, hayVarias: currentBranchScope(businessId) !== undefined };
  }

  async list(user: AuthenticatedUser) {
    const { businessId, db } = await this.actor(user, 'BRANCHES_VIEW');
    const [rows, business, used] = await Promise.all([
      db.sucursal.findMany({
        where: this.reachable(businessId),
        select: SELECT,
        orderBy: [{ principal: 'desc' }, { codigo: 'asc' }],
      }),
      db.empresa.findUnique({ where: { id: businessId }, select: { plan: true } }),
      db.sucursal.count({ where: { estado: 'ACTIVA' } }),
    ]);
    const plan = planInfo(business?.plan);
    const max = plan.limites.locales;
    return {
      sucursales: rows.map(view),
      plan: { nombre: plan.nombre, usadas: used, maximo: max },
      habilitada: branchesEnabled(businessId),
      hayLugar: max === null || used < max,
    };
  }

  /** One at a time per business: two simultaneous openings never exceed the plan (BR-SUC-003). */
  private async lockBusiness(tx: Tx, businessId: string) {
    await tx.$queryRaw`SELECT "id" FROM "Empresa" WHERE "id" = ${businessId} FOR UPDATE`;
  }

  private async assertRoom(tx: Tx, businessId: string) {
    const used = await tx.sucursal.count({ where: { estado: 'ACTIVA' } });
    await assertWithinPlan(tx, businessId, 'locales', used);
  }

  private async assertResponsible(tx: Tx, id: string | null | undefined) {
    if (!id) return;
    const person = await tx.membership.findFirst({
      where: { status: 'ACTIVE', User: { usuarioId: id } },
      select: { id: true },
    });
    if (!person) throw new BadRequestException('Esa persona no es parte del equipo.');
  }

  private async branch(tx: Tx, businessId: string, id: string) {
    const row = await tx.sucursal.findFirst({
      where: { AND: [{ id }, this.reachable(businessId)] },
      select: SELECT,
    });
    if (!row) throw new NotFoundException('No encontramos esa sucursal.');
    return row;
  }

  /**
   * A repeated code or name, in plain words. Asked before writing and with the business locked: under
   * row level security PostgreSQL does not say which value was repeated, so the error cannot tell.
   */
  private async assertUnused(tx: Tx, where: { codigo?: string; nombre?: string }, except?: string) {
    const others = except ? { id: { not: except } } : {};
    if (where.codigo !== undefined) {
      const same = await tx.sucursal.count({ where: { codigo: where.codigo, ...others } });
      if (same > 0) {
        throw new ConflictException(
          'Ya hay una sucursal con ese código. Los códigos no se repiten ni se vuelven a usar.',
        );
      }
    }
    if (where.nombre !== undefined) {
      const same = await tx.sucursal.count({ where: { nombre: where.nombre, ...others } });
      if (same > 0) throw new ConflictException('Ya hay una sucursal con ese nombre.');
    }
  }

  /** P-SUC-01: the branch, its stock location and its point of sale, all or nothing. */
  async create(user: AuthenticatedUser, dto: CreateBranchDto) {
    const { businessId, db } = await this.actor(user, 'BRANCHES_MANAGE');
    if (!branchesEnabled(businessId)) {
      throw new ConflictException('Todavía no se pueden abrir más sucursales en tu negocio.');
    }
    return db.$transaction(async (tx) => {
      await this.lockBusiness(tx, businessId);
      await this.assertRoom(tx, businessId);
      await this.assertUnused(tx, { codigo: dto.codigo, nombre: dto.nombre });
      await this.assertResponsible(tx, dto.responsableId);
      const { id } = await tx.sucursal.create({
        data: {
          businessId,
          codigo: dto.codigo,
          nombre: dto.nombre,
          direccion: dto.direccion ?? null,
          telefono: dto.telefono ?? null,
          email: dto.email ?? null,
          responsableId: dto.responsableId ?? null,
        },
        select: { id: true },
      });
      await tx.ubicacion.create({
        data: { businessId, nombre: `Depósito ${dto.codigo}`, sucursalId: id },
      });
      await tx.puntoDeVenta.create({
        data: { businessId, sucursalId: id, codigo: '01', nombre: 'Mostrador' },
      });
      await recordAudit(tx, businessId, user.id, {
        accion: 'SUCURSAL_CREADA',
        entidad: 'Sucursal',
        entidadId: id,
        despues: { ...dto },
      });
      const created = await tx.sucursal.findFirstOrThrow({ where: { id }, select: SELECT });
      return view(created);
    });
  }

  async update(user: AuthenticatedUser, id: string, dto: UpdateBranchDto) {
    const { businessId, db } = await this.actor(user, 'BRANCHES_MANAGE');
    return db.$transaction(async (tx) => {
      await this.lockBusiness(tx, businessId);
      const before = await this.branch(tx, businessId, id);
      await this.assertUnused(tx, { nombre: dto.nombre }, id);
      await this.assertResponsible(tx, dto.responsableId);
      const after = await tx.sucursal.update({
        where: { id },
        data: {
          nombre: dto.nombre,
          direccion: dto.direccion,
          telefono: dto.telefono,
          email: dto.email,
          responsableId: dto.responsableId,
        },
        select: SELECT,
      });
      await recordAudit(tx, businessId, user.id, {
        accion: 'SUCURSAL_EDITADA',
        entidad: 'Sucursal',
        entidadId: id,
        antes: this.details(before),
        despues: this.details(after),
      });
      return view(after);
    });
  }

  private details(row: Row) {
    return {
      nombre: row.nombre,
      direccion: row.direccion,
      telefono: row.telefono,
      email: row.email,
      responsable: row.Responsable?.nombre ?? null,
    };
  }

  /** D-SUC-10 A: the branch whose orders the online store makes. Exactly one. */
  async serveStore(user: AuthenticatedUser, id: string) {
    const { businessId, db } = await this.actor(user, 'BRANCHES_MANAGE');
    return db.$transaction(async (tx) => {
      await this.lockBusiness(tx, businessId);
      const branch = await this.branch(tx, businessId, id);
      if (branch.estado !== 'ACTIVA') {
        throw new ConflictException('Solo una sucursal activa puede atender la tienda online.');
      }
      if (branch.atiendeTienda) return view(branch);
      const before = await tx.sucursal.findFirst({
        where: { atiendeTienda: true },
        select: { id: true, nombre: true },
      });
      await tx.sucursal.updateMany({
        where: { atiendeTienda: true },
        data: { atiendeTienda: false },
      });
      const after = await tx.sucursal.update({
        where: { id },
        data: { atiendeTienda: true },
        select: SELECT,
      });
      await recordAudit(tx, businessId, user.id, {
        accion: 'SUCURSAL_TIENDA_ONLINE',
        entidad: 'Sucursal',
        entidadId: id,
        antes: { sucursal: before?.nombre ?? null },
        despues: { sucursal: after.nombre },
      });
      return view(after);
    });
  }

  /** BR-SUC-006: what has to be solved before closing a branch. */
  private async pendingOf(tx: Tx, branch: Row) {
    // Whatever branch the Owner is looking at, the count is of the one they close.
    const [orders, lots, transfers] = await acrossBranches(() =>
      Promise.all([
        tx.pedido.count({
          where: { sucursalId: branch.id, estado: { notIn: [...FINISHED_ORDERS] } },
        }),
        tx.lote.count({ where: { cantidad: { gt: 0 }, Ubicacion: { sucursalId: branch.id } } }),
        tx.transferenciaStock.count({
          where: {
            estado: { notIn: [...FINISHED_TRANSFERS] },
            OR: [{ Origen: { sucursalId: branch.id } }, { Destino: { sucursalId: branch.id } }],
          },
        }),
      ]),
    );
    const pending: string[] = [];
    if (orders > 0)
      pending.push(orders === 1 ? '1 pedido sin terminar' : `${orders} pedidos sin terminar`);
    if (lots > 0) pending.push('mercadería en su depósito');
    if (transfers > 0) {
      pending.push(
        transfers === 1
          ? '1 transferencia de mercadería sin terminar'
          : `${transfers} transferencias de mercadería sin terminar`,
      );
    }
    return pending;
  }

  /** P-SUC-04. Its history stays; the code is not used again. */
  async deactivate(user: AuthenticatedUser, id: string) {
    const { businessId, db } = await this.actor(user, 'BRANCHES_MANAGE');
    return db.$transaction(async (tx) => {
      await this.lockBusiness(tx, businessId);
      const branch = await this.branch(tx, businessId, id);
      if (branch.estado === 'INACTIVA') return view(branch);
      if (branch.principal) {
        throw new ConflictException('La sucursal principal no se desactiva.');
      }
      if (branch.atiendeTienda) {
        throw new ConflictException(
          'Atiende la tienda online. Elegí antes otra sucursal para eso.',
        );
      }
      const pending = await this.pendingOf(tx, branch);
      if (pending.length > 0) {
        throw new ConflictException(`Antes de desactivarla, resolvé: ${inWords(pending)}.`);
      }
      return this.changeState(tx, businessId, user.id, branch, 'INACTIVA', 'SUCURSAL_DESACTIVADA');
    });
  }

  /** Opens a closed branch, or one left in read only, when the plan has room. */
  async reactivate(user: AuthenticatedUser, id: string) {
    const { businessId, db } = await this.actor(user, 'BRANCHES_MANAGE');
    return db.$transaction(async (tx) => {
      await this.lockBusiness(tx, businessId);
      const branch = await this.branch(tx, businessId, id);
      if (branch.estado === 'ACTIVA') return view(branch);
      await this.assertRoom(tx, businessId);
      return this.changeState(tx, businessId, user.id, branch, 'ACTIVA', 'SUCURSAL_ACTIVADA');
    });
  }

  private async changeState(
    tx: Tx,
    businessId: string,
    userId: string,
    before: Row,
    estado: 'ACTIVA' | 'INACTIVA',
    accion: 'SUCURSAL_ACTIVADA' | 'SUCURSAL_DESACTIVADA',
  ) {
    const after = await tx.sucursal.update({
      where: { id: before.id },
      data: { estado },
      select: SELECT,
    });
    await recordAudit(tx, businessId, userId, {
      accion,
      entidad: 'Sucursal',
      entidadId: before.id,
      antes: { estado: before.estado },
      despues: { estado },
    });
    return view(after);
  }

  async createPoint(user: AuthenticatedUser, branchId: string, dto: CreatePointOfSaleDto) {
    const { businessId, db } = await this.actor(user, 'BRANCHES_MANAGE');
    return db.$transaction(async (tx) => {
      await this.lockBusiness(tx, businessId);
      const branch = await this.branch(tx, businessId, branchId);
      if (branch.estado !== 'ACTIVA') throw new ConflictException('Esa sucursal no está activa.');
      if (branch.PuntoDeVenta.some((point) => point.codigo === dto.codigo)) {
        throw new ConflictException('Esa sucursal ya tiene un punto de venta con ese código.');
      }
      const point = await tx.puntoDeVenta.create({
        data: { businessId, sucursalId: branchId, codigo: dto.codigo, nombre: dto.nombre },
        select: { id: true, codigo: true, nombre: true, activo: true },
      });
      await recordAudit(tx, businessId, user.id, {
        accion: 'PUNTO_VENTA_CREADO',
        entidad: 'PuntoDeVenta',
        entidadId: point.id,
        despues: { sucursal: branch.nombre, codigo: point.codigo, nombre: point.nombre },
      });
      return point;
    });
  }

  async updatePoint(
    user: AuthenticatedUser,
    branchId: string,
    pointId: string,
    dto: UpdatePointOfSaleDto,
  ) {
    const { businessId, db } = await this.actor(user, 'BRANCHES_MANAGE');
    return db.$transaction(async (tx) => {
      await this.lockBusiness(tx, businessId);
      const branch = await this.branch(tx, businessId, branchId);
      const before = branch.PuntoDeVenta.find((point) => point.id === pointId);
      if (!before) throw new NotFoundException('No encontramos ese punto de venta.');
      const others = branch.PuntoDeVenta.filter((point) => point.activo && point.id !== pointId);
      if (dto.activo === false && others.length === 0) {
        throw new ConflictException('Cada sucursal necesita al menos un punto de venta activo.');
      }
      const after = await tx.puntoDeVenta.update({
        where: { id: pointId },
        data: { nombre: dto.nombre, activo: dto.activo },
        select: { id: true, codigo: true, nombre: true, activo: true },
      });
      await recordAudit(tx, businessId, user.id, {
        accion: 'PUNTO_VENTA_EDITADO',
        entidad: 'PuntoDeVenta',
        entidadId: pointId,
        antes: { nombre: before.nombre, activo: before.activo },
        despues: { nombre: after.nombre, activo: after.activo },
      });
      return after;
    });
  }

  /** SUC-V05: who works in each branch. */
  async people(user: AuthenticatedUser) {
    const { db } = await this.actor(user, 'BRANCH_ACCESS_MANAGE');
    const members = await db.membership.findMany({
      where: { status: 'ACTIVE' },
      select: {
        id: true,
        role: true,
        todasLasSucursales: true,
        User: { select: { nombre: true, email: true, usuarioId: true } },
        MembershipSucursal: { select: { sucursalId: true } },
      },
      orderBy: { createdAt: 'asc' },
    });
    return {
      personas: members.map((member) => ({
        membershipId: member.id,
        usuarioId: member.User.usuarioId,
        nombre: member.User.nombre || member.User.email,
        rol: member.role,
        // D-SUC-04: the Owner reaches all of them, always.
        fijo: member.role === 'OWNER',
        todas: member.role === 'OWNER' || member.todasLasSucursales,
        sucursalIds: member.MembershipSucursal.map((row) => row.sucursalId),
      })),
    };
  }

  /** P-SUC-02. Applies on that person's next request (BR-SUC-008). */
  async setMemberBranches(
    user: AuthenticatedUser,
    membershipId: string,
    dto: SetMemberBranchesDto,
  ) {
    const { businessId, db } = await this.actor(user, 'BRANCH_ACCESS_MANAGE');
    const wanted = dto.todas ? [] : [...new Set(dto.sucursalIds)];
    if (!dto.todas && wanted.length === 0) {
      throw new BadRequestException('Elegí al menos una sucursal, o «Todas».');
    }
    return db.$transaction(async (tx) => {
      const member = await tx.membership.findFirst({
        where: { id: membershipId, status: 'ACTIVE' },
        select: {
          id: true,
          role: true,
          todasLasSucursales: true,
          User: { select: { nombre: true } },
          MembershipSucursal: { select: { Sucursal: { select: { nombre: true } } } },
        },
      });
      if (!member) throw new NotFoundException('Esa persona no es parte del equipo.');
      if (member.role === 'OWNER') {
        throw new ConflictException('El Owner siempre trabaja en todas las sucursales.');
      }
      const branches = await tx.sucursal.findMany({
        where: { id: { in: wanted } },
        select: { id: true, nombre: true },
      });
      if (branches.length !== wanted.length) {
        throw new NotFoundException('No encontramos esa sucursal.');
      }
      await tx.membership.update({
        where: { id: membershipId },
        data: { todasLasSucursales: dto.todas },
      });
      await tx.membershipSucursal.deleteMany({ where: { membershipId } });
      if (wanted.length > 0) {
        await tx.membershipSucursal.createMany({
          data: wanted.map((sucursalId) => ({ businessId, membershipId, sucursalId })),
        });
      }
      await recordAudit(tx, businessId, user.id, {
        accion: 'SUCURSAL_PERSONAS',
        entidad: 'Membership',
        entidadId: membershipId,
        antes: {
          nombre: member.User.nombre,
          todas: member.todasLasSucursales,
          sucursales: member.MembershipSucursal.map((row) => row.Sucursal.nombre),
        },
        despues: {
          nombre: member.User.nombre,
          todas: dto.todas,
          sucursales: branches.map((branch) => branch.nombre),
        },
      });
      return { membershipId, todas: dto.todas, sucursalIds: wanted };
    });
  }
}
