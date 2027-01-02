import { Injectable } from '@nestjs/common';
import type { EstadoSesionInventario } from '@prisma/client';
import { CompanyScopedPrismaService } from '../prisma/company-scoped-prisma.service';
import {
  chosenLists,
  oneOf,
  pageOf,
  searchList,
  typedText,
  wordsScorer,
  type ListField,
} from '../search/list-search';

export const SESSIONS_PAGE = 25;
const DAY = 86_400_000;
const PERIODS: Record<string, number> = { '7d': 7, '30d': 30, '90d': 90 };

export type SessionSearchRow = {
  id: string;
  estado: EstadoSesionInventario;
  nota: string | null;
  createdAt: number;
  cerradaAt: string | null;
  aprobadaAt: string | null;
  anuladaAt: string | null;
  ubicacion: string;
  creadaPor: { id: string; nombre: string };
  productos: number;
  /** How many products came out different; known once the count is closed. */
  conDiferencia: number | null;
  categorias: string[];
};

type Key = 'estado' | 'persona' | 'diferencias' | 'categoria';

const fieldsOf = (names: Map<string, string>): ReadonlyArray<ListField<SessionSearchRow, Key>> => [
  {
    key: 'estado',
    fixed: [
      ['ABIERTA', 'Contando'],
      ['CERRADA', 'Por aprobar'],
      ['APROBADA', 'Aprobados'],
      ['ANULADA', 'Anulados'],
    ],
    values: (r) => [r.estado],
  },
  { key: 'persona', values: (r) => [r.creadaPor.id], label: (_, r) => r.creadaPor.nombre },
  {
    key: 'diferencias',
    fixed: [
      ['con', 'Con diferencias'],
      ['sin', 'Sin diferencias'],
    ],
    values: (r) => (r.conDiferencia === null ? [] : [r.conDiferencia > 0 ? 'con' : 'sin']),
  },
  { key: 'categoria', values: (r) => r.categorias, label: (id) => names.get(id) ?? '' },
];

/** SSD-SRC-001 stage 2 — pure: the Inventarios screen. */
export function searchSessions(
  rows: SessionSearchRow[],
  names: Map<string, string>,
  query: Record<string, unknown>,
  now = Date.now(),
) {
  const fields = fieldsOf(names);
  const score = wordsScorer(typedText(query.q));
  const period = oneOf(query.periodo);
  const since = Object.prototype.hasOwnProperty.call(PERIODS, period)
    ? now - PERIODS[period] * DAY
    : -Infinity;
  const oldest = oneOf(query.orden) === 'viejos';
  const found = searchList({
    rows,
    fields,
    chosen: chosenLists(query, fields),
    keep: (r) => r.createdAt >= since,
    score: (r) =>
      score([r.nota, r.creadaPor.nombre, r.ubicacion, ...r.categorias.map((id) => names.get(id))]),
    compare: ({ row: a }, { row: b }) =>
      oldest ? a.createdAt - b.createdAt : b.createdAt - a.createdAt,
    page: pageOf(query.pagina),
    pageSize: SESSIONS_PAGE,
  });
  const count = (is: (r: SessionSearchRow) => boolean) => rows.filter(is).length;
  return {
    filas: found.rows.map(({ categorias: _, createdAt, ...r }) => ({
      ...r,
      createdAt: new Date(createdAt).toISOString(),
    })),
    total: found.total,
    pagina: found.pagina,
    paginas: found.paginas,
    porPagina: found.porPagina,
    opciones: found.opciones,
    sugerencias: [],
    tarjetas: {
      todos: rows.length,
      contando: count((r) => r.estado === 'ABIERTA'),
      porAprobar: count((r) => r.estado === 'CERRADA'),
      conDiferencias: count((r) => (r.conDiferencia ?? 0) > 0),
    },
  };
}

@Injectable()
export class SessionSearchService {
  constructor(private readonly prismaFactory: CompanyScopedPrismaService) {}

  async search(companyId: string, query: Record<string, unknown>) {
    const db = this.prismaFactory.forCompany(companyId);
    const [sessions, totals, families] = await Promise.all([
      db.sesionInventario.findMany({
        select: {
          id: true,
          estado: true,
          nota: true,
          createdAt: true,
          cerradaAt: true,
          aprobadaAt: true,
          anuladaAt: true,
          Ubicacion: { select: { nombre: true } },
          CreadaPor: { select: { id: true, nombre: true } },
        },
      }),
      // What was counted in each one, added up by the database: a session can have the whole shop.
      db.$queryRaw<
        Array<{
          id: string;
          productos: number;
          distintos: number;
          cerrados: number;
          cats: string[];
        }>
      >`
        SELECT c."sesionId" AS "id", count(*)::int AS "productos",
               count(c."cantidadTeorica")::int AS "cerrados",
               (count(*) FILTER (WHERE c."cantidadContada" <> c."cantidadTeorica"))::int
                 AS "distintos",
               array_agg(DISTINCT p."familiaId") AS "cats"
        FROM "ConteoInventario" c
        JOIN "Producto" p ON p."id" = c."productoId" AND p."businessId" = c."businessId"
        WHERE c."businessId" = ${companyId}
        GROUP BY 1`,
      db.familia.findMany({ select: { id: true, nombre: true } }),
    ]);
    const counted = new Map(totals.map((t) => [t.id, t]));
    const rows = sessions.map(({ Ubicacion, CreadaPor, createdAt, ...s }): SessionSearchRow => {
      const t = counted.get(s.id);
      return {
        ...s,
        cerradaAt: s.cerradaAt?.toISOString() ?? null,
        aprobadaAt: s.aprobadaAt?.toISOString() ?? null,
        anuladaAt: s.anuladaAt?.toISOString() ?? null,
        createdAt: createdAt.getTime(),
        ubicacion: Ubicacion.nombre,
        creadaPor: CreadaPor,
        productos: t?.productos ?? 0,
        conDiferencia: t && t.cerrados > 0 ? t.distintos : null,
        categorias: t?.cats ?? [],
      };
    });
    return searchSessions(rows, new Map(families.map((f) => [f.id, f.nombre])), query);
  }
}
