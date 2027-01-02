import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, type EstadoTransferenciaStock } from '@prisma/client';
import { recordAudit, type AuditEntry } from '../auditoria/audit-catalog';
import type { AuthenticatedUser } from '../auth/auth.types';
import { hasCanonicalPermission, type RoleHolder } from '../authorization/canonical-permissions';
import {
  acrossBranches,
  currentBranchScope,
  runInBranchScope,
  visibleBranchIds,
  type BranchScope,
} from '../branches/branch-scope';
import { depositOf, lotsOf } from '../branches/branch-stock';
import { BusinessContextService } from '../business-context/business-context.service';
import { canSeeCost } from '../catalog/cost-visibility';
import { quantityProblem } from '../catalog/quantities';
import { CompanyScopedPrismaService } from '../prisma/company-scoped-prisma.service';
import type {
  ApproveTransferDto,
  CancelTransferDto,
  CreateStockTransferDto,
  ReceiveTransferDto,
  ResolveTransferDto,
  TransferReasonDto,
  TransferStepDto,
} from './dto/stock-transfer.dto';
import { InventoryService, type MovementNote } from './inventory.service';
import { reservedByProduct } from './reservations';
import {
  assertStep,
  samePersonProblem,
  settleDifference,
  settleReception,
  STEPS,
  type TransferStep,
} from './stock-transfer-rules';

type ScopedDb = ReturnType<CompanyScopedPrismaService['forCompany']>;
type Tx = Parameters<Parameters<ScopedDb['$transaction']>[0]>[0];

const PAGE = 50;
export const VIEWS = ['enviar', 'recibir', 'todas'] as const;
export type TransferListView = (typeof VIEWS)[number];

const END = { select: { id: true, Sucursal: { select: { id: true, nombre: true } } } } as const;
const PERSON = { select: { id: true, nombre: true } } as const;
const DETAIL = {
  id: true,
  numero: true,
  estado: true,
  version: true,
  nota: true,
  motivo: true,
  createdAt: true,
  updatedAt: true,
  despachadaAt: true,
  recibidaAt: true,
  solicitadaPorId: true,
  despachadaPorId: true,
  Origen: END,
  Destino: END,
  SolicitadaPor: PERSON,
  AprobadaPor: PERSON,
  DespachadaPor: PERSON,
  RecibidaPor: PERSON,
  Items: {
    orderBy: { id: 'asc' },
    select: {
      id: true,
      productoId: true,
      cantidadSolicitada: true,
      cantidadAprobada: true,
      Producto: { select: { nombre: true, codigoInterno: true, unidadBase: true } },
      Lotes: { orderBy: [{ vencimiento: 'asc' }, { id: 'asc' }] },
    },
  },
  Eventos: {
    orderBy: { createdAt: 'asc' },
    select: {
      id: true,
      desde: true,
      hacia: true,
      detalle: true,
      createdAt: true,
      usuarioId: true,
      Usuario: PERSON,
    },
  },
} satisfies Prisma.TransferenciaStockSelect;
type Detail = Prisma.TransferenciaStockGetPayload<{ select: typeof DETAIL }>;

interface Actor {
  businessId: string;
  usuarioId: string;
  isOwner: boolean;
  holder: RoleHolder;
  scope: BranchScope;
  db: ScopedDb;
}

/** What a step changes, besides the state. */
interface StepResult {
  hacia: EstadoTransferenciaStock;
  data?: Prisma.TransferenciaStockUncheckedUpdateInput;
  audit: AuditEntry['accion'];
  detalle?: Record<string, unknown>;
  motivo?: string;
}

const stepOf = (detalle: Prisma.JsonValue | null): unknown =>
  detalle && typeof detalle === 'object' && !Array.isArray(detalle) ? detalle.paso : undefined;
const receiversOf = (transfer: Detail) =>
  transfer.Eventos.filter((event) => stepOf(event.detalle) === 'recibir').map(
    (event) => event.usuarioId,
  );
const total = (values: Prisma.Decimal[]) =>
  values.reduce((sum, value) => sum.plus(value), new Prisma.Decimal(0));

/**
 * SSD-SUC-001 stage E3, P-SUC-07 — goods that go from one branch to another: ask, approve, prepare,
 * send, receive and solve what did not arrive well. Each step happens once (BR-SUC-033), in one
 * transaction with its stock, its history and its audit entry; the stock itself is written only by
 * InventoryService (D-INV-01).
 *
 * A transfer touches two branches, so these queries do not follow the one the person is looking at:
 * they run across branches and each step checks the end it needs (BR-SUC-009).
 */
@Injectable()
export class StockTransfersService {
  constructor(
    private readonly prismaFactory: CompanyScopedPrismaService,
    private readonly businessContext: BusinessContextService,
    private readonly inventory: InventoryService,
  ) {}

  private async actor(user: AuthenticatedUser): Promise<Actor> {
    const context = await this.businessContext.resolveForAuthenticatedUser(user);
    const scope = currentBranchScope(context.businessId);
    if (!scope) {
      throw new ConflictException('Para mover mercadería necesitás al menos dos sucursales.');
    }
    return {
      businessId: context.businessId,
      usuarioId: user.id,
      isOwner: context.role === 'OWNER',
      holder: context,
      scope,
      db: this.prismaFactory.forCompany(context.businessId),
    };
  }

  private reaches(actor: Actor, branchId: string | null | undefined): boolean {
    return actor.scope.allowed.some((branch) => branch.id === branchId);
  }

  /** The steps this person could take now: what the screen offers. The API checks each one again. */
  private stepsFor(actor: Actor, transfer: Detail): TransferStep[] {
    return (Object.keys(STEPS) as TransferStep[]).filter(
      (step) =>
        STEPS[step].from.includes(transfer.estado) && this.refusal(actor, step, transfer) === null,
    );
  }

  /** Why this person may not take the step; null when they may. */
  private refusal(actor: Actor, step: TransferStep, transfer: Detail): string | null {
    const rule = STEPS[step];
    const origin = this.reaches(actor, transfer.Origen.Sucursal?.id);
    const destination = this.reaches(actor, transfer.Destino.Sucursal?.id);
    const inPlace = {
      origen: origin,
      destino: destination,
      ambos: origin && destination,
      cualquiera: origin || destination,
    }[rule.end];
    if (!inPlace) {
      return {
        origen: 'Ese paso lo hace alguien de la sucursal que envía.',
        destino: 'Ese paso lo hace alguien de la sucursal que recibe.',
        ambos: 'La diferencia la resuelve alguien que trabaja en las dos sucursales.',
        cualquiera: 'Esa transferencia no es de tus sucursales.',
      }[rule.end];
    }
    if (!hasCanonicalPermission(actor.holder, rule.permission)) {
      return 'Tu perfil no permite ese paso.';
    }
    // §21.2: whoever asked for it cancels it, or whoever may approve it at the origin.
    const mayApprove = origin && hasCanonicalPermission(actor.holder, 'STOCK_TRANSFER_APPROVE');
    if (
      step === 'cancelar' &&
      transfer.solicitadaPorId !== actor.usuarioId &&
      !mayApprove &&
      !actor.isOwner
    ) {
      return 'La cancela quien la pidió o quien la aprueba.';
    }
    return samePersonProblem(
      step,
      {
        solicitadaPorId: transfer.solicitadaPorId,
        despachadaPorId: transfer.despachadaPorId,
        receivers: receiversOf(transfer),
      },
      actor,
    );
  }

  private view(actor: Actor, transfer: Detail) {
    const seesCost = canSeeCost(actor.holder);
    const { Origen, Destino, Items, Eventos, ...rest } = transfer;
    return {
      id: rest.id,
      numero: rest.numero,
      estado: rest.estado,
      version: rest.version,
      nota: rest.nota,
      motivo: rest.motivo,
      createdAt: rest.createdAt,
      updatedAt: rest.updatedAt,
      despachadaAt: rest.despachadaAt,
      recibidaAt: rest.recibidaAt,
      origen: Origen.Sucursal,
      destino: Destino.Sucursal,
      solicitadaPor: rest.SolicitadaPor,
      aprobadaPor: rest.AprobadaPor,
      despachadaPor: rest.DespachadaPor,
      recibidaPor: rest.RecibidaPor,
      pasos: this.stepsFor(actor, transfer),
      items: Items.map((item) => ({
        id: item.id,
        productoId: item.productoId,
        nombre: item.Producto.nombre,
        codigoInterno: item.Producto.codigoInterno,
        unidadBase: item.Producto.unidadBase,
        solicitado: Number(item.cantidadSolicitada),
        aprobado: item.cantidadAprobada === null ? null : Number(item.cantidadAprobada),
        despachado: Number(total(item.Lotes.map((lot) => lot.cantidad))),
        recibido: Number(total(item.Lotes.map((lot) => lot.cantidadRecibida))),
        daniado: Number(total(item.Lotes.map((lot) => lot.cantidadDaniada))),
        faltante: Number(total(item.Lotes.map((lot) => lot.cantidadFaltante))),
        lotes: item.Lotes.map((lot) => ({
          id: lot.id,
          numeroLote: lot.numeroLote,
          vencimiento: lot.vencimiento,
          cantidad: Number(lot.cantidad),
          recibido: Number(lot.cantidadRecibida),
          daniado: Number(lot.cantidadDaniada),
          faltante: Number(lot.cantidadFaltante),
          perdido: Number(lot.cantidadPerdida),
          aparecido: Number(lot.cantidadAparecida),
          devuelto: Number(lot.cantidadDevuelta),
          ...(seesCost
            ? { costoUnitario: lot.costoUnitario === null ? null : Number(lot.costoUnitario) }
            : {}),
        })),
      })),
      historial: Eventos.map((event) => ({
        id: event.id,
        desde: event.desde,
        hacia: event.hacia,
        detalle: event.detalle,
        createdAt: event.createdAt,
        usuario: event.Usuario,
      })),
    };
  }

  /** BR-SUC-009: a transfer between branches out of reach answers the same as one that does not exist. */
  private async find(
    reader: Pick<Tx, 'transferenciaStock'>,
    actor: Actor,
    id: string,
  ): Promise<Detail> {
    const transfer = await reader.transferenciaStock.findFirst({
      where: { id, businessId: actor.businessId },
      select: DETAIL,
    });
    const visible =
      transfer &&
      (this.reaches(actor, transfer.Origen.Sucursal?.id) ||
        this.reaches(actor, transfer.Destino.Sucursal?.id));
    if (!visible) throw new NotFoundException('No encontramos esa transferencia.');
    return transfer;
  }

  /**
   * The branches a person may ask for goods, by name only: asking a branch where one does not work is
   * the usual case, and its stock is still not shown.
   */
  async branches(user: AuthenticatedUser) {
    const actor = await this.actor(user);
    const rows = await actor.db.sucursal.findMany({
      where: { businessId: actor.businessId, estado: { not: 'INACTIVA' } },
      select: { id: true, nombre: true, estado: true },
      orderBy: [{ principal: 'desc' }, { codigo: 'asc' }],
    });
    return {
      sucursales: rows.map((row) => ({
        id: row.id,
        nombre: row.nombre,
        propia: this.reaches(actor, row.id),
        puedeRecibir: row.estado === 'ACTIVA',
      })),
    };
  }

  /** SUC-V06: «Para enviar», «Para recibir» and «Todas», of the branches the person looks at. */
  async list(user: AuthenticatedUser, vista: TransferListView, page: number) {
    const actor = await this.actor(user);
    const branches = { sucursalId: { in: visibleBranchIds(actor.businessId) ?? [] } };
    const toSend: Prisma.TransferenciaStockWhereInput = {
      estado: { in: ['SOLICITADA', 'APROBADA', 'PREPARANDO'] },
      Origen: branches,
    };
    const toReceive: Prisma.TransferenciaStockWhereInput = {
      estado: { in: ['EN_TRANSITO', 'RECIBIDA_PARCIAL'] },
      Destino: branches,
    };
    const all: Prisma.TransferenciaStockWhereInput = {
      OR: [{ Origen: branches }, { Destino: branches }],
    };
    const where = { enviar: toSend, recibir: toReceive, todas: all }[vista];
    const [rows, enviar, recibir, todas] = await Promise.all([
      actor.db.transferenciaStock.findMany({
        where,
        // What waits goes oldest first; the whole list, newest first.
        orderBy: { numero: vista === 'todas' ? 'desc' : 'asc' },
        skip: (page - 1) * PAGE,
        take: PAGE,
        select: {
          id: true,
          numero: true,
          estado: true,
          createdAt: true,
          updatedAt: true,
          Origen: END,
          Destino: END,
          Items: { select: { cantidadSolicitada: true, cantidadAprobada: true } },
        },
      }),
      actor.db.transferenciaStock.count({ where: toSend }),
      actor.db.transferenciaStock.count({ where: toReceive }),
      actor.db.transferenciaStock.count({ where: all }),
    ]);
    return {
      filas: rows.map(({ Origen, Destino, Items, ...row }) => ({
        ...row,
        origen: Origen.Sucursal,
        destino: Destino.Sucursal,
        productos: Items.length,
        unidades: Number(
          total(Items.map((item) => item.cantidadAprobada ?? item.cantidadSolicitada)),
        ),
      })),
      cantidades: { enviar, recibir, todas },
      pagina: page,
      porPagina: PAGE,
    };
  }

  async get(user: AuthenticatedUser, id: string) {
    const actor = await this.actor(user);
    return acrossBranches(async () => this.view(actor, await this.find(actor.db, actor, id)));
  }

  /** The audit entry of a step carries the branch where it was taken (§31). */
  private audit(tx: Tx, actor: Actor, branchId: string | undefined, entry: AuditEntry) {
    const scope = { ...actor.scope, selected: branchId ?? null };
    return runInBranchScope(
      scope,
      async () => await recordAudit(tx, actor.businessId, actor.usuarioId, entry),
    );
  }

  /** One at a time per business: the number, and what is promised of the same stock. */
  private async lockBusiness(tx: Tx, businessId: string) {
    await tx.$queryRaw`SELECT "id" FROM "Empresa" WHERE "id" = ${businessId} FOR UPDATE`;
  }

  /** BR-SUC-032: two different deposits of this business, and the one that receives is open. */
  private async endsOf(tx: Tx, actor: Actor, dto: CreateStockTransferDto) {
    if (dto.origenSucursalId === dto.destinoSucursalId) {
      throw new BadRequestException('Elegí dos sucursales distintas.');
    }
    if (!this.reaches(actor, dto.origenSucursalId) && !this.reaches(actor, dto.destinoSucursalId)) {
      throw new NotFoundException('No encontramos esa sucursal.');
    }
    const branches = await tx.sucursal.findMany({
      where: { id: { in: [dto.origenSucursalId, dto.destinoSucursalId] } },
      select: { id: true, nombre: true, estado: true },
    });
    const origin = branches.find((branch) => branch.id === dto.origenSucursalId);
    const destination = branches.find((branch) => branch.id === dto.destinoSucursalId);
    if (!origin || !destination) throw new NotFoundException('No encontramos esa sucursal.');
    if (origin.estado === 'INACTIVA') {
      throw new ConflictException(`${origin.nombre} está desactivada.`);
    }
    // §36.4: a branch in read only may empty its stock, not fill it.
    if (destination.estado !== 'ACTIVA') {
      throw new ConflictException(`${destination.nombre} no está activa: no puede recibir.`);
    }
    return {
      origin,
      destination,
      originId: await depositOf(tx, actor.businessId, origin.id),
      destinationId: await depositOf(tx, actor.businessId, destination.id),
    };
  }

  private async assertProducts(tx: Tx, items: CreateStockTransferDto['items']) {
    const ids = items.map((item) => item.productoId);
    if (new Set(ids).size !== ids.length) {
      throw new BadRequestException('Hay un producto repetido.');
    }
    const products = await tx.producto.findMany({
      where: { id: { in: ids }, activo: true },
      select: { id: true, nombre: true, unidadBase: true },
    });
    for (const item of items) {
      const product = products.find((candidate) => candidate.id === item.productoId);
      if (!product) throw new NotFoundException('No encontramos uno de los productos.');
      const problem = quantityProblem(product.unidadBase, item.cantidad);
      if (problem) throw new BadRequestException(`${product.nombre}: ${problem}`);
    }
  }

  async create(user: AuthenticatedUser, dto: CreateStockTransferDto) {
    const actor = await this.actor(user);
    const { businessId, usuarioId, db } = actor;
    return acrossBranches(() =>
      db.$transaction(async (tx) => {
        await this.lockBusiness(tx, businessId);
        const repeated = await this.repeatedStep(tx, dto.idempotencyKey, 'pedir');
        if (repeated) return this.view(actor, await this.find(tx, actor, repeated));
        const { origin, destination, originId, destinationId } = await this.endsOf(tx, actor, dto);
        await this.assertProducts(tx, dto.items);
        const last = await tx.transferenciaStock.aggregate({
          where: { businessId },
          _max: { numero: true },
        });
        const numero = (last._max.numero ?? 0) + 1;
        const { id } = await tx.transferenciaStock.create({
          data: {
            businessId,
            numero,
            origenId: originId!,
            destinoId: destinationId!,
            nota: dto.nota?.trim() || null,
            solicitadaPorId: usuarioId,
          },
          select: { id: true },
        });
        await tx.transferenciaStockItem.createMany({
          data: dto.items.map((item) => ({
            businessId,
            transferenciaId: id,
            productoId: item.productoId,
            cantidadSolicitada: item.cantidad,
          })),
        });
        await tx.transferenciaStockEvento.create({
          data: {
            businessId,
            transferenciaId: id,
            hacia: 'SOLICITADA',
            usuarioId,
            detalle: { paso: 'pedir' },
            idempotencyKey: dto.idempotencyKey,
          },
        });
        const branch = this.reaches(actor, destination.id) ? destination.id : origin.id;
        await this.audit(tx, actor, branch, {
          accion: 'TRANSFERENCIA_STOCK_PEDIDA',
          entidad: 'TransferenciaStock',
          entidadId: id,
          despues: {
            numero,
            origen: origin.nombre,
            destino: destination.nombre,
            productos: dto.items.length,
          },
        });
        return this.view(actor, await this.find(tx, actor, id));
      }),
    );
  }

  /** §17: a retry with the same key answers what the first one did. The transfer it was about. */
  private async repeatedStep(
    tx: Tx,
    idempotencyKey: string,
    step: string,
    transferId?: string,
  ): Promise<string | null> {
    const event = await tx.transferenciaStockEvento.findFirst({
      where: { idempotencyKey },
      select: { transferenciaId: true, detalle: true },
    });
    if (!event) return null;
    const same = !transferId || event.transferenciaId === transferId;
    if (!same || stepOf(event.detalle) !== step) {
      throw new ConflictException('Esa clave ya se usó en otra operación.');
    }
    return event.transferenciaId;
  }

  /**
   * One step: locks the transfer, checks who, where and when, lets `work` move the stock, and writes
   * the new state with its history. Two people at once: the second finds a newer version.
   */
  private async step(
    user: AuthenticatedUser,
    id: string,
    step: TransferStep,
    dto: TransferStepDto,
    work: (tx: Tx, transfer: Detail, actor: Actor) => Promise<StepResult>,
  ) {
    const actor = await this.actor(user);
    const { businessId, usuarioId, db } = actor;
    return acrossBranches(() =>
      db.$transaction(async (tx) => {
        // Empresa → transfer → lots, always in this order (§30).
        if (step === 'aprobar') await this.lockBusiness(tx, businessId);
        await tx.$queryRaw`SELECT "id" FROM "TransferenciaStock" WHERE "businessId" = ${businessId} AND "id" = ${id} FOR UPDATE`;
        const transfer = await this.find(tx, actor, id);
        if (await this.repeatedStep(tx, dto.idempotencyKey, step, id)) {
          return this.view(actor, transfer);
        }
        const refusal = this.refusal(actor, step, transfer);
        if (refusal) throw new ForbiddenException(refusal);
        assertStep(step, transfer, dto.version);
        const result = await work(tx, transfer, actor);
        await tx.transferenciaStock.update({
          where: { id },
          data: { ...result.data, estado: result.hacia, version: { increment: 1 } },
        });
        await tx.transferenciaStockEvento.create({
          data: {
            businessId,
            transferenciaId: id,
            desde: transfer.estado,
            hacia: result.hacia,
            usuarioId,
            detalle: {
              paso: step,
              ...result.detalle,
              ...(result.motivo ? { motivo: result.motivo } : {}),
            } as Prisma.InputJsonValue,
            idempotencyKey: dto.idempotencyKey,
          },
        });
        const end = STEPS[step].end === 'destino' ? transfer.Destino : transfer.Origen;
        await this.audit(tx, actor, end.Sucursal?.id, {
          accion: result.audit,
          entidad: 'TransferenciaStock',
          entidadId: id,
          antes: { estado: transfer.estado },
          despues: { numero: transfer.numero, estado: result.hacia, ...result.detalle },
          motivo: result.motivo,
        });
        return this.view(actor, await this.find(tx, actor, id));
      }),
    );
  }

  /** What the origin has free of each product: not promised to an order or to another transfer. */
  private async freeAtOrigin(tx: Tx, transfer: Detail, productIds: string[]) {
    const of = { ubicacionId: transfer.Origen.id };
    const lots = await tx.lote.findMany({
      where: { productoId: { in: productIds }, ...lotsOf(of) },
      select: { productoId: true, cantidad: true },
    });
    const reserved = await reservedByProduct(tx, of, productIds, { transferId: transfer.id });
    const free = new Map(
      productIds.map((id) => [id, new Prisma.Decimal(0).minus(reserved.get(id) ?? 0)]),
    );
    for (const lot of lots) free.set(lot.productoId, free.get(lot.productoId)!.plus(lot.cantidad));
    return { free, reserved, of };
  }

  /** BR-SUC-033: from here the units are promised, and nobody else at the origin sells them. */
  approve(user: AuthenticatedUser, id: string, dto: ApproveTransferDto) {
    return this.step(user, id, 'aprobar', dto, async (tx, transfer) => {
      const chosen = new Map((dto.items ?? []).map((item) => [item.itemId, item.aprobado]));
      if ([...chosen.keys()].some((itemId) => !transfer.Items.some((i) => i.id === itemId))) {
        throw new BadRequestException('Uno de los productos no es de esta transferencia.');
      }
      const items = transfer.Items.map((item) => ({
        ...item,
        quantity: new Prisma.Decimal(chosen.get(item.id) ?? item.cantidadSolicitada),
      }));
      if (items.every((item) => item.quantity.isZero())) {
        throw new BadRequestException('No aprobaste ningún producto: rechazala, con el motivo.');
      }
      const ids = items.map((item) => item.productoId);
      const { free } = await this.freeAtOrigin(tx, transfer, ids);
      for (const item of items) {
        const { nombre, unidadBase } = item.Producto;
        if (item.quantity.gt(item.cantidadSolicitada)) {
          throw new BadRequestException(
            `${nombre}: pidieron ${item.cantidadSolicitada.toString()}; no podés aprobar más.`,
          );
        }
        const problem = item.quantity.isZero()
          ? null
          : quantityProblem(unidadBase, item.quantity.toNumber());
        if (problem) throw new BadRequestException(`${nombre}: ${problem}`);
        const available = Prisma.Decimal.max(free.get(item.productoId)!, 0);
        if (item.quantity.gt(available)) {
          throw new BadRequestException(
            `${nombre}: en ${transfer.Origen.Sucursal?.nombre ?? 'el origen'} hay ${available.toString()} sin reservar.`,
          );
        }
        await tx.transferenciaStockItem.update({
          where: { id: item.id },
          data: { cantidadAprobada: item.quantity },
        });
      }
      return {
        hacia: 'APROBADA',
        data: { aprobadaPorId: user.id },
        audit: 'TRANSFERENCIA_STOCK_APROBADA',
        detalle: {
          productos: items.map((item) => ({
            nombre: item.Producto.nombre,
            pedido: item.cantidadSolicitada.toNumber(),
            aprobado: item.quantity.toNumber(),
          })),
        },
      };
    });
  }

  reject(user: AuthenticatedUser, id: string, dto: TransferReasonDto) {
    const motivo = this.reason(dto.motivo);
    return this.step(user, id, 'rechazar', dto, async () => ({
      hacia: 'RECHAZADA',
      data: { motivo },
      audit: 'TRANSFERENCIA_STOCK_RECHAZADA',
      motivo,
    }));
  }

  prepare(user: AuthenticatedUser, id: string, dto: TransferStepDto) {
    return this.step(user, id, 'preparar', dto, async () => ({
      hacia: 'PREPARANDO',
      audit: 'TRANSFERENCIA_STOCK_PREPARANDO',
    }));
  }

  /** Releases what it held. After it was sent it is not cancelled: it comes back with another one. */
  cancel(user: AuthenticatedUser, id: string, dto: CancelTransferDto) {
    const motivo = dto.motivo?.trim() || undefined;
    return this.step(user, id, 'cancelar', dto, async () => ({
      hacia: 'CANCELADA',
      data: { motivo: motivo ?? null },
      audit: 'TRANSFERENCIA_STOCK_CANCELADA',
      motivo,
    }));
  }

  private note(transfer: Detail, userId: string, what: string): MovementNote {
    return {
      cause: 'TRANSFERENCIA',
      reason: `Transferencia #${transfer.numero}: ${what}`,
      referenceId: transfer.id,
      userId,
    };
  }

  /**
   * The units leave the origin, first expiring first, each at the product's average cost of today
   * (BR-SUC-036). From here they live in the transfer, in no lot (BR-SUC-035).
   */
  dispatch(user: AuthenticatedUser, id: string, dto: TransferStepDto) {
    return this.step(user, id, 'despachar', dto, async (tx, transfer, actor) => {
      const items = transfer.Items.filter((item) => item.cantidadAprobada?.gt(0));
      const ids = items.map((item) => item.productoId);
      const { free, reserved, of } = await this.freeAtOrigin(tx, transfer, ids);
      const { reason } = this.note(transfer, user.id, 'salida');
      // By product, so two operations over the same ones never wait for each other.
      items.sort((a, b) => a.productoId.localeCompare(b.productoId));
      for (const item of items) {
        const available = Prisma.Decimal.max(free.get(item.productoId)!, 0);
        if (item.cantidadAprobada!.gt(available)) {
          throw new ConflictException(
            `${item.Producto.nombre}: se aprobaron ${item.cantidadAprobada!.toString()} y quedan ${available.toString()}. Cancelala y pedí de nuevo.`,
          );
        }
        const { taken } = await this.inventory.takeStock(
          tx,
          actor.businessId,
          item.productoId,
          item.cantidadAprobada!.toNumber(),
          reason,
          'TRANSFERENCIA',
          transfer.id,
          user.id,
          of,
          reserved.get(item.productoId) ?? 0,
        );
        await tx.transferenciaStockLote.createMany({
          data: taken.map((lot) => ({
            businessId: actor.businessId,
            itemId: item.id,
            loteOrigenId: lot.lotId,
            numeroLote: lot.lotNumber,
            vencimiento: lot.expiry,
            cantidad: lot.quantity,
            costoUnitario: lot.unitCost,
          })),
        });
      }
      return {
        hacia: 'EN_TRANSITO',
        data: { despachadaPorId: user.id, despachadaAt: new Date() },
        audit: 'TRANSFERENCIA_STOCK_DESPACHADA',
        detalle: {
          productos: items.map((item) => ({
            nombre: item.Producto.nombre,
            enviado: item.cantidadAprobada!.toNumber(),
          })),
        },
      };
    });
  }

  /**
   * BR-SUC-044: the units enter the destination with their own lot number and expiry, at the cost they
   * left with, and without touching the product's average cost (BR-SUC-036).
   */
  private async enterDestination(
    tx: Tx,
    businessId: string,
    transfer: Detail,
    sent: { productId: string; lot: Detail['Items'][number]['Lotes'][number] },
    quantity: Prisma.Decimal,
    movement: MovementNote,
  ) {
    const { productId, lot } = sent;
    const numbers = [lot.numeroLote, `${lot.numeroLote}-T${transfer.numero}`];
    const existing = await tx.lote.findMany({
      where: {
        productoId: productId,
        ubicacionId: transfer.Destino.id,
        numeroLote: { in: numbers },
      },
      select: { id: true, numeroLote: true, vencimiento: true },
    });
    // The same number with another expiry is other goods: they do not mix.
    const same = existing.find(
      (candidate) => candidate.vencimiento?.getTime() === lot.vencimiento?.getTime(),
    );
    if (same) {
      await this.inventory.returnToLots(
        tx,
        businessId,
        [
          {
            productId,
            lotId: same.id,
            quantity: quantity.toNumber(),
            unitCost: lot.costoUnitario,
          },
        ],
        movement,
      );
      return;
    }
    await this.inventory.receiveIntoNewLot(
      tx,
      businessId,
      {
        productId,
        lotNumber: existing.length === 0 ? numbers[0] : numbers[1],
        expiry: lot.vencimiento,
        quantity,
        unitCost: lot.costoUnitario,
        receptionId: null,
        locationId: transfer.Destino.id,
      },
      movement,
    );
  }

  /** Two entries of the same lot into one deposit go one after the other. */
  private async lockDeposit(tx: Tx, businessId: string, id: string) {
    await tx.$queryRaw`SELECT "id" FROM "Ubicacion" WHERE "businessId" = ${businessId} AND "id" = ${id} FOR UPDATE`;
  }

  private sentLots(transfer: Detail) {
    return transfer.Items.flatMap((item) =>
      item.Lotes.map((lot) => ({ productId: item.productoId, item, lot })),
    );
  }

  private reason(motivo: string | undefined): string {
    const text = motivo?.trim();
    if (!text) throw new BadRequestException('Escribí el motivo.');
    return text;
  }

  receive(user: AuthenticatedUser, id: string, dto: ReceiveTransferDto) {
    return this.step(user, id, 'recibir', dto, async (tx, transfer, actor) => {
      const sent = this.sentLots(transfer);
      const { changes, estado, hasDifference } = settleReception(
        sent.map(({ lot }) => lot),
        dto.lotes,
      );
      const motivo = hasDifference ? this.reason(dto.motivo) : dto.motivo?.trim() || undefined;
      await this.lockDeposit(tx, actor.businessId, transfer.Destino.id);
      const movement = this.note(transfer, user.id, 'entrada');
      for (const change of changes) {
        const line = sent.find(({ lot }) => lot.id === change.lotId)!;
        const problem = [change.recibido, change.daniado, change.faltante]
          .filter((quantity) => quantity.gt(0))
          .map((quantity) => quantityProblem(line.item.Producto.unidadBase, quantity.toNumber()))
          .find(Boolean);
        if (problem) {
          throw new BadRequestException(`${line.item.Producto.nombre}: ${problem}`);
        }
        await tx.transferenciaStockLote.update({
          where: { id: change.lotId },
          data: {
            cantidadRecibida: { increment: change.recibido },
            cantidadDaniada: { increment: change.daniado },
            cantidadFaltante: { increment: change.faltante },
          },
        });
        if (change.recibido.gt(0)) {
          await this.enterDestination(
            tx,
            actor.businessId,
            transfer,
            line,
            change.recibido,
            movement,
          );
        }
      }
      return {
        hacia: estado,
        data: { recibidaPorId: user.id, recibidaAt: new Date() },
        audit: 'TRANSFERENCIA_STOCK_RECIBIDA',
        motivo,
        detalle: {
          recibido: total(changes.map((change) => change.recibido)).toNumber(),
          daniado: total(changes.map((change) => change.daniado)).toNumber(),
          faltante: total(changes.map((change) => change.faltante)).toNumber(),
        },
      };
    });
  }

  /**
   * BR-SUC-038: what came damaged or never came is lost, turned up at the destination or went back to
   * the origin. What is lost already left the stock when it was sent: no movement repeats it.
   */
  resolve(user: AuthenticatedUser, id: string, dto: ResolveTransferDto) {
    const motivo = this.reason(dto.motivo);
    return this.step(user, id, 'resolver', dto, async (tx, transfer, actor) => {
      const sent = this.sentLots(transfer);
      const solutions = settleDifference(
        sent.map(({ lot }) => lot),
        dto.lotes,
      );
      await this.lockDeposit(tx, actor.businessId, transfer.Destino.id);
      for (const solution of solutions) {
        const line = sent.find(({ lot }) => lot.id === solution.lotId)!;
        const { perdido, aparecido, devuelto } = solution;
        await tx.transferenciaStockLote.update({
          where: { id: solution.lotId },
          data: {
            cantidadPerdida: perdido,
            cantidadAparecida: aparecido,
            cantidadDevuelta: devuelto,
          },
        });
        if (aparecido.gt(0)) {
          await this.enterDestination(
            tx,
            actor.businessId,
            transfer,
            line,
            aparecido,
            this.note(transfer, user.id, 'apareció en el destino'),
          );
        }
        if (devuelto.gt(0)) {
          await this.inventory.returnToLots(
            tx,
            actor.businessId,
            [
              {
                productId: line.productId,
                lotId: line.lot.loteOrigenId,
                quantity: devuelto.toNumber(),
                unitCost: line.lot.costoUnitario,
              },
            ],
            this.note(transfer, user.id, 'volvió al origen'),
          );
        }
      }
      return {
        hacia: 'CERRADA',
        data: { motivo },
        audit: 'TRANSFERENCIA_STOCK_RESUELTA',
        motivo,
        detalle: {
          perdido: total(solutions.map((solution) => solution.perdido)).toNumber(),
          aparecido: total(solutions.map((solution) => solution.aparecido)).toNumber(),
          devuelto: total(solutions.map((solution) => solution.devuelto)).toNumber(),
        },
      };
    });
  }
}
