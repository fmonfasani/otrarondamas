import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, type EstadoImpresion } from '@prisma/client';
import { recordAudit } from '../auditoria/audit-catalog';
import { CompanyScopedPrismaService } from '../prisma/company-scoped-prisma.service';
import {
  MAX_LABELS_PER_JOB,
  type CreatePrintJobDto,
  type PrintResultDto,
} from './dto/identification.dto';
import { ProductIdentificationService } from './product-identification.service';

/** Jobs per page of the print history. */
export const PRINT_PAGE = 30;

/**
 * §12.1: what each report may move a job to. ENVIADO is «sent to the printer»; COMPLETADO is only
 * for a confirmation (by the device, or by the person when the browser prints and cannot tell).
 */
const NEXT: Record<EstadoImpresion, readonly EstadoImpresion[]> = {
  CREADO: ['ENVIADO', 'FALLIDO'],
  ENVIADO: ['ACEPTADO', 'COMPLETADO', 'FALLIDO'],
  ACEPTADO: ['COMPLETADO', 'FALLIDO'],
  COMPLETADO: [],
  FALLIDO: [],
};

export function canMove(from: EstadoImpresion, to: EstadoImpresion) {
  return NEXT[from].includes(to);
}

const JOB_SELECT = {
  id: true,
  estado: true,
  anchoPapel: true,
  medio: true,
  impresora: true,
  totalEtiquetas: true,
  etiquetasConfirmadas: true,
  intentos: true,
  error: true,
  createdAt: true,
  updatedAt: true,
  CreadoPor: { select: { id: true, nombre: true } },
} as const satisfies Prisma.TrabajoImpresionSelect;

/**
 * SSD-INV-QR-001 §8 and §10.1 (PrintJob): label print jobs for a thermal printer (58 or 80 mm).
 * A job records what was asked and what the printer side reported; it never confirms paper by
 * itself. Each line uses the product's QR, created once if it had none (UAT-03).
 */
@Injectable()
export class LabelPrintService {
  constructor(
    private readonly prismaFactory: CompanyScopedPrismaService,
    private readonly identification: ProductIdentificationService,
  ) {}

  async create(companyId: string, userId: string, dto: CreatePrintJobDto) {
    const db = this.prismaFactory.forCompany(companyId);
    const previous = await db.trabajoImpresion.findUnique({
      where: {
        businessId_claveIdempotencia: {
          businessId: companyId,
          claveIdempotencia: dto.claveIdempotencia,
        },
      },
      select: { id: true },
    });
    if (previous) return this.get(companyId, previous.id);

    const ids = dto.items.map((i) => i.productoId);
    if (new Set(ids).size !== ids.length) {
      throw new BadRequestException('Cada producto va una sola vez: indicá sus copias.');
    }
    const total = dto.items.reduce((sum, item) => sum + item.copias, 0);
    if (total > MAX_LABELS_PER_JOB) {
      throw new BadRequestException(
        `Son ${total} etiquetas: imprimí hasta ${MAX_LABELS_PER_JOB} por vez.`,
      );
    }

    try {
      const jobId = await db.$transaction(async (tx) => {
        const products = await tx.producto.findMany({
          where: { id: { in: ids } },
          select: { id: true, nombre: true, activo: true },
        });
        if (products.length !== ids.length) throw new NotFoundException('Producto no encontrado');
        const inactive = products.filter((p) => !p.activo);
        if (inactive.length > 0) {
          throw new BadRequestException(
            `«${inactive[0].nombre}» está desactivado: sacalo de la impresión.`,
          );
        }
        const { qrs } = await this.identification.ensureQrs(tx, companyId, ids, userId);
        const job = await tx.trabajoImpresion.create({
          data: {
            businessId: companyId,
            anchoPapel: dto.anchoPapel,
            impresora: dto.impresora?.trim() || null,
            totalEtiquetas: total,
            claveIdempotencia: dto.claveIdempotencia,
            creadoPorId: userId,
          },
        });
        await tx.trabajoImpresionItem.createMany({
          data: dto.items.map((item) => ({
            businessId: companyId,
            trabajoId: job.id,
            productoId: item.productoId,
            identificadorId: qrs.get(item.productoId)!.id,
            copias: item.copias,
          })),
        });
        await recordAudit(tx, companyId, userId, {
          accion: 'ETIQUETAS_IMPRESION',
          entidad: 'TrabajoImpresion',
          entidadId: job.id,
          despues: { productos: ids.length, etiquetas: total, anchoPapel: dto.anchoPapel },
        });
        return job.id;
      });
      return this.get(companyId, jobId);
    } catch (error) {
      // The same key sent twice at once: the second one returns the first job.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        const again = await db.trabajoImpresion.findUnique({
          where: {
            businessId_claveIdempotencia: {
              businessId: companyId,
              claveIdempotencia: dto.claveIdempotencia,
            },
          },
          select: { id: true },
        });
        if (again) return this.get(companyId, again.id);
      }
      throw error;
    }
  }

  /** A job with its labels, ready to render (name, internal code, QR code and URL, copies). */
  async get(companyId: string, jobId: string) {
    const db = this.prismaFactory.forCompany(companyId);
    const job = await db.trabajoImpresion.findUnique({
      where: { id: jobId },
      select: {
        ...JOB_SELECT,
        Items: {
          orderBy: { Producto: { nombre: 'asc' } },
          select: {
            copias: true,
            Producto: { select: { id: true, nombre: true, codigoInterno: true } },
            Identificador: { select: { id: true, valor: true, activo: true } },
          },
        },
      },
    });
    if (!job) throw new NotFoundException('Impresión no encontrada');
    const slug = await this.identification.slugOf(db, companyId);
    const { Items, CreadoPor, ...rest } = job;
    return {
      ...rest,
      creadoPor: CreadoPor,
      etiquetas: Items.map((item) => ({
        productoId: item.Producto.id,
        nombre: item.Producto.nombre,
        codigoInterno: item.Producto.codigoInterno,
        copias: item.copias,
        // A QR deactivated after the job was made is not printed again: the person reprints.
        vigente: item.Identificador.activo,
        qr: this.identification.qrView(item.Identificador.id, item.Identificador.valor, slug),
      })),
    };
  }

  /** §11 Vista 6: the print history, newest first. */
  async list(companyId: string, options: { estado?: string; pagina?: number }) {
    const db = this.prismaFactory.forCompany(companyId);
    const estado = (['CREADO', 'ENVIADO', 'ACEPTADO', 'COMPLETADO', 'FALLIDO'] as const).find(
      (e) => e === options.estado,
    );
    const where: Prisma.TrabajoImpresionWhereInput = estado ? { estado } : {};
    const page = Math.max(1, Math.floor(options.pagina ?? 1));
    const [total, rows] = await Promise.all([
      db.trabajoImpresion.count({ where }),
      db.trabajoImpresion.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * PRINT_PAGE,
        take: PRINT_PAGE,
        select: { ...JOB_SELECT, _count: { select: { Items: true } } },
      }),
    ]);
    return {
      total,
      pagina: page,
      porPagina: PRINT_PAGE,
      trabajos: rows.map(({ _count, CreadoPor, ...job }) => ({
        ...job,
        creadoPor: CreadoPor,
        productos: _count.Items,
      })),
    };
  }

  /** §8.4: what the printer side reported. A report that does not follow the job's state is refused. */
  async report(companyId: string, jobId: string, dto: PrintResultDto) {
    const db = this.prismaFactory.forCompany(companyId);
    const job = await db.trabajoImpresion.findUnique({
      where: { id: jobId },
      select: { estado: true, totalEtiquetas: true },
    });
    if (!job) throw new NotFoundException('Impresión no encontrada');
    if (job.estado === dto.estado) return this.get(companyId, jobId);
    if (!canMove(job.estado, dto.estado)) {
      throw new ConflictException(
        `La impresión está ${job.estado.toLowerCase()}: no puede pasar a ${dto.estado.toLowerCase()}.`,
      );
    }
    if (dto.etiquetasConfirmadas !== undefined && dto.etiquetasConfirmadas > job.totalEtiquetas) {
      throw new BadRequestException('Confirmaste más etiquetas de las que tenía la impresión.');
    }
    const moved = await db.trabajoImpresion.updateMany({
      where: { id: jobId, estado: job.estado },
      data: {
        estado: dto.estado,
        ...(dto.estado === 'ENVIADO' ? { intentos: { increment: 1 }, error: null } : {}),
        ...(dto.estado === 'FALLIDO'
          ? { error: dto.error?.trim() || 'La impresora no respondió' }
          : {}),
        ...(dto.estado === 'COMPLETADO'
          ? { etiquetasConfirmadas: dto.etiquetasConfirmadas ?? job.totalEtiquetas }
          : {}),
      },
    });
    if (moved.count !== 1) {
      throw new ConflictException('La impresión cambió mientras tanto. Actualizá la pantalla.');
    }
    return this.get(companyId, jobId);
  }

  /** «Reintentar»: the same labels and QRs, back to be sent (UAT-03: no new QR). */
  async retry(companyId: string, jobId: string) {
    const db = this.prismaFactory.forCompany(companyId);
    const moved = await db.trabajoImpresion.updateMany({
      where: { id: jobId, estado: { not: 'CREADO' } },
      data: { estado: 'CREADO', error: null, etiquetasConfirmadas: null },
    });
    if (moved.count !== 1) {
      const exists = await db.trabajoImpresion.findUnique({
        where: { id: jobId },
        select: { id: true },
      });
      if (!exists) throw new NotFoundException('Impresión no encontrada');
    }
    return this.get(companyId, jobId);
  }
}
