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
  CreateDevCicloDto,
  CreateDevEntregableDto,
  CreateDevHitoDto,
  CreateDevProgramaDto,
  CreateDevProyectoDto,
  LinkDevCicloDto,
  MoveDevCicloDto,
  MoveDevEntregableDto,
  MoveDevProyectoDto,
  UpdateDevCicloDto,
  UpdateDevHitoDto,
  UpdateDevProgramaDto,
  UpdateDevProyectoDto,
} from './evolution.dto';
import { cicloSiguientes, proyectoSiguientes } from './evolution-states';
import { LifecycleService } from './lifecycle.service';

type Tx = Prisma.TransactionClient;
const DATE_FIELDS = new Set([
  'inicio',
  'cierrePrevisto',
  'fechaObjetivo',
  'fechaPrevista',
  'fechaReal',
]);
/** Text fields that are required in the table: cleared they keep ''. */
const REQUIRED_TEXT = new Set([
  'diagnostico',
  'objetivos',
  'alcance',
  'descripcion',
  'objetivo',
  'justificacion',
  'exclusiones',
  'criteriosAceptacion',
  'criterio',
]);
const PROJECT_FINAL = ['FINALIZADO', 'CANCELADO'];

/** A form value as the column wants it: dates parsed, '' cleared, text trimmed. */
function columnValue(key: string, raw: unknown): unknown {
  if (raw === undefined) return undefined;
  if (DATE_FIELDS.has(key)) return raw ? new Date(String(raw)) : null;
  if (typeof raw !== 'string') return raw;
  const text = raw.trim();
  if (text) return text;
  return REQUIRED_TEXT.has(key) ? '' : null;
}

function same(a: unknown, b: unknown) {
  if (a instanceof Date && b instanceof Date) return a.getTime() === b.getTime();
  return a === b;
}

/**
 * GESTION-DESARROLLO-SPEC v0.1, corte 2 — cycles, programs, projects, milestones, deliverables and
 * the roadmap. Platform-level tables through the system client (platform admin only); every change
 * goes to the append-only history (DevEvento).
 */
@Injectable()
export class EvolutionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly lifecycle: LifecycleService,
  ) {}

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

  /** The fields of `dto` that differ from `current`, ready to write and to record. */
  private diff(current: Record<string, unknown>, dto: object) {
    const data: Record<string, unknown> = {};
    const antes: Record<string, unknown> = {};
    for (const [key, raw] of Object.entries(dto)) {
      const value = columnValue(key, raw);
      if (value === undefined || same(current[key], value)) continue;
      data[key] = value;
      antes[key] = current[key];
    }
    return { data, antes };
  }

  private history(entidad: string, entidadId: string) {
    return this.prisma.devEvento.findMany({
      where: { entidad, entidadId },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
  }

  // ------------------------------------------------------------------ cycles

  listCiclos() {
    return this.prisma.devCiclo.findMany({
      orderBy: { numero: 'desc' },
      include: { _count: { select: { DevProyectoCiclo: true } } },
    });
  }

  async createCiclo(dto: CreateDevCicloDto, actor: DevActor) {
    return this.prisma.$transaction(async (tx) => {
      const last = await tx.devCiclo.aggregate({ _max: { numero: true } });
      const ciclo = await tx.devCiclo.create({
        data: {
          numero: (last._max.numero ?? 0) + 1,
          nombre: dto.nombre.trim(),
          diagnostico: dto.diagnostico?.trim() ?? '',
          objetivos: dto.objetivos?.trim() ?? '',
          alcance: dto.alcance?.trim() ?? '',
          responsable: dto.responsable?.trim() || null,
          inicio: dto.inicio ? new Date(dto.inicio) : null,
          cierrePrevisto: dto.cierrePrevisto ? new Date(dto.cierrePrevisto) : null,
        },
      });
      await this.event(tx, actor, 'Ciclo', ciclo.id, 'CREADO', {
        despues: { numero: ciclo.numero, nombre: ciclo.nombre },
      });
      return ciclo;
    });
  }

  async getCiclo(id: string) {
    const ciclo = await this.prisma.devCiclo.findUnique({
      where: { id },
      include: {
        DevProyectoCiclo: {
          include: {
            DevProyecto: {
              select: {
                id: true,
                numero: true,
                nombre: true,
                estado: true,
                avance: true,
                tipo: true,
              },
            },
          },
        },
      },
    });
    if (!ciclo) throw new NotFoundException('Ciclo no encontrado');
    const { DevProyectoCiclo, ...rest } = ciclo;
    return {
      ...rest,
      proyectos: DevProyectoCiclo.map((pc) => ({
        ...pc.DevProyecto,
        alcanceEnCiclo: pc.alcanceEnCiclo,
      })),
      historial: await this.history('Ciclo', id),
      siguientes: cicloSiguientes(ciclo.estado),
    };
  }

  async updateCiclo(id: string, dto: UpdateDevCicloDto, actor: DevActor) {
    const current = await this.prisma.devCiclo.findUnique({ where: { id } });
    if (!current) throw new NotFoundException('Ciclo no encontrado');
    // Corte 6: a closed cycle is history (its transition froze it); only open cycles are edited.
    if (current.estado === 'CERRADO' || current.estado === 'ARCHIVADO') {
      throw new ConflictException('El ciclo está cerrado');
    }
    const { data, antes } = this.diff(current, dto);
    if (Object.keys(data).length > 0) {
      await this.prisma.$transaction(async (tx) => {
        await tx.devCiclo.update({ where: { id }, data });
        await this.event(tx, actor, 'Ciclo', id, 'EDITADO', { antes, despues: data });
      });
    }
    return this.getCiclo(id);
  }

  /** Only one cycle is active (the database refuses a second); closing needs its evaluation. */
  async moveCiclo(id: string, dto: MoveDevCicloDto, actor: DevActor) {
    const current = await this.prisma.devCiclo.findUnique({ where: { id } });
    if (!current) throw new NotFoundException('Ciclo no encontrado');
    if (!cicloSiguientes(current.estado).includes(dto.estado)) {
      throw new ConflictException('Ese cambio de estado no es posible');
    }
    if (dto.estado === 'CERRADO' && (!current.resultados?.trim() || !current.evaluacion?.trim())) {
      throw new BadRequestException('Para cerrar el ciclo, cargá sus resultados y su evaluación');
    }
    const now = new Date();
    try {
      await this.prisma.$transaction(async (tx) => {
        // Corte 6 (§3.5): closing needs the transition, and freezes its counts.
        if (dto.estado === 'CERRADO') await this.lifecycle.freezeOnClose(id, tx);
        const changed = await tx.devCiclo.updateMany({
          where: { id, estado: current.estado },
          data: {
            estado: dto.estado,
            inicio: dto.estado === 'ACTIVO' ? (current.inicio ?? now) : current.inicio,
            cierreReal: dto.estado === 'CERRADO' ? now : current.cierreReal,
          },
        });
        if (changed.count !== 1) throw new ConflictException('El ciclo cambió; recargá');
        await this.event(tx, actor, 'Ciclo', id, 'CAMBIO_ESTADO', {
          antes: { estado: current.estado },
          despues: { estado: dto.estado },
        });
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('Ya hay un ciclo activo: pasalo a transición antes');
      }
      throw error;
    }
    return this.getCiclo(id);
  }

  // ---------------------------------------------------------------- programs

  listProgramas() {
    return this.prisma.devPrograma.findMany({
      orderBy: { codigo: 'asc' },
      include: { _count: { select: { DevProyecto: true } } },
    });
  }

  async createPrograma(dto: CreateDevProgramaDto, actor: DevActor) {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const programa = await tx.devPrograma.create({
          data: {
            codigo: dto.codigo,
            nombre: dto.nombre.trim(),
            descripcion: dto.descripcion?.trim() ?? '',
            responsable: dto.responsable?.trim() || null,
          },
        });
        await this.event(tx, actor, 'Programa', programa.id, 'CREADO', {
          despues: { codigo: programa.codigo, nombre: programa.nombre },
        });
        return programa;
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('Ya hay un programa con ese código');
      }
      throw error;
    }
  }

  async updatePrograma(id: string, dto: UpdateDevProgramaDto, actor: DevActor) {
    const current = await this.prisma.devPrograma.findUnique({ where: { id } });
    if (!current) throw new NotFoundException('Programa no encontrado');
    const { data, antes } = this.diff(current, dto);
    if (Object.keys(data).length === 0) return current;
    return this.prisma.$transaction(async (tx) => {
      const programa = await tx.devPrograma.update({ where: { id }, data });
      await this.event(tx, actor, 'Programa', id, 'EDITADO', { antes, despues: data });
      return programa;
    });
  }

  // ---------------------------------------------------------------- projects

  async listProyectos(filters: {
    tipo?: string;
    estado?: string;
    programaId?: string;
    cicloId?: string;
  }) {
    const where: Prisma.DevProyectoWhereInput = {};
    if (filters.tipo) where.tipo = filters.tipo;
    if (filters.estado) where.estado = filters.estado;
    if (filters.programaId) where.programaId = filters.programaId;
    if (filters.cicloId) where.DevProyectoCiclo = { some: { cicloId: filters.cicloId } };
    const rows = await this.prisma.devProyecto.findMany({
      where,
      orderBy: [{ updatedAt: 'desc' }],
      take: 300,
      include: {
        DevPrograma: { select: { codigo: true, nombre: true } },
        DevProyectoCiclo: { include: { DevCiclo: { select: { numero: true, nombre: true } } } },
        _count: { select: { DevTicket: true } },
      },
    });
    return rows.map(({ DevPrograma, DevProyectoCiclo, _count, ...p }) => ({
      ...p,
      programa: DevPrograma,
      ciclos: DevProyectoCiclo.map((pc) => pc.DevCiclo),
      tickets: _count.DevTicket,
    }));
  }

  private async assertPrograma(programaId: string | undefined) {
    if (!programaId) return;
    const found = await this.prisma.devPrograma.count({ where: { id: programaId } });
    if (!found) throw new BadRequestException('Ese programa no existe');
  }

  async createProyecto(dto: CreateDevProyectoDto, actor: DevActor) {
    await this.assertPrograma(dto.programaId);
    return this.prisma.$transaction(async (tx) => {
      const proyecto = await tx.devProyecto.create({
        data: {
          nombre: dto.nombre.trim(),
          tipo: dto.tipo,
          programaId: dto.programaId || null,
          objetivo: dto.objetivo?.trim() ?? '',
          responsable: dto.responsable?.trim() || null,
          prioridad: dto.prioridad ?? 'P3-MEDIA',
        },
      });
      await this.event(tx, actor, 'Proyecto', proyecto.id, 'CREADO', {
        despues: { nombre: proyecto.nombre, tipo: proyecto.tipo, estado: proyecto.estado },
      });
      return proyecto;
    });
  }

  async getProyecto(id: string) {
    const proyecto = await this.prisma.devProyecto.findUnique({
      where: { id },
      include: {
        DevPrograma: { select: { id: true, codigo: true, nombre: true } },
        DevProyectoCiclo: {
          include: { DevCiclo: { select: { id: true, numero: true, nombre: true, estado: true } } },
        },
        DevHito: { orderBy: [{ fechaPrevista: 'asc' }, { createdAt: 'asc' }] },
        DevEntregable: { orderBy: { createdAt: 'asc' } },
        DevTicket: {
          select: { id: true, numero: true, titulo: true, estado: true, prioridad: true },
          orderBy: { updatedAt: 'desc' },
        },
      },
    });
    if (!proyecto) throw new NotFoundException('Proyecto no encontrado');
    const { DevPrograma, DevProyectoCiclo, DevHito, DevEntregable, DevTicket, ...rest } = proyecto;
    return {
      ...rest,
      programa: DevPrograma,
      ciclos: DevProyectoCiclo.map((pc) => ({ ...pc.DevCiclo, alcanceEnCiclo: pc.alcanceEnCiclo })),
      hitos: DevHito,
      entregables: DevEntregable,
      tickets: DevTicket,
      historial: await this.history('Proyecto', id),
      siguientes: proyectoSiguientes(proyecto.estado, proyecto.estadoPrevio),
    };
  }

  async updateProyecto(id: string, dto: UpdateDevProyectoDto, actor: DevActor) {
    const current = await this.prisma.devProyecto.findUnique({ where: { id } });
    if (!current) throw new NotFoundException('Proyecto no encontrado');
    if (PROJECT_FINAL.includes(current.estado))
      throw new ConflictException('El proyecto está cerrado');
    if (dto.programaId) await this.assertPrograma(dto.programaId);
    const { data, antes } = this.diff(current, dto);
    if (Object.keys(data).length > 0) {
      await this.prisma.$transaction(async (tx) => {
        const changed = await tx.devProyecto.updateMany({
          where: { id, updatedAt: current.updatedAt },
          data: data as Prisma.DevProyectoUncheckedUpdateManyInput,
        });
        if (changed.count !== 1) throw new ConflictException('El proyecto cambió; recargá');
        await this.event(tx, actor, 'Proyecto', id, 'EDITADO', { antes, despues: data });
      });
    }
    return this.getProyecto(id);
  }

  /** Spec §5.2: approving needs objective, scope and owner; finishing needs its result and deliverables. */
  async moveProyecto(id: string, dto: MoveDevProyectoDto, actor: DevActor) {
    const current = await this.prisma.devProyecto.findUnique({
      where: { id },
      include: { DevEntregable: { select: { estado: true } } },
    });
    if (!current) throw new NotFoundException('Proyecto no encontrado');
    if (!proyectoSiguientes(current.estado, current.estadoPrevio).includes(dto.estado)) {
      throw new ConflictException(
        PROJECT_FINAL.includes(current.estado)
          ? 'El proyecto está cerrado'
          : 'Ese cambio de estado no es posible',
      );
    }
    const motivo = dto.motivo?.trim() || null;
    if ((dto.estado === 'SUSPENDIDO' || dto.estado === 'CANCELADO') && !motivo) {
      throw new BadRequestException('Escribí el motivo');
    }
    if (
      dto.estado === 'APROBADO' &&
      (!current.objetivo.trim() || !current.alcance.trim() || !current.responsable)
    ) {
      throw new BadRequestException(
        'Para aprobarlo, el proyecto necesita objetivo, alcance y responsable',
      );
    }
    if (dto.estado === 'FINALIZADO') {
      if (!current.resultado?.trim()) {
        throw new BadRequestException('Para finalizarlo, registrá su resultado');
      }
      if (current.DevEntregable.some((e) => e.estado !== 'ACEPTADO' && e.estado !== 'DESCARTADO')) {
        throw new BadRequestException('Hay entregables sin aceptar ni descartar');
      }
    }
    const resuming = current.estado === 'SUSPENDIDO' && dto.estado !== 'CANCELADO';
    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      const changed = await tx.devProyecto.updateMany({
        where: { id, estado: current.estado },
        data: {
          estado: dto.estado,
          estadoPrevio: dto.estado === 'SUSPENDIDO' ? current.estado : null,
          motivo: motivo ?? (resuming ? null : current.motivo),
          inicio: dto.estado === 'EN_EJECUCION' ? (current.inicio ?? now) : current.inicio,
          finReal: PROJECT_FINAL.includes(dto.estado) ? now : null,
          avance: dto.estado === 'FINALIZADO' ? 100 : current.avance,
        },
      });
      if (changed.count !== 1) throw new ConflictException('El proyecto cambió; recargá');
      await this.event(tx, actor, 'Proyecto', id, resuming ? 'REANUDADO' : 'CAMBIO_ESTADO', {
        antes: { estado: current.estado },
        despues: { estado: dto.estado },
        motivo,
      });
    });
    return this.getProyecto(id);
  }

  /** A project joins a cycle (or updates its scope there) keeping its identity. */
  async linkCiclo(id: string, cicloId: string, dto: LinkDevCicloDto, actor: DevActor) {
    const [proyecto, ciclo] = await Promise.all([
      this.prisma.devProyecto.findUnique({ where: { id }, select: { estado: true } }),
      this.prisma.devCiclo.findUnique({
        where: { id: cicloId },
        select: { estado: true, numero: true },
      }),
    ]);
    if (!proyecto) throw new NotFoundException('Proyecto no encontrado');
    if (!ciclo) throw new NotFoundException('Ciclo no encontrado');
    if (ciclo.estado === 'CERRADO' || ciclo.estado === 'ARCHIVADO') {
      throw new ConflictException('Ese ciclo ya está cerrado');
    }
    const alcanceEnCiclo = dto.alcanceEnCiclo?.trim() ?? '';
    await this.prisma.$transaction(async (tx) => {
      await tx.devProyectoCiclo.upsert({
        where: { proyectoId_cicloId: { proyectoId: id, cicloId } },
        create: { proyectoId: id, cicloId, alcanceEnCiclo },
        update: { alcanceEnCiclo },
      });
      await this.event(tx, actor, 'Proyecto', id, 'CICLO', {
        despues: { ciclo: ciclo.numero, alcanceEnCiclo },
      });
    });
    return this.getProyecto(id);
  }

  private async openProject(id: string) {
    const proyecto = await this.prisma.devProyecto.findUnique({
      where: { id },
      select: { estado: true },
    });
    if (!proyecto) throw new NotFoundException('Proyecto no encontrado');
    if (PROJECT_FINAL.includes(proyecto.estado))
      throw new ConflictException('El proyecto está cerrado');
  }

  async addHito(id: string, dto: CreateDevHitoDto, actor: DevActor) {
    await this.openProject(id);
    return this.prisma.$transaction(async (tx) => {
      const hito = await tx.devHito.create({
        data: {
          proyectoId: id,
          nombre: dto.nombre.trim(),
          criterio: dto.criterio?.trim() ?? '',
          fechaPrevista: dto.fechaPrevista ? new Date(dto.fechaPrevista) : null,
        },
      });
      await this.event(tx, actor, 'Proyecto', id, 'HITO_CREADO', {
        despues: { hito: hito.nombre },
      });
      return hito;
    });
  }

  async updateHito(hitoId: string, dto: UpdateDevHitoDto, actor: DevActor) {
    const current = await this.prisma.devHito.findUnique({ where: { id: hitoId } });
    if (!current) throw new NotFoundException('Hito no encontrado');
    await this.openProject(current.proyectoId);
    const { data, antes } = this.diff(current, dto);
    if (Object.keys(data).length === 0) return current;
    return this.prisma.$transaction(async (tx) => {
      const hito = await tx.devHito.update({ where: { id: hitoId }, data });
      await this.event(tx, actor, 'Proyecto', current.proyectoId, 'HITO_EDITADO', {
        antes: { hito: current.nombre, ...antes },
        despues: { hito: current.nombre, ...data },
      });
      return hito;
    });
  }

  async addEntregable(id: string, dto: CreateDevEntregableDto, actor: DevActor) {
    await this.openProject(id);
    if (dto.hitoId) {
      const hito = await this.prisma.devHito.count({ where: { id: dto.hitoId, proyectoId: id } });
      if (!hito) throw new BadRequestException('Ese hito no es de este proyecto');
    }
    return this.prisma.$transaction(async (tx) => {
      const entregable = await tx.devEntregable.create({
        data: { proyectoId: id, nombre: dto.nombre.trim(), hitoId: dto.hitoId || null },
      });
      await this.event(tx, actor, 'Proyecto', id, 'ENTREGABLE_CREADO', {
        despues: { entregable: entregable.nombre },
      });
      return entregable;
    });
  }

  async moveEntregable(entregableId: string, dto: MoveDevEntregableDto, actor: DevActor) {
    const current = await this.prisma.devEntregable.findUnique({ where: { id: entregableId } });
    if (!current) throw new NotFoundException('Entregable no encontrado');
    await this.openProject(current.proyectoId);
    if (dto.estado === 'ACEPTADO' && !(dto.evidencia?.trim() || current.evidencia)) {
      throw new BadRequestException('Para aceptarlo, indicá la evidencia (PR, documento, enlace)');
    }
    const accepted = dto.estado === 'ACEPTADO';
    return this.prisma.$transaction(async (tx) => {
      const entregable = await tx.devEntregable.update({
        where: { id: entregableId },
        data: {
          estado: dto.estado,
          evidencia: dto.evidencia?.trim() || current.evidencia,
          aceptadoPor: accepted ? actor.nombre : null,
          aceptadoAt: accepted ? new Date() : null,
        },
      });
      await this.event(tx, actor, 'Proyecto', current.proyectoId, 'ENTREGABLE_ESTADO', {
        antes: { entregable: current.nombre, estado: current.estado },
        despues: { entregable: current.nombre, estado: dto.estado },
      });
      return entregable;
    });
  }

  // ---------------------------------------------------------------- roadmap

  /** Cycles (newest first) with their projects, and the projects not yet in any cycle. */
  async roadmap() {
    const [ciclos, sinCiclo] = await Promise.all([
      this.prisma.devCiclo.findMany({
        where: { estado: { not: 'ARCHIVADO' } },
        orderBy: { numero: 'desc' },
        include: {
          DevProyectoCiclo: {
            include: {
              DevProyecto: {
                include: { DevPrograma: { select: { codigo: true } } },
              },
            },
          },
        },
      }),
      this.prisma.devProyecto.findMany({
        where: { DevProyectoCiclo: { none: {} }, estado: { notIn: PROJECT_FINAL } },
        include: { DevPrograma: { select: { codigo: true } } },
        orderBy: { updatedAt: 'desc' },
      }),
    ]);
    const row = (p: (typeof sinCiclo)[number]) => ({
      id: p.id,
      numero: p.numero,
      nombre: p.nombre,
      tipo: p.tipo,
      estado: p.estado,
      avance: p.avance,
      inicio: p.inicio,
      fechaObjetivo: p.fechaObjetivo,
      finReal: p.finReal,
      programa: p.DevPrograma?.codigo ?? null,
    });
    return {
      ciclos: ciclos.map(({ DevProyectoCiclo, ...c }) => ({
        ...c,
        proyectos: DevProyectoCiclo.map((pc) => ({
          ...row(pc.DevProyecto),
          alcanceEnCiclo: pc.alcanceEnCiclo,
        })),
      })),
      sinCiclo: sinCiclo.map(row),
    };
  }
}
