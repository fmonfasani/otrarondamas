import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuditoriaService } from '../auditoria/auditoria.service';
import { visibleBranchIds } from '../branches/branch-scope';
import { CompanyScopedPrismaService } from '../prisma/company-scoped-prisma.service';
import { dateRange, periodStart } from '../search/dates';
import {
  MAX_OPTIONS,
  WITHOUT,
  amountOf,
  chosenLists,
  oneOf,
  optionList,
  pageOf,
  suggestions,
  typedText,
  wordsScorer,
  type SearchOption,
} from '../search/list-search';
import { plain } from '../search/search-text';
import { SalesService } from './sales.service';

export const SALES_PAGE = 25;
const MAX_WORDS = 8;

type ScopedClient = ReturnType<CompanyScopedPrismaService['forCompany']>;
type Named = { id: string; nombre: string };
type Fixed = ReadonlyArray<readonly [string, string]>;

const LISTS = {
  cobro: [
    ['PENDIENTE', 'Sin cobrar'],
    ['PARCIAL', 'Cobro parcial'],
    ['COBRADA', 'Cobrada'],
  ],
  medio: [
    ['efectivo', 'Efectivo'],
    ['transferencia', 'Transferencia'],
    ['QR', 'QR / billetera'],
    ['tarjeta_debito', 'Débito'],
    ['tarjeta_credito', 'Crédito'],
    ['MERCADOPAGO', 'Mercado Pago'],
    ['cambio', 'Cambio de producto'],
    [WITHOUT, 'Sin pagos'],
  ],
  vendedor: undefined,
  cliente: undefined,
  producto: undefined,
  estado: [
    ['CONFIRMADA', 'Vigentes'],
    ['ANULADA', 'Anuladas'],
  ],
  comprobante: [
    ['PENDIENTE', 'Falta el comprobante'],
    ['EMITIDO', 'Comprobante emitido'],
    ['NO_CORRESPONDE', 'No corresponde'],
  ],
  origen: [
    ['mostrador', 'Mostrador'],
    ['pedido', 'Pedido de la tienda'],
  ],
} satisfies Record<string, Fixed | undefined>;
type Key = keyof typeof LISTS;
/** What the sale itself says; its products are in its lines. */
type OwnKey = Exclude<Key, 'producto'>;
const KEYS = Object.keys(LISTS) as Key[];
const OWN_KEYS = KEYS.filter((key): key is OwnKey => key !== 'producto');
const fixedOf = (key: Key): Fixed | undefined => LISTS[key];

/** The value of a sale in each list; its payment methods can be several, and so its products. */
const VALUES: Record<OwnKey, Prisma.Sql> = {
  cobro: Prisma.sql`v."cobro"`,
  medio: Prisma.sql`v."medios"`,
  vendedor: Prisma.sql`v."usuarioId"`,
  cliente: Prisma.sql`coalesce(v."clienteId", ${WITHOUT}::text)`,
  estado: Prisma.sql`v."estado"`,
  comprobante: Prisma.sql`v."comprobante"`,
  origen: Prisma.sql`v."origen"`,
};
/** Its column once worked out: the keys are the ones above, never what somebody typed. */
const column = (key: Key) => Prisma.raw(`"en_${key}"`);

const ORDERS: Record<string, Prisma.Sql> = {
  viejos: Prisma.sql`f."createdAt" ASC`,
  'total-desc': Prisma.sql`f."total" DESC, f."createdAt" DESC`,
  'total-asc': Prisma.sql`f."total" ASC, f."createdAt" DESC`,
};
const NEWEST = Prisma.sql`f."createdAt" DESC`;

type Counted = { campo: Key; valor: string; cantidad: number };
/** Sales with the same value in one list and the same filters not passed. */
type Group = { lista: number; valor: string[] | null; faltan: string[]; cantidad: number };
type Answer = {
  total: number;
  ids: string[];
  grupos: Group[] | null;
  productos: Array<{ valor: string; cantidad: number }> | null;
  todas: number;
  hoy: number;
  sinCobrar: number;
  parcial: number;
};

/** The columns keep UTC without a zone, so the instant travels as text and no zone is applied. */
const instant = (time: number) =>
  Prisma.sql`${new Date(time).toISOString().slice(0, 23)}::timestamp`;

/**
 * SSD-SRC-001 stage 3 — the sales history with the search of every list. Sales only grow, so the
 * database filters, counts and pages, in one go; the rules are the same as in `searchList`: every
 * filter applies before the page, and an option counts what choosing it would leave.
 *
 * A voided sale has no collection state: nobody owes it.
 */
@Injectable()
export class SaleSearchService {
  constructor(
    private readonly prismaFactory: CompanyScopedPrismaService,
    private readonly sales: SalesService,
    private readonly auditoria: AuditoriaService,
  ) {}

  async search(companyId: string, query: Record<string, unknown>) {
    const db = this.prismaFactory.forCompany(companyId);
    const q = typedText(query.q);
    const chosen = chosenLists<Key>(
      query,
      KEYS.map((key) => ({ key, fixed: fixedOf(key) })),
    );
    const [people, customers] = await Promise.all([
      this.auditoria.people(companyId),
      db.cliente.findMany({ select: { id: true, nombre: true } }),
    ]);
    const text = await this.textWhere(db, companyId, q, people, customers);
    const answer = await this.ask(db, companyId, query, chosen, text);
    const counted = countedOf(answer);
    const products = await db.producto.findMany({
      where: {
        id: {
          in: [
            ...counted.filter((o) => o.campo === 'producto').map((o) => o.valor),
            ...(chosen.producto ?? []),
          ],
        },
      },
      select: { id: true, nombre: true },
    });
    const names = new Map(
      [...people, ...customers, ...products].map(({ id, nombre }) => [id, nombre]),
    );
    names.set(WITHOUT, 'Consumidor final');
    const opciones = Object.fromEntries(
      KEYS.map((key) => [key, optionsOf(key, counted, names, chosen[key])]),
    ) as Record<Key, SearchOption[]>;
    const paginas = Math.max(1, Math.ceil(answer.total / SALES_PAGE));
    return {
      filas: await this.sales.listByIds(companyId, answer.ids),
      total: answer.total,
      pagina: Math.min(pageOf(query.pagina), paginas),
      paginas,
      porPagina: SALES_PAGE,
      opciones,
      sugerencias: suggestions<Key>(q, opciones, ['cliente', 'producto', 'vendedor']),
      tarjetas: {
        todas: answer.todas,
        hoy: answer.hoy,
        sinCobrar: answer.sinCobrar,
        parcial: answer.parcial,
      },
    };
  }

  private async ask(
    db: ScopedClient,
    companyId: string,
    query: Record<string, unknown>,
    chosen: Partial<Record<Key, string[]>>,
    text: Prisma.Sql[],
  ): Promise<Answer> {
    const { from, until } = dateRange(query);
    const [min, max] = [amountOf(query.importe_min), amountOf(query.importe_max)];
    const keep = [
      Prisma.sql`true`,
      ...text,
      ...(from === null ? [] : [Prisma.sql`v."createdAt" >= ${instant(from)}`]),
      ...(until === null ? [] : [Prisma.sql`v."createdAt" < ${instant(until)}`]),
      ...(min === null ? [] : [Prisma.sql`v."total" >= ${min}::float8`]),
      ...(max === null ? [] : [Prisma.sql`v."total" <= ${max}::float8`]),
    ];
    const passes = (key: Key) => {
      const values = Prisma.sql`${chosen[key]}::text[]`;
      if (key === 'medio') return Prisma.sql`${VALUES.medio} && ${values}`;
      if (key !== 'producto') return Prisma.sql`coalesce(${VALUES[key]} = ANY(${values}), false)`;
      return Prisma.sql`v."id" IN (
        SELECT i."ventaId" FROM "VentaItem" i
        WHERE i."businessId" = ${companyId} AND i."productoId" = ANY(${values}))`;
    };
    // The filters a sale does not pass: the options of a filter ignore only that one.
    const filters = Object.keys(chosen) as Key[];
    const missed = filters.length
      ? Prisma.sql`array_remove(ARRAY[${Prisma.join(
          filters.map((k) => Prisma.sql`CASE WHEN ${passes(k)} THEN NULL ELSE ${k}::text END`),
        )}], NULL)`
      : Prisma.sql`'{}'::text[]`;
    const columns = OWN_KEYS.map((key) => Prisma.sql`${VALUES[key]} AS ${column(key)}`);
    const sets = OWN_KEYS.map((key) => Prisma.sql`(f.${column(key)}, f."faltan")`);
    const lists = OWN_KEYS.map((key) => Prisma.sql`f.${column(key)}`);
    /** The value of the list a group is about, always as several. */
    const value = OWN_KEYS.map((key, i) => {
      const own =
        key === 'medio' ? Prisma.sql`f.${column(key)}` : Prisma.sql`ARRAY[f.${column(key)}]`;
      return Prisma.sql`WHEN ${i}::int THEN ${own}`;
    });
    // Each bit of GROUPING is a list that is not in the group: the one left is the list it counts.
    const which = OWN_KEYS.map(
      (_, i) =>
        Prisma.sql`WHEN ${(2 ** OWN_KEYS.length - 1) ^ (2 ** (OWN_KEYS.length - 1 - i))}::int THEN ${i}::int`,
    );
    const list = Prisma.sql`(CASE GROUPING(${Prisma.join(lists)}) ${Prisma.join(which, ' ')} END)`;
    // SSD-SUC-001: raw SQL does not go through the branch limit of the client, so it is written here.
    const branches = visibleBranchIds(companyId);
    const ofBranch = branches
      ? Prisma.sql`AND s."sucursalId" = ANY(${branches}::text[])`
      : Prisma.empty;
    // Without anything filtering there is no need to look at the sales to count their products.
    const lines =
      branches || keep.length > 1 || filters.length
        ? Prisma.sql`JOIN f ON f."id" = i."ventaId" AND f."queda"
            AND f."faltan" <@ ARRAY['producto'::text]`
        : Prisma.empty;
    // Only a number typed: the sale with exactly that number goes first.
    const number = /^\D*(\d{1,9})$/.exec(typedText(query.q))?.[1];
    const exact = number
      ? Prisma.sql`(f."numero" IS NOT DISTINCT FROM ${Number(number)}::int) DESC,`
      : Prisma.empty;
    const order = Object.keys(ORDERS).includes(oneOf(query.orden))
      ? ORDERS[oneOf(query.orden)]
      : NEWEST;
    const [answer] = await db.$queryRaw<Answer[]>`
      WITH p AS (
        SELECT "ventaId", sum("monto") AS "pagado", array_agg(DISTINCT "medio") AS "medios"
        FROM "Pago"
        WHERE "businessId" = ${companyId} AND "estado" = 'APROBADO' AND "ventaId" IS NOT NULL
        GROUP BY 1
      ), v AS (
        SELECT s."id", s."numero", s."createdAt", s."total", s."clienteId", s."usuarioId",
               s."estado"::text AS "estado", s."estadoComprobante"::text AS "comprobante",
               CASE WHEN s."pedidoId" IS NULL THEN 'mostrador' ELSE 'pedido' END AS "origen",
               coalesce(p."medios", ARRAY[${WITHOUT}::text]) AS "medios",
               CASE WHEN s."estado" = 'ANULADA' THEN NULL
                    WHEN coalesce(p."pagado", 0) = 0 THEN 'PENDIENTE'
                    WHEN p."pagado" = s."total" + s."costoEnvio" THEN 'COBRADA'
                    ELSE 'PARCIAL' END AS "cobro"
        FROM "Venta" s LEFT JOIN p ON p."ventaId" = s."id"
        WHERE s."businessId" = ${companyId} ${ofBranch}
      ), f AS MATERIALIZED (
        SELECT v."id", v."numero", v."createdAt", v."total", v."cobro",
               (${Prisma.join(keep, ' AND ')}) AS "queda", ${missed} AS "faltan",
               ${Prisma.join(columns)}
        FROM v
      ), n AS (
        SELECT count(*) FILTER (WHERE "queda" AND "faltan" = '{}')::int AS "total",
               count(*)::int AS "todas",
               count(*) FILTER (
                 WHERE "createdAt" >= ${instant(periodStart('hoy')!.getTime())})::int AS "hoy",
               count(*) FILTER (WHERE "cobro" = 'PENDIENTE')::int AS "sinCobrar",
               count(*) FILTER (WHERE "cobro" = 'PARCIAL')::int AS "parcial"
        FROM f
      )
      SELECT n.*,
        ARRAY(SELECT f."id" FROM f WHERE f."queda" AND f."faltan" = '{}'
              ORDER BY ${exact} ${order}, f."id"
              LIMIT ${SALES_PAGE}::int
              OFFSET least(${pageOf(query.pagina) - 1}::float8,
                           greatest(ceil(n."total" / ${SALES_PAGE}::float8) - 1, 0))::int
                     * ${SALES_PAGE}::int) AS "ids",
        (SELECT json_agg(g) FROM (
          SELECT ${list} AS "lista", CASE ${list} ${Prisma.join(value, ' ')} END AS "valor",
                 f."faltan", count(*)::int AS "cantidad"
          FROM f WHERE f."queda" AND cardinality(f."faltan") <= 1
          GROUP BY GROUPING SETS (${Prisma.join(sets)})) g) AS "grupos",
        (SELECT json_agg(o) FROM (
          SELECT i."productoId" AS "valor", count(DISTINCT i."ventaId")::int AS "cantidad"
          FROM "VentaItem" i ${lines}
          WHERE i."businessId" = ${companyId}
          GROUP BY 1 ORDER BY 2 DESC LIMIT ${MAX_OPTIONS}) o) AS "productos"
      FROM n`;
    return answer;
  }

  /**
   * What is typed: every word has to be in the sale — its number, its customer, who sold it or
   * one of its products — with the slips every search forgives.
   */
  private async textWhere(
    db: ScopedClient,
    companyId: string,
    q: string,
    people: Named[],
    customers: Named[],
  ): Promise<Prisma.Sql[]> {
    const words = plain(q).split(' ').filter(Boolean).slice(0, MAX_WORDS);
    if (words.length === 0) return [];
    const products = await db.producto.findMany({
      select: { id: true, nombre: true, codigoInterno: true },
    });
    return words.map((word) => {
      const score = wordsScorer(word);
      const idsIn = (list: Array<Named & { codigoInterno?: string }>) =>
        list.filter((x) => score([x.nombre, x.codigoInterno]) > 0).map((x) => x.id);
      const number = /^\d+$/.test(word) ? word.replace(/^0+/, '') : '';
      const byNumber = number ? Prisma.sql`OR v."numero"::text LIKE ${`${number}%`}` : Prisma.empty;
      return Prisma.sql`(
        coalesce(v."clienteId" = ANY(${idsIn(customers)}::text[]), false)
        OR v."usuarioId" = ANY(${idsIn(people)}::text[])
        OR v."id" IN (
          SELECT i."ventaId" FROM "VentaItem" i
          WHERE i."businessId" = ${companyId} AND i."productoId" = ANY(${idsIn(products)}::text[]))
        ${byNumber})`;
    });
  }
}

/** How many sales each option would leave: the ones every other filter keeps. */
function countedOf({ grupos, productos }: Answer): Counted[] {
  const counted = new Map<string, Counted>();
  for (const { lista, valor, faltan, cantidad } of grupos ?? []) {
    const campo = OWN_KEYS[lista];
    if (faltan.some((key) => key !== campo)) continue;
    for (const value of valor ?? []) {
      if (value === null) continue;
      const id = `${campo}:${value}`;
      const before = counted.get(id)?.cantidad ?? 0;
      counted.set(id, { campo, valor: value, cantidad: before + cantidad });
    }
  }
  return [
    ...counted.values(),
    ...(productos ?? []).map((p) => ({ campo: 'producto' as const, ...p })),
  ];
}

/** The options of a filter as they are read, with how many sales each would leave. */
function optionsOf(
  key: Key,
  counted: Counted[],
  names: Map<string, string>,
  selected: string[] = [],
): SearchOption[] {
  const fixed = fixedOf(key);
  const known = new Map(counted.filter((o) => o.campo === key).map((o) => [o.valor, o.cantidad]));
  if (fixed) {
    return fixed.map(([valor, etiqueta]) => ({
      valor,
      etiqueta,
      cantidad: known.get(valor) ?? 0,
    }));
  }
  // What was chosen stays in the list even when nothing is left of it.
  for (const value of selected) if (!known.has(value)) known.set(value, 0);
  return optionList(
    [...known].map(([valor, cantidad]) => ({ valor, etiqueta: names.get(valor) ?? '', cantidad })),
    false,
    selected,
  );
}
