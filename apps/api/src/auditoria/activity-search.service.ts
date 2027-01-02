import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { CompanyScopedPrismaService } from '../prisma/company-scoped-prisma.service';
import {
  byText,
  chosenLists,
  oneOf,
  pageOf,
  typedText,
  wordsScorer,
  type SearchOption,
} from '../search/list-search';
import { TOPICS, describeAction, topicWhere, type Topic } from './audit-catalog';
import { AuditoriaService, PAGE_SIZE, type AuditViewer } from './auditoria.service';

type Where = Prisma.AuditLogWhereInput;
type Key = 'tema' | 'persona' | 'accion';

/** What the Actividad tab is about: the merchandise and its stock. */
const ACTIVITY_TOPICS: readonly Topic[] = ['precios', 'stock'];
const DAYS: Record<string, number> = { hoy: 1, '7d': 7, '30d': 30, '90d': 90 };
const DAY = 86_400_000;
/** Argentina is UTC-3 all year. */
const AR_OFFSET = 3 * 3_600_000;
/** People who are not of this Business, and what the system did: never by their own id. */
const WAPSELL = 'wapsell';
const SYSTEM = 'sistema';

/** The first moment of the period; «hoy» starts at midnight in Argentina. */
export function periodStart(period: string, now = Date.now()): Date | null {
  if (!Object.prototype.hasOwnProperty.call(DAYS, period)) return null;
  const today = Math.floor((now - AR_OFFSET) / DAY) * DAY + AR_OFFSET;
  return new Date(today - (DAYS[period] - 1) * DAY);
}

/** «UPDATE:Producto»: the old names say nothing without what they changed. */
const actionValue = (accion: string, entidad: string) =>
  ['CREATE', 'UPDATE'].includes(accion) ? `${accion}:${entidad}` : accion;

function actionWhere(value: string): Where {
  const [accion, entidad] = value.split(':');
  return entidad ? { accion, entidadAfectada: entidad } : { accion };
}

/**
 * SSD-SRC-001 stage 2 — what happened to the merchandise, with the search of every list. The trail
 * only grows, so here the database filters, counts and pages; the rules are the same: every filter
 * applies before the page, and an option counts what it would leave with the other filters on.
 * Who sees what is the rule of Auditoría: the Owner everything, the rest only their own.
 */
@Injectable()
export class ActivitySearchService {
  constructor(
    private readonly prismaFactory: CompanyScopedPrismaService,
    private readonly auditoria: AuditoriaService,
  ) {}

  async search(companyId: string, viewer: AuditViewer, query: Record<string, unknown>) {
    const db = this.prismaFactory.forCompany(companyId);
    const people = await this.auditoria.people(companyId);
    const ids = people.map((p) => p.id);
    const personWhere = (value: string): Where => {
      if (value === SYSTEM) return { usuarioId: null };
      if (value === WAPSELL) return { usuarioId: { not: null, notIn: ids } };
      return { usuarioId: value };
    };
    const whereOf: Record<Key, (value: string) => Where> = {
      tema: (value) => topicWhere(value as Topic),
      persona: personWhere,
      accion: actionWhere,
    };
    const chosen = chosenLists<Key>(query, [
      { key: 'tema', fixed: ACTIVITY_TOPICS.map((t) => [t, TOPICS[t]] as const) },
      { key: 'persona' },
      { key: 'accion' },
    ]);
    const base: Where = {
      businessId: companyId,
      ...(viewer.todo ? {} : { usuarioId: viewer.usuarioId }),
      OR: ACTIVITY_TOPICS.map(topicWhere),
    };
    const since = periodStart(oneOf(query.periodo));
    const text = await this.textWhere(companyId, typedText(query.q));
    /** Everything that filters, except one of the lists: what its options are counted on. */
    const without = (left: Key | null): Where => ({
      AND: [
        base,
        ...(since ? [{ fechaHora: { gte: since } }] : []),
        ...(text ? [text] : []),
        ...(Object.keys(chosen) as Key[])
          .filter((key) => key !== left)
          .map((key) => ({ OR: chosen[key]!.map(whereOf[key]) })),
      ],
    });
    const where = without(null);
    const today = periodStart('hoy')!;
    const count = (and: Where) => db.auditLog.count({ where: { AND: [base, and] } });
    const pagina = pageOf(query.pagina);
    const [total, byPerson, byAction, allActions, todo, hoy, precios, stock] = await Promise.all([
      db.auditLog.count({ where }),
      db.auditLog.groupBy({
        by: ['usuarioId'],
        where: without('persona'),
        _count: { _all: true },
      }),
      db.auditLog.groupBy({
        by: ['accion', 'entidadAfectada'],
        where: without('accion'),
        _count: { _all: true },
      }),
      db.auditLog.groupBy({ by: ['accion', 'entidadAfectada'], where: base }),
      count({}),
      count({ fechaHora: { gte: today } }),
      count(topicWhere('precios')),
      count(topicWhere('stock')),
    ]);
    const paginas = Math.max(1, Math.ceil(total / PAGE_SIZE));
    const page = Math.min(pagina, paginas);
    const topicCounts = await Promise.all(
      ACTIVITY_TOPICS.map((t) =>
        db.auditLog.count({ where: { AND: [without('tema'), topicWhere(t)] } }),
      ),
    );
    const filas = await this.auditoria.entries(companyId, where, page);

    const names = new Map(people.map((p) => [p.id, p.nombre]));
    const personas = new Map<string, SearchOption>(
      viewer.todo
        ? people.map((p) => [p.id, { valor: p.id, etiqueta: p.nombre, cantidad: 0 }])
        : [],
    );
    for (const { usuarioId, _count } of viewer.todo ? byPerson : []) {
      const valor = usuarioId === null ? SYSTEM : names.has(usuarioId) ? usuarioId : WAPSELL;
      const etiqueta = names.get(valor) ?? (valor === SYSTEM ? 'Sistema' : 'Wapsell');
      const before = personas.get(valor)?.cantidad ?? 0;
      personas.set(valor, { valor, etiqueta, cantidad: before + _count._all });
    }
    const acciones = new Map<string, SearchOption>();
    for (const { accion, entidadAfectada } of allActions) {
      const valor = actionValue(accion, entidadAfectada);
      acciones.set(valor, {
        valor,
        etiqueta: describeAction(accion, entidadAfectada).nombre,
        cantidad: 0,
      });
    }
    for (const { accion, entidadAfectada, _count } of byAction) {
      const option = acciones.get(actionValue(accion, entidadAfectada));
      if (option) option.cantidad += _count._all;
    }
    const sorted = (options: Iterable<SearchOption>) =>
      [...options].sort(
        (a, b) => Number(b.cantidad > 0) - Number(a.cantidad > 0) || byText(a.etiqueta, b.etiqueta),
      );
    return {
      filas,
      total,
      pagina: page,
      paginas,
      porPagina: PAGE_SIZE,
      todo: viewer.todo,
      tarjetas: { todo, hoy, precios, stock },
      opciones: {
        tema: ACTIVITY_TOPICS.map((t, i) => ({
          valor: t,
          etiqueta: TOPICS[t],
          cantidad: topicCounts[i],
        })),
        persona: sorted(personas.values()),
        accion: sorted(acciones.values()),
      },
      sugerencias: [],
    };
  }

  /**
   * What is typed: the name or code of a product or a category (with the slips every search
   * forgives), or the exact words of the reason or the name that was written down.
   */
  private async textWhere(companyId: string, q: string): Promise<Where | null> {
    if (!q) return null;
    const db = this.prismaFactory.forCompany(companyId);
    const named = { id: true, nombre: true } as const;
    const [products, families, subfamilies] = await Promise.all([
      db.producto.findMany({ select: { ...named, codigoInterno: true } }),
      db.familia.findMany({ select: named }),
      db.subfamilia.findMany({ select: named }),
    ]);
    const score = wordsScorer(q);
    const found = [
      ...products.filter((p) => score([p.nombre, p.codigoInterno]) > 0),
      ...[...families, ...subfamilies].filter((c) => score([c.nombre]) > 0),
    ];
    return {
      OR: [
        { entidadId: { in: found.map((x) => x.id) } },
        { motivo: { contains: q, mode: 'insensitive' } },
        { valoresPosteriores: { path: ['nombre'], string_contains: q } },
      ],
    };
  }
}
