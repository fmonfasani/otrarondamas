import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { CompanyScopedPrismaService } from '../../prisma/company-scoped-prisma.service';
import { recordAudit } from '../../auditoria/audit-catalog';
import type { BasePresentation } from './base-catalog-sheet';

const baseName = (item: { nombre: string; contenido: string | null }) =>
  item.contenido ? `${item.nombre} ${item.contenido}` : item.nombre;

/**
 * F1e E4 (Owner 2026-12-11, D-F1e-5) — when Wapsell changes a base product a business copied, the
 * business sees «hay una actualización» and decides: apply it (name, brand, barcode and any new
 * pack) or keep its own. Prices and costs are never touched. Nothing changes on its own.
 */
@Injectable()
export class BaseCatalogUpdatesService {
  constructor(private readonly prismaFactory: CompanyScopedPrismaService) {}

  /** The business's copied products whose base changed after the version it copied. */
  async pending(companyId: string) {
    const db = this.prismaFactory.forCompany(companyId);
    const copied = await db.producto.findMany({
      where: { activo: true, catalogoBaseItemId: { not: null } },
      select: {
        id: true,
        nombre: true,
        marca: true,
        codigoBarras: true,
        catalogoBaseItemId: true,
        catalogoBaseVersion: true,
        Presentacion: { select: { nombre: true } },
      },
    });
    if (copied.length === 0) return [];
    const items = await db.catalogoBaseItem.findMany({
      where: { id: { in: copied.map((p) => p.catalogoBaseItemId as string) } },
      include: { Catalogo: { select: { nombre: true, version: true } } },
    });
    const byId = new Map(items.map((i) => [i.id, i]));
    return copied.flatMap((p) => {
      const item = byId.get(p.catalogoBaseItemId as string);
      if (!item || item.versionCambio <= (p.catalogoBaseVersion ?? 0)) return [];
      const have = new Set(p.Presentacion.map((x) => x.nombre.toLowerCase()));
      return [
        {
          productoId: p.id,
          catalogo: item.Catalogo.nombre,
          actual: { nombre: p.nombre, marca: p.marca, codigoBarras: p.codigoBarras },
          nuevo: { nombre: baseName(item), marca: item.marca, codigoBarras: item.gtin },
          packsNuevos: (item.presentaciones as BasePresentation[])
            .filter((x) => !have.has(x.nombre.toLowerCase()))
            .map((x) => x.nombre),
        },
      ];
    });
  }

  /** Applies the base's changes to the product, or keeps the business's own (`aplicar` false). */
  async resolve(companyId: string, userId: string, productId: string, aplicar: boolean) {
    const db = this.prismaFactory.forCompany(companyId);
    const product = await db.producto.findFirst({
      where: { id: productId, catalogoBaseItemId: { not: null } },
      include: { Presentacion: { select: { nombre: true, orden: true } } },
    });
    if (!product) throw new NotFoundException('Producto no encontrado');
    const item = await db.catalogoBaseItem.findFirst({
      where: { id: product.catalogoBaseItemId as string },
      include: { Catalogo: { select: { version: true } } },
    });
    if (!item) throw new NotFoundException('El producto ya no está en el catálogo base');
    const version = item.Catalogo.version;
    if (!aplicar) {
      await db.producto.update({
        where: { id: product.id },
        data: { catalogoBaseVersion: version },
      });
      return { aplicado: false };
    }
    // A barcode another product of the business already uses stays as it was.
    const barcodeTaken =
      item.gtin !== null &&
      item.gtin !== product.codigoBarras &&
      (await db.producto.count({ where: { codigoBarras: item.gtin, id: { not: product.id } } })) >
        0;
    const have = new Set(product.Presentacion.map((x) => x.nombre.toLowerCase()));
    const newPacks = (item.presentaciones as BasePresentation[]).filter(
      (x) => !have.has(x.nombre.toLowerCase()),
    );
    const usedPackCodes = new Set(
      (
        await db.presentacion.findMany({
          where: { codigoBarras: { in: newPacks.flatMap((x) => (x.gtin ? [x.gtin] : [])) } },
          select: { codigoBarras: true },
        })
      ).map((x) => x.codigoBarras),
    );
    const after = {
      nombre: baseName(item),
      marca: item.marca,
      codigoBarras: barcodeTaken ? product.codigoBarras : item.gtin,
    };
    try {
      await db.$transaction(async (tx) => {
        await tx.producto.update({
          where: { id: product.id },
          data: { ...after, catalogoBaseVersion: version },
        });
        let orden = Math.max(0, ...product.Presentacion.map((x) => x.orden));
        for (const pack of newPacks) {
          orden += 10;
          await tx.presentacion.create({
            data: {
              businessId: companyId,
              productoId: product.id,
              nombre: pack.nombre,
              factorConversion: pack.factor,
              codigoBarras: pack.gtin && !usedPackCodes.has(pack.gtin) ? pack.gtin : null,
              orden,
            },
          });
        }
        await recordAudit(tx, companyId, userId, {
          accion: 'PRODUCTO_EDITADO',
          entidad: 'Producto',
          entidadId: product.id,
          antes: {
            nombre: product.nombre,
            marca: product.marca,
            codigoBarras: product.codigoBarras,
          },
          despues: {
            ...after,
            packsNuevos: newPacks.map((x) => x.nombre),
            origen: 'catálogo base',
          },
        });
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('Ese código de barras o pack ya existe en tu Mercadería.');
      }
      throw error;
    }
    return { aplicado: true, codigoBarrasConservado: barcodeTaken };
  }
}
