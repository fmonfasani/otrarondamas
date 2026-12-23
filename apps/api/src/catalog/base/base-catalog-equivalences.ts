import { Prisma } from '@prisma/client';
import type { CompanyScopedPrismaService } from '../../prisma/company-scoped-prisma.service';
import { GENERAL_NAME, GENERAL_PREFIX } from '../catalog-codes';

/**
 * D-CATB-02 step 2 (Owner 2026-12-23) — where a business puts each Wapsell standard category of the
 * base catalogs: one of its own Familia + Subfamilia (D-CATB-03), remembered per business.
 */
type ScopedDb = ReturnType<CompanyScopedPrismaService['forCompany']>;

export type EquivalenceKey = { categoria: string; subcategoria: string };
/** Where a Wapsell category would go: saved before, found by name, or new (created on copy). */
export type Destination = {
  categoria: string;
  subcategoria: string | null;
  origen: 'GUARDADA' | 'POR_NOMBRE' | 'NUEVA';
  familiaId: string | null;
  subfamiliaId: string | null;
  familia: string;
  subfamilia: string;
};

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** The stored key: trimmed and in lower case, '' for no subcategory (CHECK in the migration). */
export const equivalenceKey = (categoria: string, subcategoria: string | null | undefined) => ({
  categoria: categoria.trim().toLowerCase(),
  subcategoria: (subcategoria ?? '').trim().toLowerCase(),
});
export const keyText = (key: EquivalenceKey) => `${key.categoria}|${key.subcategoria}`;

/** The business's saved equivalence for a Wapsell category, if any. */
export function savedEquivalence(db: ScopedDb, key: EquivalenceKey) {
  return db.equivalenciaCategoria.findFirst({
    where: key,
    select: { id: true, familiaId: true, subfamiliaId: true },
  });
}

/** Saves (or moves) the equivalence; a concurrent save of the same key keeps the first one. */
export async function saveEquivalence(
  db: ScopedDb,
  companyId: string,
  key: EquivalenceKey,
  target: { familiaId: string; subfamiliaId: string },
) {
  const current = await savedEquivalence(db, key);
  if (current) {
    if (current.familiaId === target.familiaId && current.subfamiliaId === target.subfamiliaId)
      return;
    await db.equivalenciaCategoria.update({
      where: { id: current.id },
      data: { familiaId: target.familiaId, subfamiliaId: target.subfamiliaId },
    });
    return;
  }
  const data = { familiaId: target.familiaId, subfamiliaId: target.subfamiliaId };
  try {
    await db.equivalenciaCategoria.create({ data: { businessId: companyId, ...key, ...data } });
  } catch (error) {
    if (!(error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002'))
      throw error;
  }
}

/**
 * What copying from these Wapsell categories would do, without changing anything: the screen shows
 * it so the owner can confirm or choose another of their categories.
 */
export async function previewDestinations(
  db: ScopedDb,
  pairs: Array<{ categoria: string; subcategoria: string | null }>,
): Promise<Destination[]> {
  const unique = new Map<string, { categoria: string; subcategoria: string | null }>();
  for (const pair of pairs) {
    const k = keyText(equivalenceKey(pair.categoria, pair.subcategoria));
    if (!unique.has(k)) unique.set(k, pair);
  }
  if (unique.size === 0) return [];
  const keys = [...unique.values()].map((p) => equivalenceKey(p.categoria, p.subcategoria));
  const [families, subfamilies, saved] = await Promise.all([
    db.familia.findMany({ select: { id: true, nombre: true } }),
    db.subfamilia.findMany({ select: { id: true, nombre: true, prefijo: true, familiaId: true } }),
    db.equivalenciaCategoria.findMany({
      where: { OR: keys },
      select: { categoria: true, subcategoria: true, familiaId: true, subfamiliaId: true },
    }),
  ]);
  const savedBy = new Map(saved.map((s) => [keyText(s), s]));
  return [...unique.values()].map((pair) => {
    const subName = pair.subcategoria?.trim() || GENERAL_NAME;
    const base = { categoria: pair.categoria, subcategoria: pair.subcategoria };
    const stored = savedBy.get(keyText(equivalenceKey(pair.categoria, pair.subcategoria)));
    if (stored) {
      const family = families.find((f) => f.id === stored.familiaId);
      const sub = subfamilies.find((s) => s.id === stored.subfamiliaId);
      if (family && sub)
        return {
          ...base,
          origen: 'GUARDADA' as const,
          familiaId: family.id,
          subfamiliaId: sub.id,
          familia: family.nombre,
          subfamilia: sub.nombre,
        };
    }
    const family = families.find((f) => same(f.nombre, pair.categoria));
    const sub = family
      ? subfamilies.find(
          (s) =>
            s.familiaId === family.id &&
            (subName === GENERAL_NAME ? s.prefijo === GENERAL_PREFIX : same(s.nombre, subName)),
        )
      : undefined;
    return {
      ...base,
      origen: family && sub ? ('POR_NOMBRE' as const) : ('NUEVA' as const),
      familiaId: family?.id ?? null,
      subfamiliaId: sub?.id ?? null,
      familia: family?.nombre ?? pair.categoria.trim(),
      subfamilia: sub?.nombre ?? subName,
    };
  });
}
