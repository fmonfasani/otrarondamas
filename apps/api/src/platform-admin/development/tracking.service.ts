import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import type { DevActor } from './development.service';
import type {
  CreateDevDecisionDto,
  CreateDevDependenciaDto,
  CreateDevRiesgoDto,
  EntidadRefDto,
  MoveDevDecisionDto,
  TipoEntidad,
  UpdateDevDecisionDto,
  UpdateDevRiesgoDto,
} from './tracking.dto';

type Tx = Prisma.TransactionClient;
type Ref = { tipoEntidad: string; entidadId: string };

const LEVEL: Record<string, number> = { ALTO: 3, MEDIO: 2, BAJO: 1 };
/** Probability × impact, 1..9 (spec workbook «Riesgos y bloqueos»). */
export const criticidad = (probabilidad: string, impacto: string) =>
  (LEVEL[probabilidad] ?? 1) * (LEVEL[impacto] ?? 1);

const DECISION_NEXT: Record<string, string[]> = {
  PROPUESTA: ['APROBADA', 'RECHAZADA'],
  APROBADA: ['REEMPLAZADA'],
  RECHAZADA: [],
  REEMPLAZADA: [],
};
const pad = (n: number) => String(n).padStart(3, '0');
const OPEN_TICKET = { notIn: ['RESUELTO', 'CERRADO', 'RECHAZADO'] };

/**
 * GESTION-DESARROLLO-SPEC v0.1, corte 3 — decisions, risks and blockers, dependencies, and the
 * development dashboard (every number counted from stored rows). Platform admin only.
 */
@Injectable()
export class TrackingService {
  constructor(private readonly prisma: PrismaService) {}

  private event(
    tx: Tx,
    actor: DevActor,
    entidad: string,
    entidadId: string,
    accion: string,
    detail: { antes?: unknown; despues?: unknown; motivo?: string | null } = {},
  ) {
    return tx.devEvento.create({
      data: {
        entidad,
        entidadId,
        accion,
        antes: (detail.antes ?? undefined) as Prisma.InputJsonValue | undefined,
        despues: (detail.despues ?? undefined) as Prisma.InputJsonValue | undefined,
        motivo: detail.motivo ?? null,
        autorId: actor.id,
        autorNombre: actor.nombre,
      },
    });
  }

  /** Readable labels («TCK-004 · Título») for a set of element references; unknown ones are absent. */
  async labels(refs: Ref[]): Promise<Map<string, string>> {
    const ids = (tipo: string) => [
      ...new Set(refs.filter((r) => r.tipoEntidad === tipo).map((r) => r.entidadId)),
    ];
    const [tickets, proyectos, ciclos, programas] = await Promise.all([
      this.prisma.devTicket.findMany({
        where: { id: { in: ids('TICKET') } },
        select: { id: true, numero: true, titulo: true },
      }),
      this.prisma.devProyecto.findMany({
        where: { id: { in: ids('PROYECTO') } },
        select: { id: true, numero: true, nombre: true },
      }),
      this.prisma.devCiclo.findMany({
        where: { id: { in: ids('CICLO') } },
        select: { id: true, numero: true, nombre: true },
      }),
      this.prisma.devPrograma.findMany({
        where: { id: { in: ids('PROGRAMA') } },
        select: { id: true, codigo: true, nombre: true },
      }),
    ]);
    const map = new Map<string, string>();
    for (const t of tickets) map.set(`TICKET:${t.id}`, `TCK-${pad(t.numero)} · ${t.titulo}`);
    for (const p of proyectos) map.set(`PROYECTO:${p.id}`, `PRY-${pad(p.numero)} · ${p.nombre}`);
    for (const c of ciclos) map.set(`CICLO:${c.id}`, `Ciclo ${c.numero} · ${c.nombre}`);
    for (const p of programas) map.set(`PROGRAMA:${p.id}`, `${p.codigo} · ${p.nombre}`);
    return map;
  }

  /** Every referenced element must exist (the tables only store type + id). */
  private async assertExists(refs: Ref[]) {
    const known = await this.labels(refs);
    const missing = refs.find((r) => !known.has(`${r.tipoEntidad}:${r.entidadId}`));
    if (missing) throw new BadRequestException(`No existe ese elemento (${missing.tipoEntidad})`);
    return known;
  }

  private withLabel<T extends Ref>(rows: T[], labels: Map<string, string>) {
    return rows.map((r) => ({
      ...r,
      elemento: labels.get(`${r.tipoEntidad}:${r.entidadId}`) ?? '(eliminado)',
    }));
  }

  // --------------------------------------------------------------- decisions

  async listDecisiones(estado?: string) {
    const rows = await this.prisma.devDecision.findMany({
      where: estado ? { estado } : {},
      orderBy: { numero: 'desc' },
      take: 300,
      include: { DevDecisionAfecta: true },
    });
    const labels = await this.labels(rows.flatMap((d) => d.DevDecisionAfecta));
    return rows.map(({ DevDecisionAfecta, ...d }) => ({
      ...d,
      afecta: this.withLabel(DevDecisionAfecta, labels),
    }));
  }

  async createDecision(dto: CreateDevDecisionDto, actor: DevActor) {
    const afecta = dedupe(dto.afecta ?? []);
    await this.assertExists(afecta);
    return this.prisma.$transaction(async (tx) => {
      const decision = await tx.devDecision.create({
        data: {
          titulo: dto.titulo.trim(),
          contexto: dto.contexto?.trim() ?? '',
          alternativas: dto.alternativas?.trim() ?? '',
          decision: dto.decision?.trim() ?? '',
          justificacion: dto.justificacion?.trim() ?? '',
          responsable: dto.responsable?.trim() || null,
          DevDecisionAfecta: { create: afecta },
        },
      });
      await this.event(tx, actor, 'Decision', decision.id, 'CREADO', {
        despues: { titulo: decision.titulo },
      });
      return decision;
    });
  }

  async updateDecision(id: string, dto: UpdateDevDecisionDto, actor: DevActor) {
    const current = await this.prisma.devDecision.findUnique({ where: { id } });
    if (!current) throw new NotFoundException('Decisión no encontrada');
    if (current.estado !== 'PROPUESTA')
      throw new ConflictException('Solo se edita una decisión propuesta');
    const data: Record<string, string | null> = {};
    for (const [key, raw] of Object.entries(dto)) {
      if (typeof raw !== 'string') continue;
      const value = key === 'responsable' ? raw.trim() || null : raw.trim();
      if (value !== (current as Record<string, unknown>)[key]) data[key] = value;
    }
    if (Object.keys(data).length === 0) return current;
    return this.prisma.$transaction(async (tx) => {
      const decision = await tx.devDecision.update({ where: { id }, data });
      await this.event(tx, actor, 'Decision', id, 'EDITADO', { despues: data });
      return decision;
    });
  }

  /** Approving needs what was decided and why; a replaced decision names the one that replaces it. */
  async moveDecision(id: string, dto: MoveDevDecisionDto, actor: DevActor) {
    const current = await this.prisma.devDecision.findUnique({ where: { id } });
    if (!current) throw new NotFoundException('Decisión no encontrada');
    if (!(DECISION_NEXT[current.estado] ?? []).includes(dto.estado)) {
      throw new ConflictException('Ese cambio de estado no es posible');
    }
    if (dto.estado === 'APROBADA' && (!current.decision.trim() || !current.justificacion.trim())) {
      throw new BadRequestException('Para aprobarla, escribí la decisión y su justificación');
    }
    if (dto.estado === 'REEMPLAZADA') {
      if (!dto.reemplazadaPorId || dto.reemplazadaPorId === id) {
        throw new BadRequestException('Indicá qué decisión la reemplaza');
      }
      const other = await this.prisma.devDecision.count({ where: { id: dto.reemplazadaPorId } });
      if (!other) throw new BadRequestException('Esa decisión no existe');
    }
    return this.prisma.$transaction(async (tx) => {
      const changed = await tx.devDecision.updateMany({
        where: { id, estado: current.estado },
        data: {
          estado: dto.estado,
          fechaDecision:
            dto.estado === 'APROBADA' || dto.estado === 'RECHAZADA'
              ? new Date()
              : current.fechaDecision,
          reemplazadaPorId:
            dto.estado === 'REEMPLAZADA' ? dto.reemplazadaPorId : current.reemplazadaPorId,
        },
      });
      if (changed.count !== 1) throw new ConflictException('La decisión cambió; recargá');
      await this.event(tx, actor, 'Decision', id, 'CAMBIO_ESTADO', {
        antes: { estado: current.estado },
        despues: { estado: dto.estado },
      });
      return tx.devDecision.findUniqueOrThrow({ where: { id } });
    });
  }

  // ------------------------------------------------------- risks and blockers

  async listRiesgos(filters: { estado?: string; tipo?: string }) {
    const where: Prisma.DevRiesgoWhereInput = {};
    if (filters.estado === 'ABIERTOS') where.estado = { not: 'CERRADO' };
    else if (filters.estado) where.estado = filters.estado;
    if (filters.tipo) where.tipo = filters.tipo;
    const rows = await this.prisma.devRiesgo.findMany({
      where,
      orderBy: [{ criticidad: 'desc' }, { createdAt: 'asc' }],
      take: 300,
    });
    return this.withLabel(rows, await this.labels(rows));
  }

  async createRiesgo(dto: CreateDevRiesgoDto, actor: DevActor) {
    await this.assertExists([dto]);
    return this.prisma.$transaction(async (tx) => {
      const riesgo = await tx.devRiesgo.create({
        data: {
          tipo: dto.tipo,
          tipoEntidad: dto.tipoEntidad,
          entidadId: dto.entidadId,
          descripcion: dto.descripcion.trim(),
          probabilidad: dto.probabilidad,
          impacto: dto.impacto,
          criticidad: criticidad(dto.probabilidad, dto.impacto),
          mitigacion: dto.mitigacion?.trim() ?? '',
          responsable: dto.responsable?.trim() || null,
        },
      });
      await this.event(tx, actor, 'Riesgo', riesgo.id, 'CREADO', {
        despues: {
          tipo: riesgo.tipo,
          criticidad: riesgo.criticidad,
          entidad: `${dto.tipoEntidad}:${dto.entidadId}`,
        },
      });
      return riesgo;
    });
  }

  async updateRiesgo(id: string, dto: UpdateDevRiesgoDto, actor: DevActor) {
    const current = await this.prisma.devRiesgo.findUnique({ where: { id } });
    if (!current) throw new NotFoundException('Riesgo no encontrado');
    if (current.estado === 'CERRADO') throw new ConflictException('Ese riesgo está cerrado');
    const probabilidad = dto.probabilidad ?? current.probabilidad;
    const impacto = dto.impacto ?? current.impacto;
    const data: Prisma.DevRiesgoUpdateInput = {
      estado: dto.estado ?? current.estado,
      probabilidad,
      impacto,
      criticidad: criticidad(probabilidad, impacto),
      mitigacion: dto.mitigacion === undefined ? current.mitigacion : dto.mitigacion.trim(),
      responsable:
        dto.responsable === undefined ? current.responsable : dto.responsable.trim() || null,
      cerradoAt: dto.estado === 'CERRADO' ? new Date() : null,
    };
    return this.prisma.$transaction(async (tx) => {
      const riesgo = await tx.devRiesgo.update({ where: { id }, data });
      await this.event(tx, actor, 'Riesgo', id, 'EDITADO', {
        antes: { estado: current.estado, criticidad: current.criticidad },
        despues: { estado: riesgo.estado, criticidad: riesgo.criticidad },
      });
      return riesgo;
    });
  }

  // ------------------------------------------------------------ dependencies

  async listDependencias(estado?: string) {
    const rows = await this.prisma.devDependencia.findMany({
      where: estado ? { estado } : {},
      orderBy: { createdAt: 'desc' },
      take: 300,
    });
    return this.describeDeps(rows);
  }

  private async describeDeps<
    T extends { tipoOrigen: string; origenId: string; tipoDestino: string; destinoId: string },
  >(rows: T[]) {
    const labels = await this.labels(
      rows.flatMap((d) => [
        { tipoEntidad: d.tipoOrigen, entidadId: d.origenId },
        { tipoEntidad: d.tipoDestino, entidadId: d.destinoId },
      ]),
    );
    return rows.map((d) => ({
      ...d,
      origen: labels.get(`${d.tipoOrigen}:${d.origenId}`) ?? '(eliminado)',
      destino: labels.get(`${d.tipoDestino}:${d.destinoId}`) ?? '(eliminado)',
    }));
  }

  async createDependencia(dto: CreateDevDependenciaDto, actor: DevActor) {
    if (dto.tipoOrigen === dto.tipoDestino && dto.origenId === dto.destinoId) {
      throw new BadRequestException('Un elemento no depende de sí mismo');
    }
    await this.assertExists([
      { tipoEntidad: dto.tipoOrigen, entidadId: dto.origenId },
      { tipoEntidad: dto.tipoDestino, entidadId: dto.destinoId },
    ]);
    try {
      return await this.prisma.$transaction(async (tx) => {
        const dep = await tx.devDependencia.create({
          data: { ...dto, descripcion: dto.descripcion?.trim() ?? '' },
        });
        await this.event(tx, actor, 'Dependencia', dep.id, 'CREADO', {
          despues: {
            tipo: dep.tipo,
            origen: `${dto.tipoOrigen}:${dto.origenId}`,
            destino: `${dto.tipoDestino}:${dto.destinoId}`,
          },
        });
        return dep;
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('Esa dependencia ya está registrada');
      }
      throw error;
    }
  }

  async resolveDependencia(id: string, actor: DevActor) {
    const current = await this.prisma.devDependencia.findUnique({ where: { id } });
    if (!current) throw new NotFoundException('Dependencia no encontrada');
    if (current.estado === 'RESUELTA') return current;
    return this.prisma.$transaction(async (tx) => {
      const dep = await tx.devDependencia.update({ where: { id }, data: { estado: 'RESUELTA' } });
      await this.event(tx, actor, 'Dependencia', id, 'RESUELTA');
      return dep;
    });
  }

  // ------------------------------------------- what touches one element

  async forElement(ref: EntidadRefDto) {
    const [decisiones, riesgos, deps] = await Promise.all([
      this.prisma.devDecision.findMany({
        where: {
          DevDecisionAfecta: { some: { tipoEntidad: ref.tipoEntidad, entidadId: ref.entidadId } },
        },
        orderBy: { numero: 'desc' },
        select: { id: true, numero: true, titulo: true, estado: true },
      }),
      this.prisma.devRiesgo.findMany({
        where: { tipoEntidad: ref.tipoEntidad, entidadId: ref.entidadId },
        orderBy: [{ criticidad: 'desc' }],
      }),
      this.prisma.devDependencia.findMany({
        where: {
          OR: [
            { tipoOrigen: ref.tipoEntidad, origenId: ref.entidadId },
            { tipoDestino: ref.tipoEntidad, destinoId: ref.entidadId },
          ],
        },
      }),
    ]);
    return { decisiones, riesgos, dependencias: await this.describeDeps(deps) };
  }

  // ---------------------------------------------------------------- dashboard

  /** Spec §13 — every figure is a count of stored rows; nothing is estimated. */
  async dashboard(now = new Date()) {
    const inTwoWeeks = new Date(now.getTime() + 14 * 24 * 3600 * 1000);
    const [
      cicloActivo,
      proyectosPorEstado,
      ticketsAbiertos,
      ticketsVencidos,
      ticketsPorOrigen,
      ticketsPorNaturaleza,
      riesgosTop,
      bloqueosAbiertos,
      decisionesPropuestas,
      dependenciasBloqueantes,
      hitosProximos,
      programasActivos,
    ] = await Promise.all([
      this.prisma.devCiclo.findFirst({
        where: { estado: 'ACTIVO' },
        include: { _count: { select: { DevProyectoCiclo: true } } },
      }),
      this.prisma.devProyecto.groupBy({ by: ['estado'], _count: { _all: true } }),
      this.prisma.devTicket.count({ where: { estado: OPEN_TICKET } }),
      this.prisma.devTicket.count({ where: { estado: OPEN_TICKET, fechaObjetivo: { lt: now } } }),
      this.prisma.devTicket.groupBy({
        by: ['origen'],
        where: { estado: OPEN_TICKET },
        _count: { _all: true },
      }),
      this.prisma.devTicket.groupBy({
        by: ['naturaleza'],
        where: { estado: OPEN_TICKET },
        _count: { _all: true },
      }),
      this.prisma.devRiesgo.findMany({
        where: { estado: { not: 'CERRADO' } },
        orderBy: [{ criticidad: 'desc' }, { createdAt: 'asc' }],
        take: 5,
      }),
      this.prisma.devRiesgo.count({ where: { tipo: 'BLOQUEO', estado: { not: 'CERRADO' } } }),
      this.prisma.devDecision.count({ where: { estado: 'PROPUESTA' } }),
      this.prisma.devDependencia.count({ where: { tipo: 'BLOQUEA', estado: 'ABIERTA' } }),
      this.prisma.devHito.findMany({
        where: { fechaReal: null, fechaPrevista: { lte: inTwoWeeks } },
        orderBy: { fechaPrevista: 'asc' },
        take: 8,
        include: { DevProyecto: { select: { id: true, numero: true, nombre: true } } },
      }),
      this.prisma.devPrograma.count({ where: { estado: 'ACTIVO' } }),
    ]);
    const byKey = (
      rows: Array<{ _count: { _all: number } } & Record<string, unknown>>,
      key: string,
    ) => Object.fromEntries(rows.map((r) => [String(r[key]), r._count._all]));
    return {
      cicloActivo: cicloActivo && {
        id: cicloActivo.id,
        numero: cicloActivo.numero,
        nombre: cicloActivo.nombre,
        inicio: cicloActivo.inicio,
        cierrePrevisto: cicloActivo.cierrePrevisto,
        proyectos: cicloActivo._count.DevProyectoCiclo,
      },
      programasActivos,
      proyectosPorEstado: byKey(proyectosPorEstado, 'estado'),
      tickets: {
        abiertos: ticketsAbiertos,
        vencidos: ticketsVencidos,
        porOrigen: byKey(ticketsPorOrigen, 'origen'),
        porNaturaleza: byKey(ticketsPorNaturaleza, 'naturaleza'),
      },
      riesgosTop: this.withLabel(riesgosTop, await this.labels(riesgosTop)),
      bloqueosAbiertos,
      decisionesPropuestas,
      dependenciasBloqueantes,
      hitosProximos: hitosProximos.map(({ DevProyecto, ...h }) => ({
        ...h,
        proyecto: DevProyecto,
        vencido: Boolean(h.fechaPrevista && h.fechaPrevista < now),
      })),
    };
  }
}

function dedupe(refs: EntidadRefDto[]): Ref[] {
  const seen = new Set<string>();
  return refs.filter((r) => {
    const key = `${r.tipoEntidad}:${r.entidadId}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }) as Array<{ tipoEntidad: TipoEntidad; entidadId: string }>;
}
