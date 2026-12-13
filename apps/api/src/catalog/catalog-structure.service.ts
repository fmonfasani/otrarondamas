import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { CompanyScopedPrismaService } from '../prisma/company-scoped-prisma.service';
import { recordAudit } from '../auditoria/audit-catalog';
import { GENERAL_NAME, GENERAL_PREFIX, derivePrefix, nextInternalCode } from './catalog-codes';

type ScopedDb = ReturnType<CompanyScopedPrismaService['forCompany']>;
type ScopedTx = Parameters<Parameters<ScopedDb['$transaction']>[0]>[0];

const isUniqueViolation = (error: unknown) =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';

/**
 * OR-B4-028 — the panel manages category (Familia) and subcategory (Subfamilia); the
 * Tipo/Subtipo levels the model requires are created as "General" (prefix GEN) under
 * every Subfamilia, so a product can always point to the full 4-level chain.
 *
 * Every query runs on the company-scoped client the caller resolved from the actor's
 * Membership: a Familia of another company is simply not found.
 */
@Injectable()
export class CatalogStructureService {
  /** Creates a category with its "General" subcategory, type and subtype. */
  async createCategory(db: ScopedDb, companyId: string, nombre: string) {
    const name = nombre.trim();
    try {
      return await db.$transaction(async (tx) => {
        const taken = await tx.familia.findMany({ select: { prefijo: true } });
        const familia = await tx.familia.create({
          data: {
            businessId: companyId,
            nombre: name,
            prefijo: derivePrefix(
              name,
              taken.map((f) => f.prefijo),
            ),
          },
        });
        const subfamilia = await this.createGeneralChain(tx, companyId, familia.id, GENERAL_NAME);
        return { ...familia, subfamilias: [subfamilia] };
      });
    } catch (error) {
      if (isUniqueViolation(error))
        throw new ConflictException('Ya existe una categoría con ese nombre');
      throw error;
    }
  }

  /** Creates a subcategory (Subfamilia) inside a category of the same company. */
  async createSubcategory(db: ScopedDb, companyId: string, familiaId: string, nombre: string) {
    const familia = await db.familia.findUnique({ where: { id: familiaId } });
    if (!familia || !familia.activo) throw new NotFoundException('Categoría no encontrada');
    try {
      return await db.$transaction((tx) =>
        this.createGeneralChain(tx, companyId, familia.id, nombre.trim()),
      );
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException('Ya existe una subcategoría con ese nombre en esta categoría');
      }
      throw error;
    }
  }

  /** Subfamilia + its "General" Tipo + its "General" Subtipo. */
  private async createGeneralChain(
    tx: ScopedTx,
    companyId: string,
    familiaId: string,
    nombre: string,
  ) {
    const taken = await tx.subfamilia.findMany({ where: { familiaId }, select: { prefijo: true } });
    const subfamilia = await tx.subfamilia.create({
      data: {
        businessId: companyId,
        familiaId,
        nombre,
        prefijo:
          nombre === GENERAL_NAME
            ? GENERAL_PREFIX
            : derivePrefix(nombre, [...taken.map((s) => s.prefijo), GENERAL_PREFIX]),
      },
    });
    const tipo = await tx.tipo.create({
      data: {
        businessId: companyId,
        subfamiliaId: subfamilia.id,
        nombre: GENERAL_NAME,
        prefijo: GENERAL_PREFIX,
      },
    });
    const subtipo = await tx.subtipo.create({
      data: {
        businessId: companyId,
        tipoId: tipo.id,
        nombre: GENERAL_NAME,
        prefijo: GENERAL_PREFIX,
      },
    });
    return { ...subfamilia, tipoId: tipo.id, subtipoId: subtipo.id };
  }

  /**
   * F2a — renames and/or (de)activates a category. A category with active products cannot be
   * deactivated (move or deactivate them first), so no product is left under a hidden category.
   * Deactivating hides its subcategories too; reactivating brings back only the category: its
   * subcategories are reactivated one by one.
   */
  async updateCategory(
    db: ScopedDb,
    companyId: string,
    userId: string,
    familiaId: string,
    change: { nombre?: string; activo?: boolean },
  ) {
    const familia = await db.familia.findUnique({ where: { id: familiaId } });
    if (!familia) throw new NotFoundException('Categoría no encontrada');
    const nombre = change.nombre?.trim();
    if (change.activo === false && familia.activo) {
      const active = await db.producto.count({ where: { familiaId, activo: true } });
      if (active > 0) throw new ConflictException(withProducts(active, 'la categoría'));
    }
    try {
      return await db.$transaction(async (tx) => {
        const updated = await tx.familia.update({
          where: { id: familiaId },
          data: { nombre, activo: change.activo },
        });
        if (change.activo === false) await this.setSubcategoriesActive(tx, { familiaId }, false);
        await this.audit(tx, companyId, userId, 'Familia', familia, updated);
        return updated;
      });
    } catch (error) {
      if (isUniqueViolation(error))
        throw new ConflictException('Ya existe una categoría con ese nombre');
      throw error;
    }
  }

  /**
   * F2a — renames, (de)activates and/or moves a subcategory to another category of the business.
   * Moving it takes its products along (their category changes with it).
   */
  async updateSubcategory(
    db: ScopedDb,
    companyId: string,
    userId: string,
    subfamiliaId: string,
    change: { nombre?: string; activo?: boolean; familiaId?: string },
  ) {
    const subfamilia = await db.subfamilia.findUnique({ where: { id: subfamiliaId } });
    if (!subfamilia) throw new NotFoundException('Subcategoría no encontrada');
    const familiaId = change.familiaId ?? subfamilia.familiaId;
    const moving = familiaId !== subfamilia.familiaId;
    const familia = await db.familia.findUnique({ where: { id: familiaId } });
    if (!familia) throw new NotFoundException('Categoría no encontrada');
    if ((moving || change.activo === true) && !familia.activo) {
      throw new BadRequestException('La categoría está desactivada. Activala primero.');
    }
    if (change.activo === false && subfamilia.activo) {
      const active = await db.producto.count({ where: { subfamiliaId, activo: true } });
      if (active > 0) throw new ConflictException(withProducts(active, 'la subcategoría'));
    }
    try {
      return await db.$transaction(async (tx) => {
        let prefijo: string | undefined;
        if (moving) {
          const taken = await tx.subfamilia.findMany({
            where: { familiaId },
            select: { prefijo: true },
          });
          const used = taken.map((s) => s.prefijo);
          if (used.includes(subfamilia.prefijo)) {
            prefijo = derivePrefix(change.nombre?.trim() ?? subfamilia.nombre, [
              ...used,
              GENERAL_PREFIX,
            ]);
          }
        }
        const updated = await tx.subfamilia.update({
          where: { id: subfamiliaId },
          data: { nombre: change.nombre?.trim(), activo: change.activo, familiaId, prefijo },
        });
        if (change.activo !== undefined) {
          await this.setSubcategoriesActive(tx, { id: subfamiliaId }, change.activo);
        }
        if (moving) {
          await tx.producto.updateMany({ where: { subfamiliaId }, data: { familiaId } });
        }
        await this.audit(tx, companyId, userId, 'Subfamilia', subfamilia, updated);
        return updated;
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException('Ya existe una subcategoría con ese nombre en esa categoría');
      }
      throw error;
    }
  }

  /**
   * F2a — moves products from one subcategory to another (all of them, or the ones listed). They
   * take the destination's category and its General type and subtype.
   */
  async moveProducts(
    db: ScopedDb,
    companyId: string,
    userId: string,
    fromSubfamiliaId: string,
    toSubfamiliaId: string,
    productoIds?: string[],
  ) {
    if (fromSubfamiliaId === toSubfamiliaId) {
      throw new BadRequestException('Elegí una subcategoría distinta.');
    }
    const [from, to] = await Promise.all([
      db.subfamilia.findUnique({ where: { id: fromSubfamiliaId } }),
      db.subfamilia.findUnique({ where: { id: toSubfamiliaId } }),
    ]);
    if (!from || !to) throw new NotFoundException('Subcategoría no encontrada');
    if (!to.activo) throw new BadRequestException('La subcategoría de destino está desactivada.');
    const tipo = await db.tipo.findFirst({
      where: { subfamiliaId: to.id, activo: true },
      orderBy: { createdAt: 'asc' },
    });
    const subtipo = tipo
      ? await db.subtipo.findFirst({
          where: { tipoId: tipo.id, activo: true },
          orderBy: { createdAt: 'asc' },
        })
      : null;
    if (!tipo || !subtipo) {
      throw new ConflictException('La subcategoría de destino no tiene tipo y subtipo activos.');
    }
    return db.$transaction(async (tx) => {
      const where = {
        subfamiliaId: from.id,
        ...(productoIds ? { id: { in: productoIds } } : {}),
      };
      const products = await tx.producto.findMany({ where, select: { id: true, nombre: true } });
      if (productoIds && products.length !== new Set(productoIds).size) {
        throw new BadRequestException('Algún producto no está en esa subcategoría.');
      }
      if (products.length === 0) return { movidos: 0 };
      await tx.producto.updateMany({
        where,
        data: {
          familiaId: to.familiaId,
          subfamiliaId: to.id,
          tipoId: tipo.id,
          subtipoId: subtipo.id,
        },
      });
      await recordAudit(tx, companyId, userId, {
        accion: 'PRODUCTOS_MOVIDOS',
        entidad: 'Subfamilia',
        entidadId: to.id,
        antes: { subfamilia: from.nombre, subfamiliaId: from.id },
        despues: {
          subfamilia: to.nombre,
          subfamiliaId: to.id,
          cantidad: products.length,
          productos: products.slice(0, 50).map((p) => p.nombre),
        },
      });
      return { movidos: products.length };
    });
  }

  /**
   * F1d (Owner 2026-12-11, decision 6) — moves a category or a subcategory one place up or down
   * among its siblings. The siblings are renumbered 10, 20, 30… in their current order (manual
   * order first, then name) and the two neighbours swap places, so the order stays tidy.
   */
  async move(
    db: ScopedDb,
    companyId: string,
    userId: string,
    level: 'Familia' | 'Subfamilia',
    id: string,
    direction: 'arriba' | 'abajo',
  ) {
    return db.$transaction(async (tx) => {
      const orderBy = [{ orden: 'asc' as const }, { nombre: 'asc' as const }];
      let siblings: Array<{ id: string; nombre: string }>;
      if (level === 'Familia') {
        const found = await tx.familia.findUnique({ where: { id } });
        if (!found) throw new NotFoundException('Categoría no encontrada');
        siblings = await tx.familia.findMany({ orderBy, select: { id: true, nombre: true } });
      } else {
        const found = await tx.subfamilia.findUnique({ where: { id } });
        if (!found) throw new NotFoundException('Subcategoría no encontrada');
        siblings = await tx.subfamilia.findMany({
          where: { familiaId: found.familiaId },
          orderBy,
          select: { id: true, nombre: true },
        });
      }
      const at = siblings.findIndex((s) => s.id === id);
      const to = direction === 'arriba' ? at - 1 : at + 1;
      if (to < 0 || to >= siblings.length) return { movido: false };
      [siblings[at], siblings[to]] = [siblings[to], siblings[at]];
      for (const [index, sibling] of siblings.entries()) {
        const data = { orden: (index + 1) * 10 };
        if (level === 'Familia') await tx.familia.update({ where: { id: sibling.id }, data });
        else await tx.subfamilia.update({ where: { id: sibling.id }, data });
      }
      await recordAudit(tx, companyId, userId, {
        accion: 'CATEGORIA_EDITADA',
        entidad: level,
        entidadId: id,
        despues: { nombre: siblings[to].nombre, orden: (to + 1) * 10, movida: direction },
      });
      return { movido: true };
    });
  }

  /** A subcategory switches on or off together with its type and subtype levels. */
  private async setSubcategoriesActive(
    tx: ScopedTx,
    where: { id?: string; familiaId?: string },
    activo: boolean,
  ) {
    const subs = await tx.subfamilia.findMany({ where, select: { id: true } });
    const ids = subs.map((s) => s.id);
    if (ids.length === 0) return;
    await tx.subfamilia.updateMany({ where: { id: { in: ids } }, data: { activo } });
    await tx.tipo.updateMany({ where: { subfamiliaId: { in: ids } }, data: { activo } });
    const tipos = await tx.tipo.findMany({
      where: { subfamiliaId: { in: ids } },
      select: { id: true },
    });
    await tx.subtipo.updateMany({
      where: { tipoId: { in: tipos.map((t) => t.id) } },
      data: { activo },
    });
  }

  private async audit(
    tx: ScopedTx,
    companyId: string,
    userId: string,
    entidad: 'Familia' | 'Subfamilia',
    before: { id: string; nombre: string; activo: boolean; familiaId?: string },
    after: { id: string; nombre: string; activo: boolean; familiaId?: string },
  ) {
    let accion: 'CATEGORIA_EDITADA' | 'CATEGORIA_ACTIVADA' | 'CATEGORIA_DESACTIVADA' =
      'CATEGORIA_EDITADA';
    if (before.activo !== after.activo) {
      accion = after.activo ? 'CATEGORIA_ACTIVADA' : 'CATEGORIA_DESACTIVADA';
    }
    const pick = (o: typeof before) => ({
      nombre: o.nombre,
      activo: o.activo,
      ...(o.familiaId ? { familiaId: o.familiaId } : {}),
    });
    await recordAudit(tx, companyId, userId, {
      accion,
      entidad,
      entidadId: after.id,
      antes: pick(before),
      despues: pick(after),
    });
  }

  /**
   * Generates the next free `<Familia prefix>-NNNN` code for the company. The caller
   * retries on a unique violation (two products created at the same instant).
   */
  async nextProductCode(db: ScopedDb, familiaId: string) {
    const familia = await db.familia.findUnique({ where: { id: familiaId } });
    if (!familia) throw new NotFoundException('Familia no encontrada');
    const prefix = familia.prefijo.trim();
    const existing = await db.producto.findMany({
      where: { codigoInterno: { startsWith: `${prefix}-` } },
      select: { codigoInterno: true },
    });
    return nextInternalCode(
      prefix,
      existing.map((p) => p.codigoInterno),
    );
  }
}

function withProducts(count: number, what: string): string {
  const products = count === 1 ? '1 producto activo' : `${count} productos activos`;
  return `No se puede desactivar ${what}: tiene ${products}. Movelos o desactivalos primero.`;
}
