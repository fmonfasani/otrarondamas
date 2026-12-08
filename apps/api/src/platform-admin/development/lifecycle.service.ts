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
  CreateDevReleaseDto,
  CreateSiguienteCicloDto,
  LinkReleaseDto,
  UpdateDevReleaseDto,
  UpsertDevTransicionDto,
} from './lifecycle.dto';

type Tx = Prisma.TransactionClient;
const pad = (n: number) => String(n).padStart(3, '0');
const DONE = ['FINALIZADO', 'CANCELADO'];
const CLOSED_TICKET = ['RESUELTO', 'CERRADO', 'RECHAZADO'];
const DAY_MS = 24 * 3600 * 1000;

/**
 * GESTION-DESARROLLO-SPEC v0.1, corte 6 — the close of an evolution cycle feeds the next one
 * (§3.5), releases stay apart from cycles (§3.7), and cycles can be compared (§3.6).
 */
@Injectable()
export class LifecycleService {
  constructor(private readonly prisma: PrismaService) {}

  private event(
    tx: Tx,
    actor: DevActor,
    entidad: string,
    entidadId: string,
    accion: string,
    despues?: unknown,
  ) {
    return tx.devEvento.create({
      data: {
        entidad,
        entidadId,
        accion,
        despues: (despues ?? undefined) as Prisma.InputJsonValue | undefined,
        autorId: actor.id,
        autorNombre: actor.nombre,
      },
    });
  }

  /** The counts of a cycle right now: what its close freezes into the transition. */
  async snapshot(cicloId: string, tx: Tx | PrismaService = this.prisma) {
    const [
      proyectos,
      ticketsAbiertos,
      riesgosAbiertos,
      deudaAbierta,
      decisionesPropuestas,
      releases,
    ] = await Promise.all([
      tx.devProyectoCiclo.findMany({
        where: { cicloId },
        include: {
          DevProyecto: { select: { id: true, numero: true, nombre: true, estado: true } },
        },
      }),
      tx.devTicket.count({ where: { estado: { notIn: CLOSED_TICKET } } }),
      tx.devRiesgo.count({ where: { estado: { not: 'CERRADO' } } }),
      tx.devDeudaTecnica.count({ where: { estado: { not: 'SALDADA' } } }),
      tx.devDecision.count({ where: { estado: 'PROPUESTA' } }),
      tx.devRelease.count({ where: { cicloId, estado: 'PUBLICADA' } }),
    ]);
    const row = (p: (typeof proyectos)[number]['DevProyecto']) => ({
      id: p.id,
      codigo: `PRY-${pad(p.numero)}`,
      nombre: p.nombre,
      estado: p.estado,
    });
    return {
      tomadoAt: new Date().toISOString(),
      proyectosFinalizados: proyectos
        .filter((p) => p.DevProyecto.estado === 'FINALIZADO')
        .map((p) => row(p.DevProyecto)),
      proyectosCancelados: proyectos
        .filter((p) => p.DevProyecto.estado === 'CANCELADO')
        .map((p) => row(p.DevProyecto)),
      proyectosContinuan: proyectos
        .filter((p) => !DONE.includes(p.DevProyecto.estado))
        .map((p) => row(p.DevProyecto)),
      ticketsAbiertos,
      riesgosAbiertos,
      deudaAbierta,
      decisionesPropuestas,
      releasesPublicadas: releases,
    };
  }

  async getTransicion(cicloId: string) {
    const ciclo = await this.prisma.devCiclo.findUnique({
      where: { id: cicloId },
      select: { id: true, numero: true, nombre: true, estado: true, DevTransicion: true },
    });
    if (!ciclo) throw new NotFoundException('Ciclo no encontrado');
    return {
      ciclo: { id: ciclo.id, numero: ciclo.numero, nombre: ciclo.nombre, estado: ciclo.estado },
      transicion: ciclo.DevTransicion,
      // While the cycle is open, show the live counts; once closed, the frozen ones.
      vivo:
        ciclo.estado === 'CERRADO' || ciclo.estado === 'ARCHIVADO'
          ? null
          : await this.snapshot(cicloId),
    };
  }

  /** The transition is written while the cycle is in transition (spec §3.5). */
  async upsertTransicion(cicloId: string, dto: UpsertDevTransicionDto, actor: DevActor) {
    const ciclo = await this.prisma.devCiclo.findUnique({
      where: { id: cicloId },
      select: { estado: true },
    });
    if (!ciclo) throw new NotFoundException('Ciclo no encontrado');
    if (ciclo.estado !== 'EN_TRANSICION') {
      throw new ConflictException('La transición se completa con el ciclo en transición');
    }
    const data = Object.fromEntries(
      Object.entries(dto)
        .filter(([, v]) => typeof v === 'string')
        .map(([k, v]) => [k, (v as string).trim()]),
    );
    return this.prisma.$transaction(async (tx) => {
      const transicion = await tx.devTransicion.upsert({
        where: { cicloId },
        create: { cicloId, autorNombre: actor.nombre, ...data },
        update: { ...data, autorNombre: actor.nombre },
      });
      await this.event(tx, actor, 'Ciclo', cicloId, 'TRANSICION', { campos: Object.keys(data) });
      return transicion;
    });
  }

  /** Called inside the cycle's close: the transition must say what was reached and learned. */
  async freezeOnClose(cicloId: string, tx: Tx) {
    const transicion = await tx.devTransicion.findUnique({ where: { cicloId } });
    if (!transicion || !transicion.alcanzados.trim() || !transicion.aprendizajes.trim()) {
      throw new BadRequestException(
        'Para cerrar el ciclo, completá su transición: qué se alcanzó y qué se aprendió',
      );
    }
    await tx.devTransicion.update({
      where: { cicloId },
      data: { snapshot: (await this.snapshot(cicloId, tx)) as unknown as Prisma.InputJsonValue },
    });
  }

  /**
   * The next cycle starts from the closed one: its diagnosis and objectives come from the
   * transition, and the projects that did not finish continue in it (same identity, new scope row).
   */
  async abrirSiguiente(cicloId: string, dto: CreateSiguienteCicloDto, actor: DevActor) {
    const ciclo = await this.prisma.devCiclo.findUnique({
      where: { id: cicloId },
      include: {
        DevTransicion: true,
        DevProyectoCiclo: { include: { DevProyecto: { select: { id: true, estado: true } } } },
      },
    });
    if (!ciclo) throw new NotFoundException('Ciclo no encontrado');
    if (ciclo.estado !== 'CERRADO')
      throw new ConflictException('El ciclo siguiente se abre desde un ciclo cerrado');
    const t = ciclo.DevTransicion;
    if (!t) throw new ConflictException('Ese ciclo no tiene transición');
    if (t.siguienteCicloId) throw new ConflictException('Ese ciclo ya tiene su ciclo siguiente');
    const continuan = ciclo.DevProyectoCiclo.filter((pc) => !DONE.includes(pc.DevProyecto.estado));
    const diagnostico = [
      `Viene del Ciclo ${ciclo.numero} · ${ciclo.nombre}.`,
      t.parciales && `Parcialmente alcanzado: ${t.parciales}`,
      t.pendientes && `Pendiente: ${t.pendientes}`,
      t.oportunidades && `Oportunidades: ${t.oportunidades}`,
    ]
      .filter(Boolean)
      .join('\n');
    return this.prisma.$transaction(async (tx) => {
      const last = await tx.devCiclo.aggregate({ _max: { numero: true } });
      const siguiente = await tx.devCiclo.create({
        data: {
          numero: (last._max.numero ?? 0) + 1,
          nombre: dto.nombre.trim(),
          estado: 'PLANIFICADO',
          diagnostico,
          objetivos: t.propuestas,
          cierrePrevisto: dto.cierrePrevisto ? new Date(dto.cierrePrevisto) : null,
        },
      });
      const claimed = await tx.devTransicion.updateMany({
        where: { cicloId, siguienteCicloId: null },
        data: { siguienteCicloId: siguiente.id },
      });
      if (claimed.count !== 1) throw new ConflictException('Ese ciclo ya tiene su ciclo siguiente');
      if (continuan.length > 0) {
        await tx.devProyectoCiclo.createMany({
          data: continuan.map((pc) => ({
            proyectoId: pc.proyectoId,
            cicloId: siguiente.id,
            alcanceEnCiclo: `Continúa del Ciclo ${ciclo.numero}`,
          })),
        });
      }
      await this.event(tx, actor, 'Ciclo', siguiente.id, 'CREADO', {
        numero: siguiente.numero,
        desde: ciclo.numero,
        proyectosQueContinuan: continuan.length,
      });
      await this.event(tx, actor, 'Ciclo', cicloId, 'CICLO_SIGUIENTE', {
        numero: siguiente.numero,
      });
      return siguiente;
    });
  }

  /** Spec §3.6 — cycles side by side, each counted inside its own dates. */
  async comparacion() {
    const ciclos = await this.prisma.devCiclo.findMany({
      where: { estado: { not: 'PROPUESTO' } },
      orderBy: { numero: 'asc' },
      include: { DevProyectoCiclo: { include: { DevProyecto: { select: { estado: true } } } } },
    });
    const now = new Date();
    return Promise.all(
      ciclos.map(async (c) => {
        const desde = c.inicio ?? c.createdAt;
        const hasta = c.cierreReal ?? now;
        const window = { gte: desde, lte: hasta };
        const [ticketsResueltos, decisionesTomadas, releasesPublicadas] = await Promise.all([
          this.prisma.devTicket.count({ where: { resueltoAt: window } }),
          this.prisma.devDecision.count({
            where: { estado: { in: ['APROBADA', 'RECHAZADA'] }, fechaDecision: window },
          }),
          this.prisma.devRelease.count({ where: { cicloId: c.id, estado: 'PUBLICADA' } }),
        ]);
        const estados = c.DevProyectoCiclo.map((pc) => pc.DevProyecto.estado);
        return {
          id: c.id,
          numero: c.numero,
          nombre: c.nombre,
          estado: c.estado,
          dias: Math.max(1, Math.round((hasta.getTime() - desde.getTime()) / DAY_MS)),
          proyectos: estados.length,
          proyectosFinalizados: estados.filter((e) => e === 'FINALIZADO').length,
          ticketsResueltos,
          decisionesTomadas,
          releasesPublicadas,
        };
      }),
    );
  }

  // ------------------------------------------------------------------ releases

  async listReleases() {
    const rows = await this.prisma.devRelease.findMany({
      orderBy: [{ publicadaAt: { sort: 'desc', nulls: 'first' } }, { createdAt: 'desc' }],
      take: 200,
      include: {
        DevCiclo: { select: { numero: true, nombre: true } },
        DevReleaseTicket: {
          include: {
            DevTicket: { select: { id: true, numero: true, titulo: true, estado: true } },
          },
        },
        DevReleaseEntregable: {
          include: {
            DevEntregable: {
              select: {
                id: true,
                nombre: true,
                estado: true,
                DevProyecto: { select: { numero: true } },
              },
            },
          },
        },
      },
    });
    return rows.map(({ DevCiclo, DevReleaseTicket, DevReleaseEntregable, ...r }) => ({
      ...r,
      ciclo: DevCiclo,
      tickets: DevReleaseTicket.map((x) => ({
        ...x.DevTicket,
        codigo: `TCK-${pad(x.DevTicket.numero)}`,
      })),
      entregables: DevReleaseEntregable.map((x) => ({
        id: x.DevEntregable.id,
        nombre: x.DevEntregable.nombre,
        estado: x.DevEntregable.estado,
        proyecto: `PRY-${pad(x.DevEntregable.DevProyecto.numero)}`,
      })),
    }));
  }

  private async assertCiclo(cicloId?: string) {
    if (!cicloId) return;
    if (!(await this.prisma.devCiclo.count({ where: { id: cicloId } })))
      throw new BadRequestException('Ese ciclo no existe');
  }

  async createRelease(dto: CreateDevReleaseDto, actor: DevActor) {
    await this.assertCiclo(dto.cicloId);
    try {
      return await this.prisma.$transaction(async (tx) => {
        const release = await tx.devRelease.create({
          data: {
            version: dto.version,
            nombre: dto.nombre?.trim() ?? '',
            cicloId: dto.cicloId ?? null,
            notas: dto.notas?.trim() ?? '',
          },
        });
        await this.event(tx, actor, 'Release', release.id, 'CREADO', { version: release.version });
        return release;
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('Ya hay una release con esa versión');
      }
      throw error;
    }
  }

  async updateRelease(id: string, dto: UpdateDevReleaseDto, actor: DevActor) {
    const current = await this.prisma.devRelease.findUnique({ where: { id } });
    if (!current) throw new NotFoundException('Release no encontrada');
    if (current.estado === 'PUBLICADA')
      throw new ConflictException('Una release publicada no se edita');
    if (dto.cicloId) await this.assertCiclo(dto.cicloId);
    const data: Prisma.DevReleaseUncheckedUpdateInput = {};
    for (const [key, raw] of Object.entries(dto)) {
      if (typeof raw !== 'string') continue;
      const value = raw.trim();
      (data as Record<string, unknown>)[key] = ['nombre', 'notas'].includes(key)
        ? value
        : value || null;
    }
    return this.prisma.$transaction(async (tx) => {
      const release = await tx.devRelease.update({ where: { id }, data });
      await this.event(tx, actor, 'Release', id, 'EDITADO', Object.keys(data));
      return release;
    });
  }

  /** Publishing needs the commit it ships; a published release is final. */
  async publishRelease(id: string, actor: DevActor) {
    const current = await this.prisma.devRelease.findUnique({ where: { id } });
    if (!current) throw new NotFoundException('Release no encontrada');
    if (current.estado === 'PUBLICADA')
      throw new ConflictException('Esa release ya está publicada');
    if (!current.commit)
      throw new BadRequestException('Para publicarla, indicá el commit que libera');
    return this.prisma.$transaction(async (tx) => {
      const changed = await tx.devRelease.updateMany({
        where: { id, estado: 'PLANIFICADA' },
        data: { estado: 'PUBLICADA', publicadaAt: new Date() },
      });
      if (changed.count !== 1) throw new ConflictException('La release cambió; recargá');
      await this.event(tx, actor, 'Release', id, 'PUBLICADA', {
        version: current.version,
        commit: current.commit,
      });
      return tx.devRelease.findUniqueOrThrow({ where: { id } });
    });
  }

  async linkRelease(id: string, dto: LinkReleaseDto, link: boolean, actor: DevActor) {
    const release = await this.prisma.devRelease.findUnique({
      where: { id },
      select: { estado: true },
    });
    if (!release) throw new NotFoundException('Release no encontrada');
    if (release.estado === 'PUBLICADA')
      throw new ConflictException('Una release publicada no cambia');
    const exists =
      dto.tipo === 'TICKET'
        ? await this.prisma.devTicket.count({ where: { id: dto.id } })
        : await this.prisma.devEntregable.count({ where: { id: dto.id } });
    if (!exists) throw new BadRequestException('Ese elemento no existe');
    await this.prisma.$transaction(async (tx) => {
      if (dto.tipo === 'TICKET') {
        if (link) {
          await tx.devReleaseTicket.upsert({
            where: { releaseId_ticketId: { releaseId: id, ticketId: dto.id } },
            create: { releaseId: id, ticketId: dto.id },
            update: {},
          });
        } else await tx.devReleaseTicket.deleteMany({ where: { releaseId: id, ticketId: dto.id } });
      } else if (link) {
        await tx.devReleaseEntregable.upsert({
          where: { releaseId_entregableId: { releaseId: id, entregableId: dto.id } },
          create: { releaseId: id, entregableId: dto.id },
          update: {},
        });
      } else
        await tx.devReleaseEntregable.deleteMany({
          where: { releaseId: id, entregableId: dto.id },
        });
      await this.event(tx, actor, 'Release', id, link ? 'VINCULO' : 'DESVINCULO', {
        tipo: dto.tipo,
        id: dto.id,
      });
    });
    return { ok: true };
  }
}
