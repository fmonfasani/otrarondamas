import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { CompanyScopedPrismaService } from '../../prisma/company-scoped-prisma.service';
import type { BasePresentation } from './base-catalog-sheet';

/** What travels to Wapsell: the product as it is, never its price or cost. */
export type ProposalData = {
  nombre: string;
  marca: string | null;
  gtin: string | null;
  unidadBase: string;
  categoria: string;
  subcategoria: string | null;
  presentaciones: BasePresentation[];
};

export const proposalSelect = {
  id: true,
  productoId: true,
  datos: true,
  comentario: true,
  estado: true,
  motivo: true,
  revisadaAt: true,
  createdAt: true,
} satisfies Prisma.PropuestaCatalogoBaseSelect;

/**
 * F1e E5 (Owner 2026-12-11) — a business proposes one of its products for the base catalogs.
 * The proposal is the business's own row (RLS); Wapsell reviews it on the platform side
 * (BaseCatalogProposalsAdminService). One pending proposal per product at a time.
 */
@Injectable()
export class BaseCatalogProposalsService {
  constructor(private readonly prismaFactory: CompanyScopedPrismaService) {}

  async propose(companyId: string, userId: string, productId: string, comentario?: string) {
    const db = this.prismaFactory.forCompany(companyId);
    const product = await db.producto.findFirst({
      where: { id: productId },
      select: {
        nombre: true,
        marca: true,
        codigoBarras: true,
        unidadBase: true,
        Familia: { select: { nombre: true } },
        Subfamilia: { select: { nombre: true } },
        Presentacion: {
          where: { activo: true },
          orderBy: [{ orden: 'asc' }, { nombre: 'asc' }],
          select: { nombre: true, factorConversion: true, codigoBarras: true },
        },
      },
    });
    if (!product) throw new NotFoundException('Producto no encontrado');
    const pending = await db.propuestaCatalogoBase.findFirst({
      where: { productoId: productId, estado: 'PENDIENTE' },
      select: { id: true },
    });
    if (pending)
      throw new ConflictException('Ese producto ya tiene una propuesta esperando revisión.');
    const datos: ProposalData = {
      nombre: product.nombre,
      marca: product.marca,
      gtin: product.codigoBarras,
      unidadBase: product.unidadBase,
      categoria: product.Familia.nombre,
      subcategoria: product.Subfamilia.nombre,
      presentaciones: product.Presentacion.map((p) => ({
        nombre: p.nombre,
        factor: Number(p.factorConversion),
        gtin: p.codigoBarras,
      })),
    };
    return db.propuestaCatalogoBase.create({
      data: {
        businessId: companyId,
        productoId: productId,
        usuarioId: userId,
        datos: datos as unknown as Prisma.InputJsonValue,
        comentario: comentario || null,
      },
      select: proposalSelect,
    });
  }

  mine(companyId: string) {
    return this.prismaFactory.forCompany(companyId).propuestaCatalogoBase.findMany({
      orderBy: { createdAt: 'desc' },
      take: 200,
      select: proposalSelect,
    });
  }
}
