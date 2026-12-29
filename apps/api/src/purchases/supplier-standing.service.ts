import { Injectable, NotFoundException } from '@nestjs/common';
import { CompanyScopedPrismaService } from '../prisma/company-scoped-prisma.service';
import { supplierStanding } from './supplier-standing';

/** Loads looked at for the reading record: enough to see a streak and a trend. */
const READINGS = 20;

/**
 * Plan v2 stage I: a supplier's standing on its record — documents loaded, how many came in as the
 * AI read them, and what was learned (codes, descriptions, quantity format, combos). All inside
 * the business: the scoped client never reads another business's rows.
 */
@Injectable()
export class SupplierStandingService {
  constructor(private readonly prismaFactory: CompanyScopedPrismaService) {}

  async get(companyId: string, supplierId: string) {
    const db = this.prismaFactory.forCompany(companyId);
    const supplier = await db.proveedor.findUnique({
      where: { id: supplierId },
      select: { id: true },
    });
    if (!supplier) throw new NotFoundException('Proveedor no encontrado');
    const where = { proveedorId: supplierId };
    const [documentos, lecturas, codigos, descripciones, combos, formato, ultimo] =
      await Promise.all([
        db.documentoProveedor.count({ where }),
        db.documentoProveedor.findMany({
          where: { ...where, correccionesLectura: { not: null } },
          orderBy: { createdAt: 'desc' },
          take: READINGS,
          select: { correccionesLectura: true },
        }),
        db.productoProveedor.count({ where: { ...where, codigoProveedor: { not: null } } }),
        db.productoProveedor.count({ where: { ...where, descripcionProveedor: { not: null } } }),
        db.comboProveedor.count({ where }),
        db.formatoProveedor.findFirst({ where, select: { cantidad: true, origen: true } }),
        db.documentoProveedor.findFirst({
          where,
          orderBy: { createdAt: 'desc' },
          select: { createdAt: true },
        }),
      ]);
    return {
      ...supplierStanding({
        documentos,
        lecturas: lecturas.map((l) => l.correccionesLectura ?? 0),
      }),
      ultimoDocumento: ultimo?.createdAt ?? null,
      aprendido: { codigos, descripciones, combos, formato },
    };
  }
}
