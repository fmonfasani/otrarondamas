import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { CompanyScopedPrismaService } from '../../prisma/company-scoped-prisma.service';
import { PAGE_SIZE, itemFields, shown, summary } from './base-catalog.shared';
import { previewDestinations } from './base-catalog-equivalences';

/**
 * F1e E1 — a business browses the published base catalogs through its own scoped client
 * (wapsell_app): RLS shows only the published ones and the grants make them read-only.
 */
@Injectable()
export class BaseCatalogService {
  constructor(private readonly prismaFactory: CompanyScopedPrismaService) {}

  async published(companyId: string, rubro?: string) {
    const db = this.prismaFactory.forCompany(companyId);
    const where: Prisma.CatalogoBaseWhereInput = {
      estado: 'PUBLICADO',
      ...(rubro ? { rubros: { has: rubro.trim().toLowerCase() } } : {}),
    };
    return (
      await db.catalogoBase.findMany({ where, orderBy: { nombre: 'asc' }, select: summary })
    ).map(shown);
  }

  async items(
    companyId: string,
    id: string,
    params: { q?: string; categoria?: string; page?: number },
  ) {
    const db = this.prismaFactory.forCompany(companyId);
    const catalog = await db.catalogoBase.findFirst({
      where: { id, estado: 'PUBLICADO' },
      select: summary,
    });
    if (!catalog) throw new NotFoundException('Catálogo base no encontrado');
    const q = params.q?.trim();
    const where: Prisma.CatalogoBaseItemWhereInput = {
      catalogoId: id,
      ...(params.categoria ? { categoria: params.categoria } : {}),
      ...(q
        ? {
            OR: [
              { nombre: { contains: q, mode: 'insensitive' } },
              { marca: { contains: q, mode: 'insensitive' } },
              { fabricante: { contains: q, mode: 'insensitive' } },
              { codigoFabricante: q },
              { gtin: q },
            ],
          }
        : {}),
    };
    const page = Math.max(1, Math.trunc(params.page ?? 1) || 1);
    const [total, rows] = await Promise.all([
      db.catalogoBaseItem.count({ where }),
      db.catalogoBaseItem.findMany({
        where,
        orderBy: { orden: 'asc' },
        skip: (page - 1) * PAGE_SIZE,
        take: PAGE_SIZE,
        select: itemFields,
      }),
    ]);
    // E2: which ones the business already has (same barcode, or copied before).
    const gtins = rows.flatMap((r) => (r.gtin ? [r.gtin] : []));
    const owned = await db.producto.findMany({
      where: {
        OR: [
          { codigoBarras: { in: gtins } },
          { catalogoBaseItemId: { in: rows.map((r) => r.id) } },
        ],
      },
      select: { codigoBarras: true, catalogoBaseItemId: true },
    });
    const has = (r: { id: string; gtin: string | null }) =>
      owned.some(
        (p) => p.catalogoBaseItemId === r.id || (r.gtin !== null && p.codigoBarras === r.gtin),
      );
    return {
      catalogo: shown(catalog),
      total,
      page,
      pageSize: PAGE_SIZE,
      items: rows.map((r) => ({ ...r, yaLoTenes: has(r) })),
      // D-CATB-02: where this page's Wapsell categories would go in the business.
      categorias: await previewDestinations(db, rows),
    };
  }
}
