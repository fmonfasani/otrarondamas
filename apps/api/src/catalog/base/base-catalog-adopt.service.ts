import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { CompanyScopedPrismaService } from '../../prisma/company-scoped-prisma.service';
import { recordAudit } from '../../auditoria/audit-catalog';
import { CatalogStructureService } from '../catalog-structure.service';
import { GENERAL_NAME, GENERAL_PREFIX, nextInternalCode } from '../catalog-codes';
import type { BasePresentation } from './base-catalog-sheet';
import type { AdoptBaseItemsDto } from './base-catalog.dto';

type ScopedDb = ReturnType<CompanyScopedPrismaService['forCompany']>;
type Chain = {
  familiaId: string;
  subfamiliaId: string;
  tipoId: string;
  subtipoId: string;
  prefijo: string;
};

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
const isUnique = (error: unknown) =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';

/**
 * F1e E2 (Owner 2026-12-11) — a business copies products of a published base catalog into its own
 * Mercadería. Each one needs the business's own cost and price (none is copied at $0). The copy
 * is the business's: its category is found by name or created, its presentations come along, and
 * it remembers the base item and version (for E4's notice). Not published in the store until the
 * business does it. Products it already has (same barcode or already copied) are skipped.
 */
@Injectable()
export class BaseCatalogAdoptService {
  constructor(
    private readonly prismaFactory: CompanyScopedPrismaService,
    private readonly structure: CatalogStructureService,
  ) {}

  async adopt(companyId: string, userId: string, catalogId: string, dto: AdoptBaseItemsDto) {
    const db = this.prismaFactory.forCompany(companyId);
    const catalog = await db.catalogoBase.findFirst({
      where: { id: catalogId, estado: 'PUBLICADO' },
      select: { id: true, nombre: true, version: true },
    });
    if (!catalog) throw new NotFoundException('Catálogo base no encontrado');
    const wanted = new Map(dto.items.map((i) => [i.itemId, i]));
    const items = await db.catalogoBaseItem.findMany({
      where: { catalogoId: catalog.id, id: { in: [...wanted.keys()] } },
      orderBy: { orden: 'asc' },
    });
    if (items.length !== wanted.size)
      throw new BadRequestException('Algún producto ya no está en el catálogo base.');

    // What the business already has: by barcode, or copied before.
    const gtins = items.flatMap((i) => (i.gtin ? [i.gtin] : []));
    const owned = await db.producto.findMany({
      where: {
        OR: [
          { codigoBarras: { in: gtins } },
          { catalogoBaseItemId: { in: items.map((i) => i.id) } },
        ],
      },
      select: { codigoBarras: true, catalogoBaseItemId: true },
    });
    const ownedGtins = new Set(owned.map((p) => p.codigoBarras).filter(Boolean));
    const ownedItems = new Set(owned.map((p) => p.catalogoBaseItemId).filter(Boolean));
    const skipped: Array<{ nombre: string; motivo: string }> = [];
    const toCopy = items.filter((i) => {
      if (ownedItems.has(i.id) || (i.gtin && ownedGtins.has(i.gtin))) {
        skipped.push({ nombre: i.nombre, motivo: 'Ya está en tu Mercadería.' });
        return false;
      }
      return true;
    });
    if (toCopy.length === 0) return { copiados: 0, omitidos: skipped };

    // Categories first (each in its own transaction, like the panel does).
    const chains = new Map<string, Chain>();
    for (const item of toCopy) {
      const key = `${item.categoria.toLowerCase()}|${(item.subcategoria ?? '').toLowerCase()}`;
      if (!chains.has(key))
        chains.set(key, await this.chainFor(db, companyId, item.categoria, item.subcategoria));
    }

    // Barcodes of presentations already used in the business stay off the copy.
    const presentationGtins = toCopy.flatMap((i) =>
      (i.presentaciones as BasePresentation[]).flatMap((p) => (p.gtin ? [p.gtin] : [])),
    );
    const usedPresentationGtins = new Set(
      (
        await db.presentacion.findMany({
          where: { codigoBarras: { in: presentationGtins } },
          select: { codigoBarras: true },
        })
      ).map((p) => p.codigoBarras),
    );

    try {
      const created = await db.$transaction(async (tx) => {
        const codes = new Map<string, string[]>();
        let count = 0;
        for (const item of toCopy) {
          const chain = chains.get(
            `${item.categoria.toLowerCase()}|${(item.subcategoria ?? '').toLowerCase()}`,
          ) as Chain;
          if (!codes.has(chain.prefijo)) {
            codes.set(
              chain.prefijo,
              (
                await tx.producto.findMany({
                  where: { codigoInterno: { startsWith: `${chain.prefijo}-` } },
                  select: { codigoInterno: true },
                })
              ).map((p) => p.codigoInterno),
            );
          }
          const taken = codes.get(chain.prefijo) as string[];
          const codigoInterno = nextInternalCode(chain.prefijo, taken);
          taken.push(codigoInterno);
          const price = wanted.get(item.id) as { costo: number; precioMinorista: number };
          const product = await tx.producto.create({
            data: {
              businessId: companyId,
              nombre: item.contenido ? `${item.nombre} ${item.contenido}` : item.nombre,
              codigoInterno,
              codigoBarras: item.gtin,
              marca: item.marca,
              unidadBase: item.unidadBase,
              costo: price.costo,
              precioMinorista: price.precioMinorista,
              familiaId: chain.familiaId,
              subfamiliaId: chain.subfamiliaId,
              tipoId: chain.tipoId,
              subtipoId: chain.subtipoId,
              catalogoBaseItemId: item.id,
              catalogoBaseVersion: catalog.version,
            },
          });
          for (const [orden, p] of (item.presentaciones as BasePresentation[]).entries()) {
            await tx.presentacion.create({
              data: {
                businessId: companyId,
                productoId: product.id,
                nombre: p.nombre,
                factorConversion: p.factor,
                codigoBarras: p.gtin && !usedPresentationGtins.has(p.gtin) ? p.gtin : null,
                orden: (orden + 1) * 10,
              },
            });
          }
          await recordAudit(tx, companyId, userId, {
            accion: 'PRODUCTO_CREADO',
            entidad: 'Producto',
            entidadId: product.id,
            despues: {
              nombre: product.nombre,
              codigoInterno,
              costo: product.costo,
              precioMinorista: product.precioMinorista,
              origen: { catalogoBase: catalog.nombre, version: catalog.version },
            },
          });
          count++;
        }
        return count;
      });
      return { copiados: created, omitidos: skipped };
    } catch (error) {
      if (isUnique(error)) {
        throw new ConflictException('Otro producto se creó al mismo tiempo; probá de nuevo.');
      }
      throw error;
    }
  }

  /** The category chain by name, created when missing (inactive ones are not reused). */
  private async chainFor(
    db: ScopedDb,
    companyId: string,
    categoria: string,
    subcategoria: string | null,
  ): Promise<Chain> {
    const families = await db.familia.findMany({
      select: { id: true, nombre: true, prefijo: true, activo: true },
    });
    let family = families.find((f) => same(f.nombre, categoria));
    if (family && !family.activo) {
      throw new ConflictException(
        `La categoría «${family.nombre}» está desactivada: activala para copiar sus productos.`,
      );
    }
    if (!family) {
      const created = await this.structure.createCategory(db, companyId, categoria);
      family = { id: created.id, nombre: created.nombre, prefijo: created.prefijo, activo: true };
    }
    const subName = subcategoria?.trim() || GENERAL_NAME;
    const subs = await db.subfamilia.findMany({
      where: { familiaId: family.id },
      select: { id: true, nombre: true, prefijo: true, activo: true },
    });
    let sub =
      subName === GENERAL_NAME
        ? subs.find((s) => s.prefijo === GENERAL_PREFIX)
        : subs.find((s) => same(s.nombre, subName));
    if (sub && !sub.activo) {
      throw new ConflictException(
        `La subcategoría «${sub.nombre}» está desactivada: activala para copiar sus productos.`,
      );
    }
    if (!sub) {
      const created = await this.structure.createSubcategory(db, companyId, family.id, subName);
      sub = { id: created.id, nombre: created.nombre, prefijo: created.prefijo, activo: true };
    }
    const tipo = await db.tipo.findFirst({
      where: { subfamiliaId: sub.id, prefijo: GENERAL_PREFIX },
      select: { id: true },
    });
    const subtipo = tipo
      ? await db.subtipo.findFirst({
          where: { tipoId: tipo.id, prefijo: GENERAL_PREFIX },
          select: { id: true },
        })
      : null;
    if (!tipo || !subtipo)
      throw new ConflictException(`La subcategoría «${sub.nombre}» no tiene su tipo «General».`);
    return {
      familiaId: family.id,
      subfamiliaId: sub.id,
      tipoId: tipo.id,
      subtipoId: subtipo.id,
      prefijo: family.prefijo.trim(),
    };
  }
}
