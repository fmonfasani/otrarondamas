import type { CompanyScopedPrismaService } from '../prisma/company-scoped-prisma.service';
import { byText, typedText } from '../search/list-search';
import { storedAttributes } from './product-attributes';
import {
  codeOf,
  readyScorer,
  readyTexts,
  type ReadyTexts,
  type SearchedTexts,
} from './product-search';

type ScopedClient = ReturnType<CompanyScopedPrismaService['forCompany']>;
type Named = { id: string; nombre: string; prefijo?: string };
type Light = Omit<SearchedTexts, 'atributos'> & { id: string; atributos: unknown };
type Index = {
  version: string;
  readAt: number;
  products: Array<{ id: string; nombre: string; texts: ReadyTexts }>;
  /** The products of each whole code: what a scanner asks for is not searched, it is known. */
  byCode: Map<string, string[]>;
};

/** The Businesses kept ready, and for how long at most whatever their version says. */
const MAX_READY = 30;
const MAX_AGE = 5 * 60_000;
const ready = new Map<string, Index>();

/** «General» is the category itself (OR-B4-028): never found by that word. */
const namesById = (list: Named[]) =>
  new Map(list.map((x) => [x.id, x.prefijo === 'GEN' ? '' : x.nombre]));

/**
 * Changes when any product, code or category of the Business does. It costs a fraction of reading
 * them, and the counter asks at every pause while typing.
 */
async function versionOf(db: ScopedClient, companyId: string): Promise<string> {
  const [{ version }] = await db.$queryRaw<Array<{ version: string }>>`
    SELECT string_agg(t."n" || '@' || coalesce(t."last"::text, ''), '|' ORDER BY t."k") AS "version"
    FROM (
      SELECT 1 AS "k", count(*) AS "n", max("updatedAt") AS "last" FROM "Producto"
      WHERE "businessId" = ${companyId}
      UNION ALL SELECT 2, count(*), max("updatedAt") FROM "IdentificadorProducto"
      WHERE "businessId" = ${companyId}
      UNION ALL SELECT 3, count(*), max("updatedAt") FROM "Presentacion"
      WHERE "businessId" = ${companyId}
      UNION ALL SELECT 4, count(*), max("updatedAt") FROM "Familia"
      WHERE "businessId" = ${companyId}
      UNION ALL SELECT 5, count(*), max("updatedAt") FROM "Subfamilia"
      WHERE "businessId" = ${companyId}
      UNION ALL SELECT 6, count(*), max("updatedAt") FROM "Tipo"
      WHERE "businessId" = ${companyId}
      UNION ALL SELECT 7, count(*), max("updatedAt") FROM "Subtipo"
      WHERE "businessId" = ${companyId}
    ) t`;
  return version;
}

async function readIndex(db: ScopedClient, companyId: string) {
  const named = { id: true, nombre: true, prefijo: true } as const;
  const [[{ filas }], ...levels] = await Promise.all([
    db.$queryRaw<Array<{ filas: string | null }>>`
      SELECT json_agg(x)::text AS filas FROM (
        SELECT p."id", p."nombre", p."codigoInterno", p."marca", p."familiaId", p."subfamiliaId",
               p."tipoId", p."subtipoId", p."atributos",
               array_remove(coalesce(c."codigos", '{}') || p."codigoBarras", NULL) AS "codigos",
               '{}'::text[] AS "proveedores", '{}'::text[] AS "codigosProveedor"
        FROM "Producto" p
        LEFT JOIN (
          SELECT "productoId", array_agg("codigo") AS "codigos" FROM (
            SELECT "productoId", "valor" AS "codigo" FROM "IdentificadorProducto"
            WHERE "businessId" = ${companyId} AND "activo"
            UNION ALL
            SELECT "productoId", "codigoBarras" FROM "Presentacion"
            WHERE "businessId" = ${companyId} AND "activo" AND "codigoBarras" IS NOT NULL
          ) k GROUP BY 1
        ) c ON c."productoId" = p."id"
        WHERE p."businessId" = ${companyId} AND p."activo"
      ) x`,
    db.familia.findMany({ select: { id: true, nombre: true } }),
    db.subfamilia.findMany({ select: named }),
    db.tipo.findMany({ select: named }),
    db.subtipo.findMany({ select: named }),
  ]);
  const [categoria, subcategoria, tipo, subtipo] = (levels as Named[][]).map(namesById);
  const names = { categoria, subcategoria, tipo, subtipo, proveedor: new Map<string, string>() };
  const products = (JSON.parse(filas ?? '[]') as Light[]).map((p) => ({
    id: p.id,
    nombre: p.nombre,
    texts: readyTexts({ ...p, atributos: storedAttributes(p.atributos) }, names),
  }));
  products.sort((a, b) => byText(a.nombre, b.nombre));
  const byCode = new Map<string, string[]>();
  for (const { id, texts } of products) {
    for (const code of new Set(texts.codes)) byCode.set(code, [...(byCode.get(code) ?? []), id]);
  }
  return { products, byCode };
}

/** What the index finds, the most alike first. A whole code brings its product alone. */
function idsIn({ products, byCode }: Index, search: string, limit: number): string[] {
  const q = typedText(search);
  const code = codeOf(q);
  const exact = code.length >= 3 ? byCode.get(code) : undefined;
  if (exact) return exact.slice(0, limit);
  const score = readyScorer(q);
  // They come by name already, and sorting keeps the order of what is equally alike.
  return products
    .map(({ id, texts }) => ({ id, score: score(texts) }))
    .filter((f) => f.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((f) => f.id);
}

/**
 * SSD-SRC-001 stage 3 — the counter finds products with the same rules as every list (slips, word
 * order, brand, category, any code), and selling cannot wait. So the names and codes are kept
 * between one search and the next: only what a product is found by, each Business its own. `load`
 * reads the rest (price, offers, stock) every time.
 *
 * Whether something changed is asked while the products load: when it did, which is rare, what was
 * loaded is thrown away and the search starts again with what there is now.
 */
export async function counterSearch<Product extends { id: string }>(
  db: ScopedClient,
  companyId: string,
  { search, limit }: { search: string; limit: number },
  load: (ids: string[]) => Promise<Product[]>,
): Promise<Product[]> {
  const inOrder = async (index: Index) => {
    const ids = idsIn(index, search, limit);
    const byId = new Map((await load(ids)).map((product) => [product.id, product]));
    return ids.flatMap((id) => byId.get(id) ?? []);
  };
  const kept = ready.get(companyId);
  const usable = kept && Date.now() - kept.readAt < MAX_AGE;
  const [version, products] = await Promise.all([
    versionOf(db, companyId),
    usable ? inOrder(kept) : null,
  ]);
  if (usable && products && kept.version === version) return products;
  // The version was read before the index: a change in between only reads it once more.
  const index = { version, readAt: Date.now(), ...(await readIndex(db, companyId)) };
  // The newest one goes at the end; the first is the one that leaves.
  ready.delete(companyId);
  ready.set(companyId, index);
  if (ready.size > MAX_READY) ready.delete(ready.keys().next().value!);
  return inOrder(index);
}
