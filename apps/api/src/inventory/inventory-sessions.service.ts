import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, type EstadoSesionInventario } from '@prisma/client';
import { recordAudit } from '../auditoria/audit-catalog';
import { resolveCode } from '../catalog/code-resolver';
import { quantityProblem } from '../catalog/quantities';
import { CompanyScopedPrismaService } from '../prisma/company-scoped-prisma.service';
import type {
  CorrectCountDto,
  CreateInventorySessionDto,
  ScanDto,
} from './dto/inventory-session.dto';
import { StockEntriesService } from './stock-entries.service';

type CompanyScopedClient = ReturnType<CompanyScopedPrismaService['forCompany']>;
type CompanyScopedTx = Parameters<Parameters<CompanyScopedClient['$transaction']>[0]>[0];

/** Sessions per page of the history. */
export const SESSION_PAGE = 30;
/** Reads shown on a session (the latest). */
export const LAST_READS = 20;

const ZERO = new Prisma.Decimal(0);
const qty = (value: Prisma.Decimal | null) =>
  value === null ? null : value.toDecimalPlaces(4).toNumber();

const STATE_WORDS: Record<EstadoSesionInventario, string> = {
  ABIERTA: 'está abierta',
  CERRADA: 'ya está cerrada',
  APROBADA: 'ya fue aprobada',
  ANULADA: 'fue anulada',
};

/** Two operations racing (SERIALIZABLE), or a key already used: a 409 the person can retry. */
function isRace(error: unknown) {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034';
}
function isDuplicate(error: unknown) {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}

/**
 * SSD-INV-QR-001 §7, §12.2 and §14 (InventoryCounting + InventoryReconciliation): inventory by
 * scanning. A session accumulates what was counted per product; reading never touches the stock
 * (§14 rule 1). Closing it takes the theoretical stock; approving it applies the differences once,
 * through the physical count of OR-B4-046 D8 (StockEntriesService.countIn), in the same
 * SERIALIZABLE transaction that marks it approved (§14 rules 3-4, 6). If the stock changed since
 * the session closed, the approval is refused whole, like the count sheet.
 *
 * Products that control expiry are counted here but not adjusted: their stock is counted lot by
 * lot, in Conteo físico (P-INV-07). The reconciliation says so.
 */
@Injectable()
export class InventorySessionsService {
  constructor(
    private readonly prismaFactory: CompanyScopedPrismaService,
    private readonly entries: StockEntriesService,
  ) {}

  async create(companyId: string, userId: string, dto: CreateInventorySessionDto) {
    const db = this.prismaFactory.forCompany(companyId);
    // D-INV-03 A: one location, the business's main one.
    const location = await db.ubicacion.findFirst({
      where: { principal: true },
      select: { id: true, nombre: true },
    });
    if (!location) throw new ConflictException('El negocio no tiene una ubicación principal.');
    const note = dto.nota?.trim() || null;
    const session = await db.$transaction(async (tx) => {
      const created = await tx.sesionInventario.create({
        data: { businessId: companyId, ubicacionId: location.id, nota: note, creadaPorId: userId },
      });
      await recordAudit(tx, companyId, userId, {
        accion: 'INVENTARIO_SESION_INICIADA',
        entidad: 'SesionInventario',
        entidadId: created.id,
        despues: { ubicacion: location.nombre, nota: note },
      });
      return created;
    });
    return this.get(companyId, session.id);
  }

  async list(companyId: string, options: { estado?: string; pagina?: number }) {
    const db = this.prismaFactory.forCompany(companyId);
    const estado = (['ABIERTA', 'CERRADA', 'APROBADA', 'ANULADA'] as const).find(
      (e) => e === options.estado,
    );
    const where: Prisma.SesionInventarioWhereInput = estado ? { estado } : {};
    const page = Math.max(1, Math.floor(options.pagina ?? 1));
    const [total, abiertas, cerradas, aprobadas, rows] = await Promise.all([
      db.sesionInventario.count({ where }),
      db.sesionInventario.count({ where: { estado: 'ABIERTA' } }),
      db.sesionInventario.count({ where: { estado: 'CERRADA' } }),
      db.sesionInventario.count({ where: { estado: 'APROBADA' } }),
      db.sesionInventario.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * SESSION_PAGE,
        take: SESSION_PAGE,
        select: {
          id: true,
          estado: true,
          nota: true,
          createdAt: true,
          cerradaAt: true,
          aprobadaAt: true,
          anuladaAt: true,
          Ubicacion: { select: { nombre: true } },
          CreadaPor: { select: { id: true, nombre: true } },
          _count: { select: { Conteos: true, Lecturas: true } },
        },
      }),
    ]);
    return {
      total,
      pagina: page,
      porPagina: SESSION_PAGE,
      resumen: { abiertas, porAprobar: cerradas, aprobadas },
      sesiones: rows.map(({ _count, Ubicacion, CreadaPor, ...s }) => ({
        ...s,
        ubicacion: Ubicacion.nombre,
        creadaPor: CreadaPor,
        productos: _count.Conteos,
        lecturas: _count.Lecturas,
      })),
    };
  }

  async get(companyId: string, sessionId: string) {
    const db = this.prismaFactory.forCompany(companyId);
    const session = await db.sesionInventario.findUnique({
      where: { id: sessionId },
      select: {
        id: true,
        estado: true,
        nota: true,
        createdAt: true,
        cerradaAt: true,
        aprobadaAt: true,
        anuladaAt: true,
        referenciaAjuste: true,
        Ubicacion: { select: { id: true, nombre: true } },
        CreadaPor: { select: { id: true, nombre: true } },
        Conteos: {
          orderBy: { updatedAt: 'desc' },
          select: {
            id: true,
            cantidadContada: true,
            updatedAt: true,
            Producto: {
              select: {
                id: true,
                nombre: true,
                codigoInterno: true,
                unidadBase: true,
                controlaVencimiento: true,
              },
            },
          },
        },
        Lecturas: {
          orderBy: { createdAt: 'desc' },
          take: LAST_READS,
          select: {
            id: true,
            tipo: true,
            fuente: true,
            codigoLeido: true,
            cantidad: true,
            cantidadResultante: true,
            motivo: true,
            createdAt: true,
            Producto: { select: { id: true, nombre: true } },
            Presentacion: { select: { nombre: true } },
            Usuario: { select: { nombre: true } },
          },
        },
      },
    });
    if (!session) throw new NotFoundException('Inventario no encontrado');
    const { Ubicacion, CreadaPor, Conteos, Lecturas, ...rest } = session;
    return {
      ...rest,
      ubicacion: Ubicacion,
      creadaPor: CreadaPor,
      conteos: Conteos.map((c) => ({
        id: c.id,
        cantidadContada: qty(c.cantidadContada),
        updatedAt: c.updatedAt,
        producto: c.Producto,
      })),
      lecturas: Lecturas.map((r) => ({
        id: r.id,
        tipo: r.tipo,
        fuente: r.fuente,
        codigoLeido: r.codigoLeido,
        cantidad: qty(r.cantidad),
        cantidadResultante: qty(r.cantidadResultante),
        motivo: r.motivo,
        createdAt: r.createdAt,
        producto: r.Producto,
        presentacion: r.Presentacion?.nombre ?? null,
        usuario: r.Usuario.nombre,
      })),
    };
  }

  /** §7.1 and §10.3: a read adds to the product's count in the session. */
  async scan(companyId: string, sessionId: string, userId: string, dto: ScanDto) {
    const db = this.prismaFactory.forCompany(companyId);
    const repeated = await this.readByKey(db, companyId, dto.claveIdempotencia, sessionId);
    if (repeated) return repeated;

    const resolved = await resolveCode(db, dto.codigo);
    const { producto, presentacion } = resolved;
    if (!producto.activo) {
      throw new BadRequestException(`«${producto.nombre}» está desactivado: no se cuenta.`);
    }
    const typed = dto.cantidad ?? 1;
    let base: Prisma.Decimal;
    if (presentacion) {
      if (!Number.isInteger(typed)) {
        throw new BadRequestException(`«${presentacion.nombre}» se cuenta en números enteros.`);
      }
      base = new Prisma.Decimal(presentacion.factorConversion).times(typed);
    } else {
      const problem = quantityProblem(producto.unidadBase, typed);
      if (problem) throw new BadRequestException(problem);
      base = new Prisma.Decimal(typed);
    }

    try {
      await db.$transaction(async (tx) => {
        await this.lockOpen(tx, sessionId);
        // The session row is locked (lockOpen), so reads of one session go one at a time.
        const existing = await tx.conteoInventario.findUnique({
          where: { sesionId_productoId: { sesionId: sessionId, productoId: producto.id } },
          select: { id: true },
        });
        const count = existing
          ? await tx.conteoInventario.update({
              where: { id: existing.id },
              data: { cantidadContada: { increment: base } },
            })
          : await tx.conteoInventario.create({
              data: {
                businessId: companyId,
                sesionId: sessionId,
                productoId: producto.id,
                cantidadContada: base,
              },
            });
        await tx.lecturaInventario.create({
          data: {
            businessId: companyId,
            sesionId: sessionId,
            conteoId: count.id,
            productoId: producto.id,
            presentacionId: presentacion?.id ?? null,
            tipo: dto.cantidad === undefined ? 'ESCANEO' : 'MANUAL',
            fuente: dto.fuente,
            codigoLeido: resolved.codigo,
            tipoIdentificador: resolved.tipoIdentificador,
            cantidad: base,
            cantidadResultante: count.cantidadContada,
            dispositivoId: dto.dispositivoId?.trim() || null,
            claveIdempotencia: dto.claveIdempotencia,
            usuarioId: userId,
          },
        });
      });
    } catch (error) {
      if (isDuplicate(error)) {
        const again = await this.readByKey(db, companyId, dto.claveIdempotencia, sessionId);
        if (again) return again;
      }
      throw error;
    }
    return (await this.readByKey(db, companyId, dto.claveIdempotencia, sessionId))!;
  }

  /** §7.1: sets a count to what the person says, while the session is open; the reads keep why. */
  async correct(
    companyId: string,
    sessionId: string,
    countId: string,
    userId: string,
    dto: CorrectCountDto,
  ) {
    const db = this.prismaFactory.forCompany(companyId);
    const repeated = await this.readByKey(db, companyId, dto.claveIdempotencia, sessionId);
    if (repeated) return repeated;
    try {
      await db.$transaction(async (tx) => {
        await this.lockOpen(tx, sessionId);
        const count = await tx.conteoInventario.findFirst({
          where: { id: countId, sesionId: sessionId },
          select: {
            id: true,
            productoId: true,
            cantidadContada: true,
            Producto: { select: { nombre: true, unidadBase: true } },
          },
        });
        if (!count) throw new NotFoundException('Conteo no encontrado');
        if (dto.cantidad > 0) {
          const problem = quantityProblem(count.Producto.unidadBase, dto.cantidad);
          if (problem) throw new BadRequestException(problem);
        }
        const target = new Prisma.Decimal(dto.cantidad);
        await tx.conteoInventario.update({
          where: { id: count.id },
          data: { cantidadContada: target },
        });
        await tx.lecturaInventario.create({
          data: {
            businessId: companyId,
            sesionId: sessionId,
            conteoId: count.id,
            productoId: count.productoId,
            tipo: 'CORRECCION',
            fuente: 'TECLADO',
            cantidad: target.minus(count.cantidadContada),
            cantidadResultante: target,
            motivo: dto.motivo.trim(),
            claveIdempotencia: dto.claveIdempotencia,
            usuarioId: userId,
          },
        });
      });
    } catch (error) {
      if (isDuplicate(error)) {
        const again = await this.readByKey(db, companyId, dto.claveIdempotencia, sessionId);
        if (again) return again;
      }
      throw error;
    }
    return (await this.readByKey(db, companyId, dto.claveIdempotencia, sessionId))!;
  }

  /** «Finalizar conteo»: no more reads, and the theoretical stock of each counted product is taken. */
  async close(companyId: string, sessionId: string, userId: string) {
    const db = this.prismaFactory.forCompany(companyId);
    try {
      await db.$transaction(
        async (tx) => {
          const moved = await tx.sesionInventario.updateMany({
            where: { id: sessionId, estado: 'ABIERTA' },
            data: { estado: 'CERRADA', cerradaPorId: userId, cerradaAt: new Date() },
          });
          if (moved.count !== 1) await this.refuse(tx, sessionId, 'cerrar');
          const counts = await tx.conteoInventario.findMany({
            where: { sesionId: sessionId },
            select: { id: true, productoId: true },
          });
          if (counts.length === 0) {
            throw new BadRequestException('Todavía no contaste nada en este inventario.');
          }
          const stock = await this.stockOf(
            tx,
            counts.map((c) => c.productoId),
          );
          for (const count of counts) {
            await tx.conteoInventario.update({
              where: { id: count.id },
              data: { cantidadTeorica: stock.get(count.productoId) ?? ZERO },
            });
          }
          await recordAudit(tx, companyId, userId, {
            accion: 'INVENTARIO_SESION_CERRADA',
            entidad: 'SesionInventario',
            entidadId: sessionId,
            despues: { productos: counts.length },
          });
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );
    } catch (error) {
      if (isRace(error))
        throw new ConflictException('Otra operación cambió el inventario. Probá de nuevo.');
      throw error;
    }
    return this.reconciliation(companyId, sessionId);
  }

  /** «Volver a contar»: a closed session opens again and its theoretical stock is dropped. */
  async reopen(companyId: string, sessionId: string, userId: string) {
    const db = this.prismaFactory.forCompany(companyId);
    await db.$transaction(async (tx) => {
      const moved = await tx.sesionInventario.updateMany({
        where: { id: sessionId, estado: 'CERRADA' },
        data: { estado: 'ABIERTA', cerradaPorId: null, cerradaAt: null },
      });
      if (moved.count !== 1) await this.refuse(tx, sessionId, 'volver a abrir');
      await tx.conteoInventario.updateMany({
        where: { sesionId: sessionId },
        data: { cantidadTeorica: null },
      });
      await recordAudit(tx, companyId, userId, {
        accion: 'INVENTARIO_SESION_REABIERTA',
        entidad: 'SesionInventario',
        entidadId: sessionId,
      });
    });
    return this.get(companyId, sessionId);
  }

  /** An open or closed session is dropped without touching the stock. */
  async cancel(companyId: string, sessionId: string, userId: string) {
    const db = this.prismaFactory.forCompany(companyId);
    await db.$transaction(async (tx) => {
      const moved = await tx.sesionInventario.updateMany({
        where: { id: sessionId, estado: { in: ['ABIERTA', 'CERRADA'] } },
        data: { estado: 'ANULADA', anuladaPorId: userId, anuladaAt: new Date() },
      });
      if (moved.count !== 1) await this.refuse(tx, sessionId, 'anular');
      await recordAudit(tx, companyId, userId, {
        accion: 'INVENTARIO_SESION_ANULADA',
        entidad: 'SesionInventario',
        entidadId: sessionId,
      });
    });
    return this.get(companyId, sessionId);
  }

  /**
   * §11 Vista 5: theoretical against physical per product. While the session is open the
   * theoretical is today's stock; once closed, the stock taken then (and whether it moved since).
   */
  async reconciliation(companyId: string, sessionId: string) {
    const db = this.prismaFactory.forCompany(companyId);
    const session = await db.sesionInventario.findUnique({
      where: { id: sessionId },
      select: {
        id: true,
        estado: true,
        cerradaAt: true,
        aprobadaAt: true,
        referenciaAjuste: true,
        Conteos: {
          select: {
            id: true,
            cantidadContada: true,
            cantidadTeorica: true,
            Producto: {
              select: {
                id: true,
                nombre: true,
                codigoInterno: true,
                unidadBase: true,
                controlaVencimiento: true,
              },
            },
          },
        },
      },
    });
    if (!session) throw new NotFoundException('Inventario no encontrado');
    const stock = await this.stockOf(
      db,
      session.Conteos.map((c) => c.Producto.id),
    );
    const rows = session.Conteos.map((c) => {
      const now = stock.get(c.Producto.id) ?? ZERO;
      const theoretical = c.cantidadTeorica ?? now;
      const difference = c.cantidadContada.minus(theoretical);
      return {
        conteoId: c.id,
        producto: c.Producto,
        teorico: qty(theoretical)!,
        fisico: qty(c.cantidadContada)!,
        diferencia: qty(difference)!,
        stockActual: qty(now)!,
        cambioDesdeCierre: c.cantidadTeorica !== null && !c.cantidadTeorica.equals(now),
        // Products that control expiry are adjusted lot by lot in Conteo físico (P-INV-07).
        seAjusta: !c.Producto.controlaVencimiento && !difference.isZero(),
      };
    });
    rows.sort(
      (a, b) =>
        Math.abs(b.diferencia) - Math.abs(a.diferencia) ||
        a.producto.nombre.localeCompare(b.producto.nombre),
    );
    return {
      sesion: {
        id: session.id,
        estado: session.estado,
        cerradaAt: session.cerradaAt,
        aprobadaAt: session.aprobadaAt,
        referenciaAjuste: session.referenciaAjuste,
      },
      resumen: {
        productos: rows.length,
        conDiferencia: rows.filter((r) => r.diferencia !== 0).length,
        aAjustar: rows.filter((r) => r.seAjusta).length,
        porLote: rows.filter((r) => r.producto.controlaVencimiento && r.diferencia !== 0).length,
        cambiaronDesdeCierre: rows.filter((r) => r.cambioDesdeCierre).length,
      },
      filas: rows,
    };
  }

  /**
   * «Aprobar ajustes» (§14): the differences become stock movements, once. The session moves from
   * CERRADA to APROBADA and the count is applied in the same SERIALIZABLE transaction: a second
   * approval, or one racing with a sale, finds nothing to approve or is refused.
   */
  async approve(companyId: string, sessionId: string, userId: string) {
    const db = this.prismaFactory.forCompany(companyId);
    try {
      await db.$transaction(
        async (tx) => {
          const moved = await tx.sesionInventario.updateMany({
            where: { id: sessionId, estado: 'CERRADA' },
            data: { estado: 'APROBADA', aprobadaPorId: userId, aprobadaAt: new Date() },
          });
          if (moved.count !== 1) await this.refuse(tx, sessionId, 'aprobar');
          const counts = await tx.conteoInventario.findMany({
            where: { sesionId: sessionId },
            select: {
              productoId: true,
              cantidadContada: true,
              cantidadTeorica: true,
              Producto: { select: { controlaVencimiento: true } },
            },
          });
          const items = counts
            .filter(
              (c) =>
                !c.Producto.controlaVencimiento &&
                c.cantidadTeorica !== null &&
                !c.cantidadContada.equals(c.cantidadTeorica),
            )
            .map((c) => ({
              productoId: c.productoId,
              cantidadSistema: c.cantidadTeorica!.toNumber(),
              cantidadContada: c.cantidadContada.toNumber(),
            }));
          let reference: string | null = null;
          let adjusted = 0;
          if (items.length > 0) {
            try {
              const result = await this.entries.countIn(
                tx,
                companyId,
                { nota: `Inventario por escaneo ${sessionId.slice(0, 8).toUpperCase()}`, items },
                userId,
              );
              reference = result.referenciaId;
              adjusted = result.ajustados;
            } catch (error) {
              if (error instanceof ConflictException) {
                throw new ConflictException(
                  error.message.replace(
                    'Actualizá la planilla y volvé a contar esos productos.',
                    'Volvé a abrir el inventario, recontá esos productos y cerralo de nuevo.',
                  ),
                );
              }
              throw error;
            }
            await tx.sesionInventario.update({
              where: { id: sessionId },
              data: { referenciaAjuste: reference },
            });
          }
          await recordAudit(tx, companyId, userId, {
            accion: 'INVENTARIO_SESION_APROBADA',
            entidad: 'SesionInventario',
            entidadId: sessionId,
            despues: { productos: counts.length, ajustados: adjusted, referencia: reference },
          });
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );
    } catch (error) {
      if (isRace(error)) {
        throw new ConflictException(
          'Otra operación cambió el stock al mismo tiempo. Probá de nuevo.',
        );
      }
      throw error;
    }
    return this.reconciliation(companyId, sessionId);
  }

  /** Locks the session row for the read; refuses if it is not open (§7 regla crítica). */
  private async lockOpen(tx: CompanyScopedTx, sessionId: string) {
    const locked = await tx.sesionInventario.updateMany({
      where: { id: sessionId, estado: 'ABIERTA' },
      data: { updatedAt: new Date() },
    });
    if (locked.count !== 1) await this.refuse(tx, sessionId, 'contar en');
  }

  /** Why an operation does not apply to the session (or that it does not exist). */
  private async refuse(tx: CompanyScopedTx, sessionId: string, action: string): Promise<never> {
    const session = await tx.sesionInventario.findUnique({
      where: { id: sessionId },
      select: { estado: true },
    });
    if (!session) throw new NotFoundException('Inventario no encontrado');
    throw new ConflictException(
      `No se puede ${action} este inventario: ${STATE_WORDS[session.estado]}.`,
    );
  }

  /** A read already registered with that key (a retried request), shaped like a new one. */
  private async readByKey(
    db: CompanyScopedClient,
    companyId: string,
    key: string,
    sessionId: string,
  ) {
    const read = await db.lecturaInventario.findUnique({
      where: { businessId_claveIdempotencia: { businessId: companyId, claveIdempotencia: key } },
      select: {
        id: true,
        sesionId: true,
        tipo: true,
        cantidad: true,
        createdAt: true,
        Producto: {
          select: {
            id: true,
            nombre: true,
            codigoInterno: true,
            unidadBase: true,
            controlaVencimiento: true,
          },
        },
        Presentacion: { select: { id: true, nombre: true } },
        Conteo: { select: { id: true, cantidadContada: true } },
      },
    });
    if (!read) return null;
    if (read.sesionId !== sessionId) {
      throw new ConflictException('Esa lectura ya se registró en otro inventario.');
    }
    return {
      lectura: {
        id: read.id,
        tipo: read.tipo,
        cantidad: qty(read.cantidad),
        createdAt: read.createdAt,
      },
      producto: read.Producto,
      presentacion: read.Presentacion,
      conteo: { id: read.Conteo.id, cantidadContada: qty(read.Conteo.cantidadContada) },
      aviso: read.Producto.controlaVencimiento
        ? 'Este producto controla vencimiento: su stock se ajusta lote por lote en Conteo físico.'
        : null,
    };
  }

  private async stockOf(reader: Pick<CompanyScopedTx, 'lote'>, ids: string[]) {
    const stock = new Map<string, Prisma.Decimal>();
    if (ids.length === 0) return stock;
    const lots = await reader.lote.findMany({
      where: { productoId: { in: ids } },
      select: { productoId: true, cantidad: true },
    });
    for (const lot of lots) {
      stock.set(lot.productoId, (stock.get(lot.productoId) ?? ZERO).plus(lot.cantidad));
    }
    return stock;
  }
}
