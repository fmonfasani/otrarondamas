import { NotFoundException } from '@nestjs/common';
import type { CompanyScopedPrismaService } from '../prisma/company-scoped-prisma.service';
import { resolveCode } from './code-resolver';
import { classifyCode, externalCodeOf, gtinVariants } from './product-identifiers';
import { baseProductName, itemFields } from './base/base-catalog.shared';
import { previewDestinations } from './base/base-catalog-equivalences';

type ScopedDb = ReturnType<CompanyScopedPrismaService['forCompany']>;

/** A category of the business that a suggestion points to; `nueva` when the business lacks it. */
type SuggestedCategory = { id: string | null; nombre: string; nueva: boolean };

/** SSD-CAT-ALTA-001 §24: what the quick create may fill in. Nothing is saved (BR-ALTA-002). */
export type Suggestion = {
  /** The base item it comes from: the quick create links the product to it (F1e E4). */
  itemId: string;
  titulo: string;
  marca: string | null;
  categoria: SuggestedCategory | null;
  subcategoria: SuggestedCategory | null;
  unidadBase: string;
  atributos: Array<{ nombre: string; valor: string }>;
  /** The published base catalog it came from, to show the source. */
  catalogo: string;
};

export type CodeLookup = {
  /** The product of the business that already has this code: the create stops (BR-ALTA-007). */
  existente: { id: string; nombre: string } | null;
  /** Why this code cannot be the product's code (for instance, a Wapsell QR: BR-ALTA-008). */
  problema: string | null;
  fuente: 'CATALOGO_BASE' | 'NINGUNA';
  sugerencia: Suggestion | null;
};

const NOTHING: Omit<CodeLookup, 'problema'> = {
  existente: null,
  fuente: 'NINGUNA',
  sugerencia: null,
};

/** How much a base item fills in: with several catalogs carrying the code, the fullest wins. */
const filled = (item: {
  marca: string | null;
  categoria: string | null;
  contenido: string | null;
}) =>
  Number(item.categoria !== null) * 4 +
  Number(item.marca !== null) * 2 +
  Number(item.contenido !== null);

/**
 * SSD-CAT-ALTA-001, first source of D-ALTA-04 A: the code read in the quick create, looked up in
 * the business's own products and then in the published base catalogs. Open Food Facts (D-ALTA-11)
 * and the AI (D-ALTA-03) come after, in their own stages.
 */
export async function lookupCode(db: ScopedDb, raw: string): Promise<CodeLookup> {
  const owner = await resolveCode(db, raw).catch((error) => {
    if (error instanceof NotFoundException) return null;
    throw error;
  });
  if (owner) {
    return {
      ...NOTHING,
      problema: null,
      existente: { id: owner.producto.id, nombre: owner.producto.nombre },
    };
  }
  const external = externalCodeOf(raw);
  if ('problema' in external) return { ...NOTHING, problema: external.problema };

  const read = classifyCode(raw);
  if (read?.kind !== 'gtin') return { ...NOTHING, problema: null };

  // The business's scoped client: RLS shows only published catalogs; the filter says so too.
  const items = await db.catalogoBaseItem.findMany({
    where: { gtin: { in: gtinVariants(read.digits) }, Catalogo: { estado: 'PUBLICADO' } },
    select: { ...itemFields, Catalogo: { select: { nombre: true } } },
    orderBy: [{ Catalogo: { nombre: 'asc' } }, { orden: 'asc' }],
    take: 10,
  });
  if (items.length === 0) return { ...NOTHING, problema: null };
  const item = items.reduce((best, next) => (filled(next) > filled(best) ? next : best));

  let categoria: SuggestedCategory | null = null;
  let subcategoria: SuggestedCategory | null = null;
  if (item.categoria) {
    // D-CATB-02: the business's saved equivalence, else its category of the same name, else new.
    const [destination] = await previewDestinations(db, [
      { categoria: item.categoria, subcategoria: item.subcategoria },
    ]);
    categoria = {
      id: destination.familiaId,
      nombre: destination.familia,
      nueva: !destination.familiaId,
    };
    subcategoria = {
      id: destination.subfamiliaId,
      nombre: destination.subfamilia,
      nueva: !destination.subfamiliaId,
    };
  }

  return {
    existente: null,
    problema: null,
    fuente: 'CATALOGO_BASE',
    sugerencia: {
      itemId: item.id,
      titulo: baseProductName(item),
      marca: item.marca,
      categoria,
      subcategoria,
      unidadBase: item.unidadBase,
      atributos: item.contenido ? [{ nombre: 'Contenido', valor: item.contenido }] : [],
      catalogo: item.Catalogo.nombre,
    },
  };
}

/** The base item a quick-created product is linked to, like a copied one (F1e E4). */
export type BaseLink = { itemId: string; version: number; catalogo: string };

/**
 * The suggested base item, only while it still describes this product: same barcode (with or
 * without leading zeros) and a published catalog. Otherwise the product is created unlinked.
 */
export async function baseLinkFor(
  db: ScopedDb,
  itemId: string | undefined,
  barcode: string | undefined,
): Promise<BaseLink | null> {
  if (!itemId || !barcode) return null;
  const item = await db.catalogoBaseItem.findFirst({
    where: { id: itemId, gtin: { in: gtinVariants(barcode) }, Catalogo: { estado: 'PUBLICADO' } },
    select: { id: true, Catalogo: { select: { version: true, nombre: true } } },
  });
  return item
    ? { itemId: item.id, version: item.Catalogo.version, catalogo: item.Catalogo.nombre }
    : null;
}
