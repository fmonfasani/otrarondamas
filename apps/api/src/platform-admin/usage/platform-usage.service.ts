import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, type PlanWapsell } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import {
  MODULES,
  PLAN_ORDER,
  includedIn,
  measurable,
  type Funcion,
  type Modulo,
  type Subfuncion,
  type UsageBusiness,
  type UsageSignal,
} from './feature-registry';
import { NEGOCIO_REAL } from '../../common/datos-de-prueba';

const DAY_MS = 24 * 60 * 60 * 1000;
const TZ = 'America/Argentina/Buenos_Aires';
/** Windows the platform offers, in days. */
export const USAGE_WINDOWS = [7, 30, 90] as const;
/** How far back the detail of one node goes for its month-by-month trend. */
const TREND_MONTHS = 6;
/** How long the daily snapshot is kept (D-PLT-USO-06 B: 13 months). */
export const SNAPSHOT_MONTHS = 13;

export type UsageLevel = 'modulo' | 'funcion' | 'subfuncion';

/** One Business's use of one node in the window. */
interface Use {
  eventos: number;
  /** Actions per day (YYYY-MM-DD in Argentina). */
  dias: Map<string, number>;
  personas: Set<string>;
  ultima: string | null;
  /** Set up now (configuration signals), whatever the window. */
  configurado: boolean;
}

/** A Business as the usage view sees it: aggregates only (BR-PLT-003). */
interface Business extends UsageBusiness {
  id: string;
  nombre: string;
  slug: string;
  plan: PlanWapsell;
}

/** Day-level rows of a signal: Business, day (YYYY-MM-DD in Argentina), count and people. */
interface DayRow {
  b: string;
  d: string;
  n: number;
  p: string[] | null;
  /** For audit rows: which action. */
  a?: string;
}

export interface UsageMetrics {
  /** Businesses that used it in the window (or have it set up). */
  negocios: number;
  /** Businesses whose plan includes it. */
  disponibles: number;
  /** negocios / disponibles, 0–100. */
  porcentaje: number;
  eventos: number;
  /** Average days with use, among the Businesses that used it. */
  diasPromedio: number;
  /** Team members who used it (a lower bound: people without an id are not counted). */
  personas: number;
  ultima: string | null;
}

const emptyUse = (): Use => ({
  eventos: 0,
  dias: new Map(),
  personas: new Set(),
  ultima: null,
  configurado: false,
});

const used = (u: Use | undefined) => Boolean(u && (u.eventos > 0 || u.configurado));

function merge(into: Use, from: Use) {
  into.eventos += from.eventos;
  for (const [d, n] of from.dias) into.dias.set(d, (into.dias.get(d) ?? 0) + n);
  for (const p of from.personas) into.personas.add(p);
  if (from.ultima && (!into.ultima || from.ultima > into.ultima)) into.ultima = from.ultima;
  into.configurado ||= from.configurado;
}

/** Argentina day key YYYY-MM-DD of an instant. */
function dayKey(at: Date) {
  return new Date(at.getTime() - 3 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

/**
 * PLAN-PLT-USO-002 — how each Business uses each módulo, función and subfunción of Wapsell,
 * from the Business's own tables and audit log. Read-only, aggregates only (OR-B4-038,
 * BR-PLT-003); the internal Wapsell Business never counts (ADR-IDN-014).
 */
@Injectable()
export class PlatformUsageService {
  constructor(private readonly prisma: PrismaService) {}

  /** The whole tree with its metrics, for the window and optionally one plan. */
  async tree(dias = 30, plan?: string, now = new Date()) {
    const window = windowOf(dias);
    const planFilter = planOf(plan);
    const businesses = await this.businesses(planFilter);
    const since = new Date(now.getTime() - window * DAY_MS);
    const uses = await this.collect(allSubfunctions(), businesses, since);
    const modulos = MODULES.map((modulo) => ({
      clave: modulo.clave,
      nombre: modulo.nombre,
      uso: metrics(subsOfModule(modulo), businesses, uses),
      funciones: modulo.funciones.map((funcion) => ({
        clave: funcion.clave,
        nombre: funcion.nombre,
        ruta: funcion.ruta,
        uso: metrics(funcion.subfunciones, businesses, uses),
        subfunciones: funcion.subfunciones.map((sub) => ({
          clave: sub.clave,
          nombre: sub.nombre,
          medible: measurable(sub),
          fuentes: sourcesOf(sub),
          desdePlan: sub.desdePlan ?? null,
          uso: metrics([sub], businesses, uses),
        })),
      })),
    }));
    const funciones = modulos.flatMap((m) => m.funciones);
    const medibles = funciones.filter((f) => f.subfunciones.some((s) => s.medible));
    return {
      dias: window,
      plan: planFilter ?? null,
      negocios: businesses.length,
      resumen: {
        funciones: funciones.length,
        funcionesMedibles: medibles.length,
        subfunciones: funciones.reduce((n, f) => n + f.subfunciones.length, 0),
        /** Measurable functions nobody used in the window. */
        sinUso: medibles
          .filter((f) => f.uso.negocios === 0)
          .map((f) => ({ clave: f.clave, nombre: f.nombre })),
      },
      modulos,
    };
  }

  /** One node: who uses it and who has it and does not, its subnodes and a monthly trend. */
  async detail(nivel: string, clave: string, dias = 30, now = new Date()) {
    const node = findNode(nivel, clave);
    if (!node) throw new NotFoundException('No existe esa función');
    const window = windowOf(dias);
    const businesses = await this.businesses();
    const since = new Date(now.getTime() - window * DAY_MS);
    const subs = node.subfunciones;
    const trendStart = monthStart(now, TREND_MONTHS - 1);
    const configKeys = subs
      .filter((s) => s.senales.some((x) => x.tipo === 'configuracion'))
      .map((s) => s.clave);
    const [uses, longUses, configured] = await Promise.all([
      this.collect(subs, businesses, since),
      this.collect(subs, businesses, trendStart),
      configKeys.length ? this.configuredByMonth(configKeys, trendStart) : Promise.resolve([]),
    ]);
    const inScope = new Set(businesses.map((b) => b.id));
    const negocios = businesses
      .map((b) => {
        const disponible = subs.some((s) => includedIn(s, b.plan));
        const u = emptyUse();
        for (const s of subs) {
          const x = uses.get(key(b.id, s.clave));
          if (x) merge(u, x);
        }
        return {
          id: b.id,
          nombre: b.nombre,
          slug: b.slug,
          plan: b.plan,
          disponible,
          usa: used(u),
          eventos: u.eventos,
          dias: u.dias.size,
          personas: u.personas.size,
          ultima: u.ultima,
        };
      })
      .sort(
        (x, y) =>
          Number(y.usa) - Number(x.usa) ||
          y.eventos - x.eventos ||
          x.nombre.localeCompare(y.nombre),
      );
    const tendencia = monthKeys(now, TREND_MONTHS).map((mes) => {
      const ids = new Set<string>();
      let eventos = 0;
      for (const b of businesses)
        for (const s of subs) {
          const u = longUses.get(key(b.id, s.clave));
          if (!u) continue;
          for (const [d, n] of u.dias)
            if (d.startsWith(mes)) {
              ids.add(b.id);
              eventos += n;
            }
        }
      // Set up that month, as the daily snapshot recorded it (fase 2).
      for (const row of configured)
        if (row.m === mes) for (const id of row.b) if (inScope.has(id)) ids.add(id);
      return { mes, negocios: ids.size, eventos };
    });
    return {
      nivel: node.nivel,
      clave: node.clave,
      nombre: node.nombre,
      dias: window,
      uso: metrics(subs, businesses, uses),
      hijos: node.hijos.map((h) => ({
        nivel: h.nivel,
        clave: h.clave,
        nombre: h.nombre,
        uso: metrics(h.subfunciones, businesses, uses),
      })),
      negocios,
      tendencia,
      /** Configuration signals have no history: the trend counts only dated use. */
      /** What is set up has history only since the daily snapshot started (fase 2). */
      tendenciaParcial: configKeys.length > 0,
    };
  }

  /** Businesses × módulos: what each one uses, and its breadth (used / available functions). */
  async matrix(dias = 30, now = new Date()) {
    const window = windowOf(dias);
    const businesses = await this.businesses();
    const since = new Date(now.getTime() - window * DAY_MS);
    const uses = await this.collect(allSubfunctions(), businesses, since);
    const negocios = businesses.map((b) => profileOf(b, uses));
    negocios.sort((x, y) => y.amplitud - x.amplitud || x.nombre.localeCompare(y.nombre));
    return {
      dias: window,
      modulos: MODULES.map((m) => ({ clave: m.clave, nombre: m.nombre })),
      negocios,
    };
  }

  /**
   * Usage profile of one Business (PLAN-PLT-USO-002 §7): what it uses, what its plan includes and
   * it does not use. Like its detail, looking at one Business is written to that Business's own
   * audit log (`PLATFORM_VIEW`, OR-B4-038), when a viewer is given.
   */
  async businessProfile(businessId: string, dias = 30, viewerUsuarioId?: string, now = new Date()) {
    const window = windowOf(dias);
    const [business] = await this.businesses(undefined, businessId);
    if (!business) throw new NotFoundException('Negocio no encontrado');
    const since = new Date(now.getTime() - window * DAY_MS);
    const uses = await this.collect(allSubfunctions(), [business], since);
    const profile = profileOf(business, uses);
    if (viewerUsuarioId)
      await this.prisma.auditLog.create({
        data: {
          businessId,
          usuarioId: viewerUsuarioId,
          accion: 'PLATFORM_VIEW',
          entidadAfectada: 'Empresa',
          entidadId: businessId,
        },
      });
    const sinUsar = MODULES.flatMap((m) =>
      m.funciones
        .filter((f) => f.subfunciones.some((s) => measurable(s) && includedIn(s, business.plan)))
        .filter((f) => !f.subfunciones.some((s) => used(uses.get(key(business.id, s.clave)))))
        // guia: it has a screen in the panel, so Plataforma can prepare its guide (fase 5).
        .map((f) => ({
          modulo: m.nombre,
          clave: f.clave,
          nombre: f.nombre,
          guia: !f.ruta.startsWith('#'),
        })),
    );
    return { dias: window, ...profile, sinUsar };
  }

  /** The ids of the Businesses the usage map counts (never Wapsell's own). */
  async businessIds() {
    return (await this.businesses()).map((b) => b.id);
  }

  /**
   * PLAN-PLT-USO-002 fase 2 — writes how each Business used each subfunción on one day (Argentina;
   * yesterday by default). Running it again for the same day writes nothing new. Rows older than
   * 13 months are deleted (D-PLT-USO-06 B).
   */
  async snapshot(now = new Date()) {
    const day = dayKey(new Date(now.getTime() - DAY_MS));
    const start = new Date(`${day}T03:00:00Z`);
    const end = new Date(start.getTime() + DAY_MS);
    const businesses = await this.businesses();
    const uses = await this.collect(allSubfunctions(), businesses, start, end);
    const dia = new Date(`${day}T00:00:00Z`);
    const data = [...uses.entries()]
      .filter(([, u]) => used(u))
      .map(([k, u]) => {
        const at = k.indexOf('|');
        return {
          businessId: k.slice(0, at),
          dia,
          subfuncion: k.slice(at + 1),
          eventos: u.eventos,
          personas: u.personas.size,
          configurado: u.configurado,
        };
      });
    if (data.length) await this.prisma.usoFuncionDiario.createMany({ data, skipDuplicates: true });
    const [y, m, d] = day.split('-').map(Number);
    const cutoff = new Date(Date.UTC(y, m - 1 - SNAPSHOT_MONTHS, d));
    const { count } = await this.prisma.usoFuncionDiario.deleteMany({
      where: { dia: { lt: cutoff } },
    });
    // The screen counts are kept as long as the snapshot (D-PLT-USO-06 B).
    await this.prisma.usoPantallaDiario.deleteMany({ where: { dia: { lt: cutoff } } });
    return { dia: day, filas: data.length, borradas: count };
  }

  // ── data ───────────────────────────────────────────────────────────────────────────────

  private async businesses(plan?: PlanWapsell, id?: string): Promise<Business[]> {
    return this.prisma.empresa.findMany({
      where: { interno: false, ...NEGOCIO_REAL, ...(plan ? { plan } : {}), ...(id ? { id } : {}) },
      select: {
        id: true,
        nombre: true,
        slug: true,
        plan: true,
        configuracion: true,
        iaHabilitada: true,
        cuitEstado: true,
      },
      orderBy: { nombre: 'asc' },
    });
  }

  /** Use per Business and subfunción (`businessId|clave`), from `since` on (and before `until`). */
  private async collect(
    subs: readonly Subfuncion[],
    businesses: Business[],
    since: Date,
    until?: Date,
  ) {
    const uses = new Map<string, Use>();
    if (businesses.length === 0) return uses;
    const ids = businesses.map((b) => b.id);
    const inScope = new Set(ids);
    const at = (b: string, clave: string) => {
      const k = key(b, clave);
      let u = uses.get(k);
      if (!u) uses.set(k, (u = emptyUse()));
      return u;
    };

    // Audit: one query for every action the subfunciones listen to.
    const actionOwners = new Map<string, string[]>();
    for (const sub of subs)
      for (const s of sub.senales)
        if (s.tipo === 'auditoria')
          for (const a of s.acciones)
            actionOwners.set(a, [...(actionOwners.get(a) ?? []), sub.clave]);
    // Tables: one query per distinct table + filter, shared by the subfunciones that use it.
    const tableQueries = new Map<
      string,
      { signal: Extract<UsageSignal, { tipo: 'tabla' }>; owners: string[] }
    >();
    for (const sub of subs)
      for (const s of sub.senales)
        if (s.tipo === 'tabla') {
          const k = `${s.tabla}|${s.fecha}|${s.filtro ?? ''}|${s.persona ?? ''}`;
          const entry = tableQueries.get(k) ?? { signal: s, owners: [] };
          entry.owners.push(sub.clave);
          tableQueries.set(k, entry);
        }

    // Screens (fase 3): one query for every screen the subfunciones listen to.
    const screenOwners = new Map<string, string[]>();
    for (const sub of subs)
      for (const s of sub.senales)
        if (s.tipo === 'pantalla')
          screenOwners.set(s.ruta, [...(screenOwners.get(s.ruta) ?? []), sub.clave]);

    const [screenRows, auditRows, ...tableRows] = await Promise.all([
      screenOwners.size
        ? this.screenDays([...screenOwners.keys()], ids, since, until)
        : Promise.resolve([]),
      actionOwners.size
        ? this.auditDays([...actionOwners.keys()], ids, since, until)
        : Promise.resolve([]),
      ...[...tableQueries.values()].map((q) => this.tableDays(q.signal, ids, since, until)),
    ]);

    // People: table signals keyed by User.id are mapped to the Usuario.id the audit log uses.
    const userIds = new Set<string>();
    [...tableQueries.values()].forEach((q, i) => {
      if (q.signal.personaUser)
        for (const r of tableRows[i]) for (const p of r.p ?? []) userIds.add(p);
    });
    const usuarioOf = new Map<string, string>();
    if (userIds.size) {
      const users = await this.prisma.user.findMany({
        where: { id: { in: [...userIds] } },
        select: { id: true, usuarioId: true },
      });
      for (const u of users) usuarioOf.set(u.id, u.usuarioId ?? u.id);
    }

    const add = (owner: string, r: DayRow, people: string[]) => {
      if (!inScope.has(r.b)) return;
      const u = at(r.b, owner);
      u.eventos += r.n;
      u.dias.set(r.d, (u.dias.get(r.d) ?? 0) + r.n);
      for (const p of people) u.personas.add(p);
      if (!u.ultima || r.d > u.ultima) u.ultima = r.d;
    };
    for (const r of auditRows)
      for (const owner of actionOwners.get(r.a ?? '') ?? []) add(owner, r, r.p ?? []);
    for (const r of screenRows)
      for (const owner of screenOwners.get(r.a ?? '') ?? []) add(owner, r, []);
    [...tableQueries.values()].forEach((q, i) => {
      for (const r of tableRows[i]) {
        const people = (r.p ?? []).map((p) => (q.signal.personaUser ? (usuarioOf.get(p) ?? p) : p));
        for (const owner of q.owners) add(owner, r, people);
      }
    });

    // Configuration: set up now.
    for (const sub of subs)
      for (const s of sub.senales)
        if (s.tipo === 'configuracion')
          for (const b of businesses) if (s.prueba(b)) at(b.id, sub.clave).configurado = true;
    return uses;
  }

  /** Per month (YYYY-MM), the Businesses the daily snapshot saw with these subfunciones set up. */
  private configuredByMonth(keys: string[], since: Date) {
    return this.prisma.$queryRaw<Array<{ m: string; b: string[] }>>`
      SELECT to_char(dia, 'YYYY-MM') AS m, array_agg(DISTINCT "businessId") AS b
      FROM "UsoFuncionDiario"
      WHERE configurado AND subfuncion = ANY(${keys}::text[]) AND dia >= ${since}::date
      GROUP BY 1`;
  }

  /** Screens opened per Business and day (UsoPantallaDiario keeps days, never who). */
  private screenDays(screens: string[], ids: string[], since: Date, until?: Date) {
    const end = until ? Prisma.sql`AND dia < ${dayKey(until)}::date` : Prisma.empty;
    return this.prisma.$queryRaw<DayRow[]>`
      SELECT "businessId" AS b, pantalla AS a, to_char(dia, 'YYYY-MM-DD') AS d,
        visitas AS n, NULL::text[] AS p
      FROM "UsoPantallaDiario"
      WHERE dia >= ${dayKey(since)}::date ${end} AND pantalla = ANY(${screens}::text[])
        AND "businessId" = ANY(${ids}::text[])`;
  }

  private auditDays(actions: string[], ids: string[], since: Date, until?: Date) {
    const end = until ? Prisma.sql`AND "fechaHora" < ${until}` : Prisma.empty;
    return this.prisma.$queryRaw<DayRow[]>`
      SELECT "businessId" AS b, accion AS a,
        to_char(("fechaHora" AT TIME ZONE 'UTC' AT TIME ZONE ${TZ})::date, 'YYYY-MM-DD') AS d,
        count(*)::int AS n,
        array_remove(array_agg(DISTINCT "usuarioId"), NULL) AS p
      FROM "AuditLog"
      WHERE "fechaHora" >= ${since} ${end} AND accion = ANY(${actions}::text[])
        AND "businessId" = ANY(${ids}::text[])
      GROUP BY 1, 2, 3`;
  }

  private tableDays(
    s: Extract<UsageSignal, { tipo: 'tabla' }>,
    ids: string[],
    since: Date,
    until?: Date,
  ) {
    // Table, columns and filter are static registry code, checked against the schema in tests.
    const table = Prisma.raw(`"${s.tabla}"`);
    const date = Prisma.raw(`"${s.fecha}"`);
    const person = Prisma.raw(s.persona ? `"${s.persona}"::text` : 'NULL::text');
    const extra = Prisma.raw(s.filtro ? `AND (${s.filtro})` : '');
    const end = until ? Prisma.sql`AND ${date} < ${until}` : Prisma.empty;
    return this.prisma.$queryRaw<DayRow[]>`
      SELECT "businessId" AS b,
        to_char((${date} AT TIME ZONE 'UTC' AT TIME ZONE ${TZ})::date, 'YYYY-MM-DD') AS d,
        count(*)::int AS n,
        array_remove(array_agg(DISTINCT ${person}), NULL) AS p
      FROM ${table}
      WHERE ${date} >= ${since} ${end} AND "businessId" = ANY(${ids}::text[]) ${extra}
      GROUP BY 1, 2`;
  }
}

// ── pure helpers ────────────────────────────────────────────────────────────────────────

const key = (businessId: string, clave: string) => `${businessId}|${clave}`;

export function windowOf(dias: number) {
  const n = Math.floor(Number(dias));
  return (USAGE_WINDOWS as readonly number[]).includes(n) ? n : 30;
}

function planOf(plan?: string): PlanWapsell | undefined {
  if (!plan) return undefined;
  if (!(PLAN_ORDER as readonly string[]).includes(plan))
    throw new BadRequestException('Plan desconocido');
  return plan as PlanWapsell;
}

const allSubfunctions = () => MODULES.flatMap(subsOfModule);
const subsOfModule = (m: Modulo) => m.funciones.flatMap((f) => f.subfunciones);

function sourcesOf(sub: Subfuncion) {
  return [...new Set(sub.senales.map((s) => s.tipo))];
}

/** Platform-wide metrics of a set of subfunciones (a node). */
export function metrics(
  subs: readonly Subfuncion[],
  businesses: Business[],
  uses: Map<string, Use>,
): UsageMetrics {
  let negocios = 0;
  let disponibles = 0;
  let eventos = 0;
  let dias = 0;
  let personas = 0;
  let ultima: string | null = null;
  for (const b of businesses) {
    if (subs.some((s) => includedIn(s, b.plan))) disponibles += 1;
    const u = emptyUse();
    for (const s of subs) {
      const x = uses.get(key(b.id, s.clave));
      if (x) merge(u, x);
    }
    if (!used(u)) continue;
    negocios += 1;
    eventos += u.eventos;
    dias += u.dias.size;
    personas += u.personas.size;
    if (u.ultima && (!ultima || u.ultima > ultima)) ultima = u.ultima;
  }
  return {
    negocios,
    disponibles,
    porcentaje: disponibles ? Math.round((negocios / disponibles) * 100) : 0,
    eventos,
    diasPromedio: negocios ? Math.round((dias / negocios) * 10) / 10 : 0,
    personas,
    ultima,
  };
}

function profileOf(b: Business, uses: Map<string, Use>) {
  let usadas = 0;
  let disponibles = 0;
  const modulos: Record<
    string,
    { funcionesUsadas: number; funcionesDisponibles: number; eventos: number }
  > = {};
  for (const m of MODULES) {
    const row = { funcionesUsadas: 0, funcionesDisponibles: 0, eventos: 0 };
    for (const f of m.funciones) {
      const subs = f.subfunciones.filter((s) => measurable(s) && includedIn(s, b.plan));
      if (!subs.length) continue;
      row.funcionesDisponibles += 1;
      const u = emptyUse();
      for (const s of subs) {
        const x = uses.get(key(b.id, s.clave));
        if (x) merge(u, x);
      }
      row.eventos += u.eventos;
      if (used(u)) row.funcionesUsadas += 1;
    }
    usadas += row.funcionesUsadas;
    disponibles += row.funcionesDisponibles;
    modulos[m.clave] = row;
  }
  return {
    id: b.id,
    nombre: b.nombre,
    slug: b.slug,
    plan: b.plan,
    /** Used functions / measurable functions its plan includes, 0–100. */
    amplitud: disponibles ? Math.round((usadas / disponibles) * 100) : 0,
    funcionesUsadas: usadas,
    funcionesDisponibles: disponibles,
    modulos,
  };
}

interface Node {
  nivel: UsageLevel;
  clave: string;
  nombre: string;
  subfunciones: readonly Subfuncion[];
  hijos: Node[];
}

const subNode = (s: Subfuncion): Node => ({
  nivel: 'subfuncion',
  clave: s.clave,
  nombre: s.nombre,
  subfunciones: [s],
  hijos: [],
});
const funcNode = (f: Funcion): Node => ({
  nivel: 'funcion',
  clave: f.clave,
  nombre: f.nombre,
  subfunciones: f.subfunciones,
  hijos: f.subfunciones.map(subNode),
});

export function findNode(nivel: string, clave: string): Node | undefined {
  for (const m of MODULES) {
    if (nivel === 'modulo' && m.clave === clave)
      return {
        nivel,
        clave,
        nombre: m.nombre,
        subfunciones: subsOfModule(m),
        hijos: m.funciones.map(funcNode),
      };
    for (const f of m.funciones) {
      if (nivel === 'funcion' && f.clave === clave) return funcNode(f);
      for (const s of f.subfunciones)
        if (nivel === 'subfuncion' && s.clave === clave) return subNode(s);
    }
  }
  return undefined;
}

/** First instant (Argentina) of the month `back` months before now's month. */
function monthStart(now: Date, back: number) {
  const [y, m] = dayKey(now).split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 - back, 1, 3));
  return d;
}

function monthKeys(now: Date, months: number) {
  const [y, m] = dayKey(now).split('-').map(Number);
  return Array.from({ length: months }, (_, i) => {
    const d = new Date(Date.UTC(y, m - 1 - (months - 1 - i), 1));
    return d.toISOString().slice(0, 7);
  });
}
