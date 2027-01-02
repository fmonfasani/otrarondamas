import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Prisma } from '@prisma/client';
import { CompanyScopedPrismaService } from '../prisma/company-scoped-prisma.service';
import { BusinessContextService } from '../business-context/business-context.service';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { ApprovedDossierGuard } from '../dossier/guards/approved-dossier.guard';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CanonicalPermission } from '../authorization/canonical-permission.decorator';
import { recordAudit, type AuditAction } from '../auditoria/audit-catalog';
import { canSeeCost } from '../catalog/cost-visibility';
import type { RoleHolder } from '../authorization/canonical-permissions';
import { ComboDto } from './dto/combo.dto';
import { comboWindow } from './combo-price';
import { COMBO_INCLUDE, availableUnits, comboRow, type ComboWithParts } from './combo-reader';

type CompanyScopedClient = ReturnType<CompanyScopedPrismaService['forCompany']>;
type CompanyScopedTx = Parameters<Parameters<CompanyScopedClient['$transaction']>[0]>[0];

const STATES = { activos: 'ACTIVO', pausados: 'PAUSADO', terminados: 'TERMINADO' } as const;

/**
 * SSD-CAT-COMBO-001 — the business's combos: several products sold together at one price. Everyone
 * who sees the offers sees them (CATALOG_VIEW); who holds PROMOTIONS_MANAGE (Owner and Admin, like
 * offers, D-COMBO-14) arms, changes, pauses, reactivates and ends them. Costs and profit only for
 * who may see costs (BR-COMBO-016). Every change is in the audit trail (BR-COMBO-015).
 */
@ApiTags('combos')
@ApiBearerAuth()
@Controller('combos')
@UseGuards(ApprovedDossierGuard)
export class CombosController {
  constructor(
    private readonly prismaFactory: CompanyScopedPrismaService,
    private readonly businessContext: BusinessContextService,
  ) {}

  private async contextOf(user: AuthenticatedUser) {
    const context = await this.businessContext.resolveForAuthenticatedUser(user);
    const companyId = await this.businessContext.resolveCompanyId(context.businessId);
    return { companyId, holder: context, db: this.prismaFactory.forCompany(companyId) };
  }

  private async rows(
    db: Parameters<typeof availableUnits>[0],
    combos: ComboWithParts[],
    holder: RoleHolder,
  ) {
    const ids = [...new Set(combos.flatMap((c) => c.ComboComponente.map((p) => p.productoId)))];
    const available = await availableUnits(db, 'VISIBLE', ids);
    const now = new Date();
    return combos.map((c) => comboRow(c, available, now, canSeeCost(holder)));
  }

  @CanonicalPermission('CATALOG_VIEW')
  @Get()
  async list(
    @CurrentUser() user: AuthenticatedUser,
    @Query('estado') estado?: string,
    @Query('q') q?: string,
  ) {
    const { db, holder } = await this.contextOf(user);
    const state = STATES[(estado ?? '') as keyof typeof STATES];
    const text = q?.trim().slice(0, 80);
    const combos = await db.combo.findMany({
      where: {
        ...(state ? { estado: state } : {}),
        ...(text
          ? {
              OR: [
                { nombre: { contains: text, mode: 'insensitive' } },
                {
                  ComboComponente: {
                    some: { Producto: { nombre: { contains: text, mode: 'insensitive' } } },
                  },
                },
              ],
            }
          : {}),
      },
      include: COMBO_INCLUDE,
      orderBy: [{ updatedAt: 'desc' }],
      take: 200,
    });
    return this.rows(db, combos, holder);
  }

  @CanonicalPermission('PROMOTIONS_MANAGE')
  @Post()
  async create(@Body() dto: ComboDto, @CurrentUser() user: AuthenticatedUser) {
    const { companyId, db, holder } = await this.contextOf(user);
    const checked = await this.check(db, dto);
    const saved = await db.$transaction(async (tx: CompanyScopedTx) => {
      const combo = await tx.combo.create({
        data: { businessId: companyId, usuarioId: user.id, ...checked.data },
      });
      await tx.comboComponente.createMany({
        data: checked.parts.map((p) => ({ businessId: companyId, comboId: combo.id, ...p })),
      });
      await this.audit(tx, companyId, user.id, 'COMBO_CREADO', combo.id, null, checked.summary);
      return tx.combo.findUniqueOrThrow({ where: { id: combo.id }, include: COMBO_INCLUDE });
    });
    return (await this.rows(db, [saved], holder))[0];
  }

  @CanonicalPermission('PROMOTIONS_MANAGE')
  @Put(':id')
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ComboDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const { companyId, db, holder } = await this.contextOf(user);
    const checked = await this.check(db, dto);
    const saved = await db.$transaction(async (tx: CompanyScopedTx) => {
      const before = await tx.combo.findFirst({ where: { id }, include: COMBO_INCLUDE });
      if (!before) throw new NotFoundException('Combo no encontrado');
      if (before.estado === 'TERMINADO') {
        throw new ConflictException('Ese combo ya terminó: armá uno nuevo.');
      }
      // §30: a change made by someone else since the panel read it is not overwritten.
      if (dto.leidoEn && before.updatedAt.getTime() !== new Date(dto.leidoEn).getTime()) {
        throw new ConflictException('Alguien cambió este combo mientras lo editabas. Recargá.');
      }
      await tx.combo.update({ where: { id }, data: checked.data });
      await tx.comboComponente.deleteMany({ where: { comboId: id } });
      await tx.comboComponente.createMany({
        data: checked.parts.map((p) => ({ businessId: companyId, comboId: id, ...p })),
      });
      const previous = summaryOf(before);
      await this.audit(tx, companyId, user.id, 'COMBO_EDITADO', id, previous, checked.summary);
      return tx.combo.findUniqueOrThrow({ where: { id }, include: COMBO_INCLUDE });
    });
    return (await this.rows(db, [saved], holder))[0];
  }

  @CanonicalPermission('PROMOTIONS_MANAGE')
  @Post(':id/pausar')
  @HttpCode(200)
  pause(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.move(user, id, ['ACTIVO'], 'PAUSADO', 'COMBO_PAUSADO');
  }

  @CanonicalPermission('PROMOTIONS_MANAGE')
  @Post(':id/reactivar')
  @HttpCode(200)
  reactivate(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.move(user, id, ['PAUSADO'], 'ACTIVO', 'COMBO_REACTIVADO');
  }

  @CanonicalPermission('PROMOTIONS_MANAGE')
  @Post(':id/terminar')
  @HttpCode(200)
  end(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.move(user, id, ['ACTIVO', 'PAUSADO'], 'TERMINADO', 'COMBO_TERMINADO');
  }

  @CanonicalPermission('PROMOTIONS_MANAGE')
  @Post(':id/publicar')
  @HttpCode(200)
  publish(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.publishing(user, id, true);
  }

  @CanonicalPermission('PROMOTIONS_MANAGE')
  @Post(':id/despublicar')
  @HttpCode(200)
  unpublish(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.publishing(user, id, false);
  }

  /** BR-COMBO-018: puts the combo in the store or takes it out, with its audit row. */
  private async publishing(user: AuthenticatedUser, id: string, publicado: boolean) {
    const { companyId, db, holder } = await this.contextOf(user);
    const saved = await db.$transaction(async (tx: CompanyScopedTx) => {
      const combo = await tx.combo.findFirst({ where: { id }, include: COMBO_INCLUDE });
      if (!combo) throw new NotFoundException('Combo no encontrado');
      if (combo.estado === 'TERMINADO') throw new ConflictException('Ese combo ya terminó.');
      if (combo.publicado !== publicado) {
        await tx.combo.update({ where: { id }, data: { publicado } });
        await this.audit(
          tx,
          companyId,
          user.id,
          publicado ? 'COMBO_PUBLICADO' : 'COMBO_DESPUBLICADO',
          id,
          { nombre: combo.nombre, publicado: combo.publicado },
          { nombre: combo.nombre, publicado },
        );
      }
      return tx.combo.findUniqueOrThrow({ where: { id }, include: COMBO_INCLUDE });
    });
    return (await this.rows(db, [saved], holder))[0];
  }

  /** §21: a change of state, with its audit row, in one transaction. */
  private async move(
    user: AuthenticatedUser,
    id: string,
    from: Array<'ACTIVO' | 'PAUSADO'>,
    to: 'ACTIVO' | 'PAUSADO' | 'TERMINADO',
    accion: AuditAction,
  ) {
    const { companyId, db, holder } = await this.contextOf(user);
    const saved = await db.$transaction(async (tx: CompanyScopedTx) => {
      const combo = await tx.combo.findFirst({ where: { id }, include: COMBO_INCLUDE });
      if (!combo) throw new NotFoundException('Combo no encontrado');
      if (!from.includes(combo.estado as 'ACTIVO' | 'PAUSADO')) {
        throw new ConflictException(
          combo.estado === 'TERMINADO' ? 'Ese combo ya terminó.' : 'Ese combo ya está así.',
        );
      }
      if (to === 'ACTIVO' && combo.ComboComponente.some((c) => !c.Producto.activo)) {
        throw new ConflictException(
          'Un producto del combo está inactivo: editá el combo antes de reactivarlo.',
        );
      }
      await tx.combo.update({
        where: { id },
        data: { estado: to, ...(to === 'TERMINADO' ? { terminadoEn: new Date() } : {}) },
      });
      await this.audit(
        tx,
        companyId,
        user.id,
        accion,
        id,
        { nombre: combo.nombre, estado: combo.estado },
        { nombre: combo.nombre, estado: to },
      );
      return tx.combo.findUniqueOrThrow({ where: { id }, include: COMBO_INCLUDE });
    });
    return (await this.rows(db, [saved], holder))[0];
  }

  /**
   * BR-COMBO-001/002/004/005: the combo's rules, with the products read through the business's
   * client (another business's id is not found). Returns what to store.
   */
  private async check(db: Pick<CompanyScopedTx, 'producto'>, dto: ComboDto) {
    const nombre = dto.nombre.trim();
    if (!nombre) throw new BadRequestException('Poné un nombre de hasta 80 letras.');
    if (dto.tipo === 'PRECIO' && dto.precio === undefined) {
      throw new BadRequestException('Poné el precio total del combo.');
    }
    if (dto.tipo === 'PORCENTAJE' && dto.descuentoPorcentaje === undefined) {
      throw new BadRequestException('Poné el porcentaje de descuento del combo.');
    }
    if (dto.desde && dto.hasta && dto.hasta < dto.desde) {
      throw new BadRequestException('El combo termina antes de empezar.');
    }
    const window = comboWindow(dto.desde, dto.hasta);
    if (window.hasta && window.hasta <= new Date()) {
      throw new BadRequestException('Ese combo ya habría terminado: elegí días que no pasaron.');
    }
    // One line per product: the same product twice adds up.
    const byProduct = new Map<string, Prisma.Decimal>();
    for (const part of dto.componentes) {
      const before = byProduct.get(part.productoId) ?? new Prisma.Decimal(0);
      byProduct.set(part.productoId, before.plus(part.cantidad));
    }
    const ids = [...byProduct.keys()];
    const products = await db.producto.findMany({
      where: { id: { in: ids }, activo: true, suspendidoAt: null },
      select: { id: true, nombre: true, unidadBase: true },
    });
    if (products.length !== ids.length) throw new NotFoundException('Producto no encontrado');
    for (const p of products) {
      const quantity = byProduct.get(p.id) as Prisma.Decimal;
      if (p.unidadBase !== 'KILOGRAMO' && p.unidadBase !== 'LITRO' && p.unidadBase !== 'METRO') {
        if (!quantity.isInteger()) {
          throw new BadRequestException(`${p.nombre}: la cantidad va entera.`);
        }
      }
    }
    const units = [...byProduct.values()].reduce((sum, q) => sum.plus(q), new Prisma.Decimal(0));
    if (units.lt(2)) throw new BadRequestException('Un combo lleva al menos 2 unidades.');
    const names = new Map(products.map((p) => [p.id, p.nombre]));
    const data = {
      nombre,
      descripcion: dto.descripcion?.trim() || null,
      tipo: dto.tipo,
      precio: dto.tipo === 'PRECIO' ? new Prisma.Decimal(dto.precio as number) : null,
      descuentoPorcentaje:
        dto.tipo === 'PORCENTAJE' ? new Prisma.Decimal(dto.descuentoPorcentaje as number) : null,
      desde: window.desde,
      hasta: window.hasta,
      ...(dto.publicado === undefined ? {} : { publicado: dto.publicado }),
    };
    return {
      data,
      parts: [...byProduct].map(([productoId, cantidad]) => ({ productoId, cantidad })),
      summary: {
        nombre,
        tipo: dto.tipo,
        precio: dto.tipo === 'PRECIO' ? dto.precio : null,
        descuentoPorcentaje: dto.tipo === 'PORCENTAJE' ? dto.descuentoPorcentaje : null,
        desde: dto.desde ?? null,
        hasta: dto.hasta ?? null,
        ...(dto.publicado === undefined ? {} : { publicado: dto.publicado }),
        productos: [...byProduct].map(([id, q]) => `${q.toNumber()} × ${names.get(id)}`),
      },
    };
  }

  private audit(
    tx: CompanyScopedTx,
    companyId: string,
    userId: string,
    accion: AuditAction,
    comboId: string,
    antes: Record<string, unknown> | null,
    despues: Record<string, unknown>,
  ) {
    return recordAudit(tx, companyId, userId, {
      accion,
      entidad: 'Combo',
      entidadId: comboId,
      antes,
      despues,
    });
  }
}

/** What the audit trail keeps of a combo before a change. */
function summaryOf(combo: ComboWithParts) {
  return {
    nombre: combo.nombre,
    tipo: combo.tipo,
    precio: combo.precio?.toNumber() ?? null,
    descuentoPorcentaje: combo.descuentoPorcentaje?.toNumber() ?? null,
    desde: combo.desde?.toISOString() ?? null,
    hasta: combo.hasta?.toISOString() ?? null,
    productos: combo.ComboComponente.map((c) => `${c.cantidad.toNumber()} × ${c.Producto.nombre}`),
  };
}
