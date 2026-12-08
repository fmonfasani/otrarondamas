import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { createHash } from 'node:crypto';
import { PrismaService } from '../../prisma/prisma.service';
import type { DevActor } from './development.service';
import type {
  CreateDevComponenteDto,
  CreateDevDeudaDto,
  CreateDevProcesoDto,
  CreateDevProcesoVersionDto,
  UpdateDevComponenteDto,
  UpdateDevDeudaDto,
  UpdateDevProcesoDto,
} from './architecture.dto';

type Tx = Prisma.TransactionClient;
/** The OMG BPMN 2.0 model namespace: an XML identifier that every BPMN file declares, not a URL to fetch. */
const BPMN_NS = 'http://www.omg.org/spec/BPMN/20100524/MODEL'; // NOSONAR

/**
 * A BPMN 2.0 document, checked without an XML parser: it declares the BPMN model namespace, has a
 * definitions root and at least one process, and carries no DOCTYPE (no entity tricks).
 */
export function assertBpmn(xml: string) {
  const text = xml.trim();
  if (/<!DOCTYPE/i.test(text) || /<!ENTITY/i.test(text)) {
    throw new BadRequestException('El archivo BPMN no puede declarar DOCTYPE ni entidades');
  }
  if (
    !text.includes(BPMN_NS) ||
    !/<([\w-]+:)?definitions[\s>]/.test(text) ||
    !/<([\w-]+:)?process[\s>]/.test(text)
  ) {
    throw new BadRequestException(
      'No es un BPMN 2.0 válido (falta definitions, process o el namespace BPMN)',
    );
  }
  return text;
}

/** Text fields: trimmed, '' kept for required ones, null for the optional responsable. */
function cleaned(dto: object) {
  const data: Record<string, unknown> = {};
  for (const [key, raw] of Object.entries(dto)) {
    if (raw === undefined) continue;
    if (typeof raw !== 'string') data[key] = raw;
    else if (key === 'responsable') data[key] = raw.trim() || null;
    else data[key] = raw.trim();
  }
  return data;
}

function uniqueCode(error: unknown, what: string): never {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
    throw new ConflictException(`Ya hay un ${what} con ese código`);
  }
  throw error;
}

/**
 * GESTION-DESARROLLO-SPEC v0.1, corte 4 — business processes with immutable BPMN versions, and
 * Wapsell's structural components with their debt, dependencies and the process × component matrix.
 */
@Injectable()
export class ArchitectureService {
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

  // ---------------------------------------------------------------- processes

  async listProcesos() {
    const rows = await this.prisma.devProceso.findMany({
      orderBy: { codigo: 'asc' },
      include: {
        DevProcesoVersion: {
          orderBy: { version: 'desc' },
          take: 1,
          select: { version: true, tipo: true, createdAt: true },
        },
        _count: { select: { DevProcesoComponente: true, DevProyectoProceso: true } },
      },
    });
    return rows.map(({ DevProcesoVersion, _count, ...p }) => ({
      ...p,
      ultimaVersion: DevProcesoVersion[0] ?? null,
      componentes: _count.DevProcesoComponente,
      proyectos: _count.DevProyectoProceso,
    }));
  }

  async createProceso(dto: CreateDevProcesoDto, actor: DevActor) {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const proceso = await tx.devProceso.create({
          data: cleaned(dto) as Prisma.DevProcesoCreateInput,
        });
        await this.event(tx, actor, 'Proceso', proceso.id, 'CREADO', { codigo: proceso.codigo });
        return proceso;
      });
    } catch (error) {
      uniqueCode(error, 'proceso');
    }
  }

  async getProceso(id: string) {
    const proceso = await this.prisma.devProceso.findUnique({
      where: { id },
      include: {
        DevProcesoVersion: {
          orderBy: { version: 'desc' },
          select: {
            id: true,
            version: true,
            tipo: true,
            hash: true,
            notas: true,
            autorNombre: true,
            createdAt: true,
          },
        },
        DevProcesoComponente: {
          include: {
            DevComponente: {
              select: { id: true, codigo: true, nombre: true, capa: true, madurez: true },
            },
          },
        },
        DevProyectoProceso: {
          include: {
            DevProyecto: { select: { id: true, numero: true, nombre: true, estado: true } },
          },
        },
      },
    });
    if (!proceso) throw new NotFoundException('Proceso no encontrado');
    const { DevProcesoVersion, DevProcesoComponente, DevProyectoProceso, ...rest } = proceso;
    return {
      ...rest,
      versiones: DevProcesoVersion,
      componentes: DevProcesoComponente.map((pc) => pc.DevComponente),
      proyectos: DevProyectoProceso.map((pp) => pp.DevProyecto),
    };
  }

  async updateProceso(id: string, dto: UpdateDevProcesoDto, actor: DevActor) {
    const current = await this.prisma.devProceso.findUnique({ where: { id } });
    if (!current) throw new NotFoundException('Proceso no encontrado');
    const data = cleaned(dto);
    await this.prisma.$transaction(async (tx) => {
      await tx.devProceso.update({ where: { id }, data });
      await this.event(tx, actor, 'Proceso', id, 'EDITADO', data);
    });
    return this.getProceso(id);
  }

  /** A version is never edited: each upload is the next number, with its content hash. */
  async addVersion(id: string, dto: CreateDevProcesoVersionDto, actor: DevActor) {
    const xml = assertBpmn(dto.bpmnXml);
    const exists = await this.prisma.devProceso.count({ where: { id } });
    if (!exists) throw new NotFoundException('Proceso no encontrado');
    const hash = createHash('sha256').update(xml).digest('hex').slice(0, 16);
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        return await this.prisma.$transaction(async (tx) => {
          const last = await tx.devProcesoVersion.aggregate({
            where: { procesoId: id },
            _max: { version: true },
          });
          const version = await tx.devProcesoVersion.create({
            data: {
              procesoId: id,
              version: (last._max.version ?? 0) + 1,
              tipo: dto.tipo,
              bpmnXml: xml,
              hash,
              notas: dto.notas?.trim() ?? '',
              autorNombre: actor.nombre,
            },
            select: { id: true, version: true, tipo: true, hash: true, createdAt: true },
          });
          await this.event(tx, actor, 'Proceso', id, 'VERSION', {
            version: version.version,
            tipo: version.tipo,
            hash,
          });
          return version;
        });
      } catch (error) {
        // Two uploads at once: the unique (procesoId, version) makes one retry with the next number.
        if (
          !(error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') ||
          attempt === 2
        )
          throw error;
      }
    }
    throw new ConflictException('No se pudo guardar la versión; probá de nuevo');
  }

  async getVersion(versionId: string) {
    const version = await this.prisma.devProcesoVersion.findUnique({
      where: { id: versionId },
      include: { DevProceso: { select: { codigo: true, nombre: true } } },
    });
    if (!version) throw new NotFoundException('Versión no encontrada');
    const { DevProceso, ...rest } = version;
    return { ...rest, proceso: DevProceso };
  }

  async linkComponente(procesoId: string, componenteId: string, link: boolean, actor: DevActor) {
    const [p, c] = await Promise.all([
      this.prisma.devProceso.count({ where: { id: procesoId } }),
      this.prisma.devComponente.findUnique({
        where: { id: componenteId },
        select: { codigo: true },
      }),
    ]);
    if (!p) throw new NotFoundException('Proceso no encontrado');
    if (!c) throw new NotFoundException('Componente no encontrado');
    await this.prisma.$transaction(async (tx) => {
      if (link) {
        await tx.devProcesoComponente.upsert({
          where: { procesoId_componenteId: { procesoId, componenteId } },
          create: { procesoId, componenteId },
          update: {},
        });
      } else {
        await tx.devProcesoComponente.deleteMany({ where: { procesoId, componenteId } });
      }
      await this.event(
        tx,
        actor,
        'Proceso',
        procesoId,
        link ? 'COMPONENTE_VINCULADO' : 'COMPONENTE_DESVINCULADO',
        { componente: c.codigo },
      );
    });
    return this.getProceso(procesoId);
  }

  async linkProyecto(proyectoId: string, procesoId: string, link: boolean, actor: DevActor) {
    const [proyecto, proceso] = await Promise.all([
      this.prisma.devProyecto.count({ where: { id: proyectoId } }),
      this.prisma.devProceso.findUnique({ where: { id: procesoId }, select: { codigo: true } }),
    ]);
    if (!proyecto) throw new NotFoundException('Proyecto no encontrado');
    if (!proceso) throw new NotFoundException('Proceso no encontrado');
    await this.prisma.$transaction(async (tx) => {
      if (link) {
        await tx.devProyectoProceso.upsert({
          where: { proyectoId_procesoId: { proyectoId, procesoId } },
          create: { proyectoId, procesoId },
          update: {},
        });
      } else {
        await tx.devProyectoProceso.deleteMany({ where: { proyectoId, procesoId } });
      }
      await this.event(
        tx,
        actor,
        'Proyecto',
        proyectoId,
        link ? 'PROCESO_VINCULADO' : 'PROCESO_DESVINCULADO',
        { proceso: proceso.codigo },
      );
    });
    return { ok: true };
  }

  async procesosDeProyecto(proyectoId: string) {
    const rows = await this.prisma.devProyectoProceso.findMany({
      where: { proyectoId },
      include: { DevProceso: { select: { id: true, codigo: true, nombre: true, madurez: true } } },
    });
    return rows.map((r) => r.DevProceso);
  }

  // --------------------------------------------------------------- components

  async listComponentes() {
    const rows = await this.prisma.devComponente.findMany({
      orderBy: { codigo: 'asc' },
      include: {
        DevDeudaTecnica: { orderBy: { createdAt: 'asc' } },
        DependeDe: { include: { Destino: { select: { id: true, codigo: true, nombre: true } } } },
        _count: { select: { DevProcesoComponente: true } },
      },
    });
    return rows.map(({ DevDeudaTecnica, DependeDe, _count, ...c }) => ({
      ...c,
      deuda: DevDeudaTecnica,
      dependeDe: DependeDe.map((d) => d.Destino),
      procesos: _count.DevProcesoComponente,
    }));
  }

  async createComponente(dto: CreateDevComponenteDto, actor: DevActor) {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const componente = await tx.devComponente.create({
          data: cleaned(dto) as Prisma.DevComponenteCreateInput,
        });
        await this.event(tx, actor, 'Componente', componente.id, 'CREADO', {
          codigo: componente.codigo,
        });
        return componente;
      });
    } catch (error) {
      uniqueCode(error, 'componente');
    }
  }

  async updateComponente(id: string, dto: UpdateDevComponenteDto, actor: DevActor) {
    const current = await this.prisma.devComponente.findUnique({ where: { id } });
    if (!current) throw new NotFoundException('Componente no encontrado');
    const data = cleaned(dto);
    return this.prisma.$transaction(async (tx) => {
      const componente = await tx.devComponente.update({ where: { id }, data });
      await this.event(tx, actor, 'Componente', id, 'EDITADO', data);
      return componente;
    });
  }

  async linkDependencia(origenId: string, destinoId: string, link: boolean, actor: DevActor) {
    if (origenId === destinoId)
      throw new BadRequestException('Un componente no depende de sí mismo');
    const found = await this.prisma.devComponente.count({
      where: { id: { in: [origenId, destinoId] } },
    });
    if (found !== 2) throw new NotFoundException('Componente no encontrado');
    await this.prisma.$transaction(async (tx) => {
      if (link) {
        await tx.devComponenteDependencia.upsert({
          where: { origenId_destinoId: { origenId, destinoId } },
          create: { origenId, destinoId },
          update: {},
        });
      } else {
        await tx.devComponenteDependencia.deleteMany({ where: { origenId, destinoId } });
      }
      await this.event(
        tx,
        actor,
        'Componente',
        origenId,
        link ? 'DEPENDENCIA' : 'DEPENDENCIA_QUITADA',
        { destino: destinoId },
      );
    });
    return { ok: true };
  }

  async addDeuda(componenteId: string, dto: CreateDevDeudaDto, actor: DevActor) {
    const exists = await this.prisma.devComponente.count({ where: { id: componenteId } });
    if (!exists) throw new NotFoundException('Componente no encontrado');
    return this.prisma.$transaction(async (tx) => {
      const deuda = await tx.devDeudaTecnica.create({
        data: { componenteId, descripcion: dto.descripcion.trim(), impacto: dto.impacto },
      });
      await this.event(tx, actor, 'Componente', componenteId, 'DEUDA_CREADA', {
        impacto: deuda.impacto,
      });
      return deuda;
    });
  }

  async moveDeuda(id: string, dto: UpdateDevDeudaDto, actor: DevActor) {
    const current = await this.prisma.devDeudaTecnica.findUnique({ where: { id } });
    if (!current) throw new NotFoundException('Deuda no encontrada');
    return this.prisma.$transaction(async (tx) => {
      const deuda = await tx.devDeudaTecnica.update({
        where: { id },
        data: { estado: dto.estado },
      });
      await this.event(tx, actor, 'Componente', current.componenteId, 'DEUDA_ESTADO', {
        antes: current.estado,
        despues: dto.estado,
      });
      return deuda;
    });
  }

  /** The process × component matrix (spec §7 vistas). */
  async matriz() {
    const [procesos, componentes] = await Promise.all([
      this.prisma.devProceso.findMany({
        orderBy: { codigo: 'asc' },
        select: {
          id: true,
          codigo: true,
          nombre: true,
          DevProcesoComponente: { select: { componenteId: true } },
        },
      }),
      this.prisma.devComponente.findMany({
        orderBy: { codigo: 'asc' },
        select: { id: true, codigo: true, nombre: true, capa: true },
      }),
    ]);
    return {
      procesos: procesos.map(({ DevProcesoComponente, ...p }) => ({
        ...p,
        componentes: DevProcesoComponente.map((pc) => pc.componenteId),
      })),
      componentes,
    };
  }
}
