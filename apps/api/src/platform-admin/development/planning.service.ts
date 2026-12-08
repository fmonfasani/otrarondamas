import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

const pad = (n: number) => String(n).padStart(3, '0');
const CLOSED_TICKET = ['RESUELTO', 'CERRADO', 'RECHAZADO'];
const DONE_PROJECT = ['FINALIZADO', 'CANCELADO'];
const ENTIDADES = [
  'Ticket',
  'Proyecto',
  'Ciclo',
  'Programa',
  'Decision',
  'Riesgo',
  'Dependencia',
  'Proceso',
  'Componente',
];

export interface CalendarItem {
  fecha: Date;
  tipo: 'HITO' | 'PROYECTO_OBJETIVO' | 'TICKET_OBJETIVO' | 'ACTIVIDAD' | 'CICLO_CIERRE';
  titulo: string;
  ref: { tipo: 'PROYECTO' | 'TICKET' | 'CICLO'; id: string };
  cumplido: boolean;
}

/**
 * GESTION-DESARROLLO-SPEC v0.1, corte 5 — the planning views (Gantt, calendar, timeline, workload).
 * No tables of their own: every view reads the stored projects, milestones, tickets, activities,
 * cycles and history, so they never disagree with each other.
 */
@Injectable()
export class PlanningService {
  constructor(private readonly prisma: PrismaService) {}

  /** Projects with their dates and milestones, and the cycles, for the Gantt. */
  async gantt(opts: { incluirCerrados?: boolean } = {}) {
    const [proyectos, ciclos] = await Promise.all([
      this.prisma.devProyecto.findMany({
        where: opts.incluirCerrados ? {} : { estado: { notIn: DONE_PROJECT } },
        orderBy: [{ inicio: { sort: 'asc', nulls: 'last' } }, { numero: 'asc' }],
        take: 200,
        include: {
          DevHito: { select: { id: true, nombre: true, fechaPrevista: true, fechaReal: true } },
          DevPrograma: { select: { codigo: true } },
        },
      }),
      this.prisma.devCiclo.findMany({
        where: { estado: { not: 'ARCHIVADO' } },
        orderBy: { numero: 'asc' },
        select: {
          id: true,
          numero: true,
          nombre: true,
          estado: true,
          inicio: true,
          cierrePrevisto: true,
          cierreReal: true,
        },
      }),
    ]);
    return {
      ciclos,
      proyectos: proyectos.map(({ DevHito, DevPrograma, ...p }) => ({
        id: p.id,
        codigo: `PRY-${pad(p.numero)}`,
        nombre: p.nombre,
        estado: p.estado,
        avance: p.avance,
        programa: DevPrograma?.codigo ?? null,
        inicio: p.inicio,
        fin: p.finReal ?? p.fechaObjetivo,
        finReal: p.finReal,
        hitos: DevHito,
      })),
    };
  }

  /** Every dated commitment that falls in one month (YYYY-MM), for the calendar. */
  async calendario(mes: string) {
    const match = /^(\d{4})-(\d{2})$/.exec(mes);
    if (!match || Number(match[2]) < 1 || Number(match[2]) > 12) {
      throw new BadRequestException('El mes va como AAAA-MM');
    }
    const desde = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, 1));
    const hasta = new Date(Date.UTC(Number(match[1]), Number(match[2]), 1));
    const inMonth = { gte: desde, lt: hasta };
    const [hitos, proyectos, tickets, actividades, ciclos] = await Promise.all([
      this.prisma.devHito.findMany({
        where: { OR: [{ fechaPrevista: inMonth }, { fechaReal: inMonth }] },
        include: { DevProyecto: { select: { id: true, numero: true } } },
      }),
      this.prisma.devProyecto.findMany({
        where: { fechaObjetivo: inMonth },
        select: { id: true, numero: true, nombre: true, estado: true, fechaObjetivo: true },
      }),
      this.prisma.devTicket.findMany({
        where: { fechaObjetivo: inMonth },
        select: { id: true, numero: true, titulo: true, estado: true, fechaObjetivo: true },
      }),
      this.prisma.devTicketActividad.findMany({
        where: { vence: inMonth },
        select: {
          id: true,
          titulo: true,
          estado: true,
          vence: true,
          ticketId: true,
          DevTicket: { select: { numero: true } },
        },
      }),
      this.prisma.devCiclo.findMany({
        where: { OR: [{ cierrePrevisto: inMonth }, { cierreReal: inMonth }] },
        select: { id: true, numero: true, nombre: true, cierrePrevisto: true, cierreReal: true },
      }),
    ]);
    const items: CalendarItem[] = [
      ...hitos.map((h) => ({
        fecha: (h.fechaReal ?? h.fechaPrevista) as Date,
        tipo: 'HITO' as const,
        titulo: `PRY-${pad(h.DevProyecto.numero)} · ${h.nombre}`,
        ref: { tipo: 'PROYECTO' as const, id: h.DevProyecto.id },
        cumplido: Boolean(h.fechaReal),
      })),
      ...proyectos.map((p) => ({
        fecha: p.fechaObjetivo as Date,
        tipo: 'PROYECTO_OBJETIVO' as const,
        titulo: `PRY-${pad(p.numero)} · ${p.nombre}`,
        ref: { tipo: 'PROYECTO' as const, id: p.id },
        cumplido: p.estado === 'FINALIZADO',
      })),
      ...tickets.map((t) => ({
        fecha: t.fechaObjetivo as Date,
        tipo: 'TICKET_OBJETIVO' as const,
        titulo: `TCK-${pad(t.numero)} · ${t.titulo}`,
        ref: { tipo: 'TICKET' as const, id: t.id },
        cumplido: CLOSED_TICKET.includes(t.estado),
      })),
      ...actividades.map((a) => ({
        fecha: a.vence as Date,
        tipo: 'ACTIVIDAD' as const,
        titulo: `TCK-${pad(a.DevTicket.numero)} · ${a.titulo}`,
        ref: { tipo: 'TICKET' as const, id: a.ticketId },
        cumplido: a.estado === 'HECHA' || a.estado === 'DESCARTADA',
      })),
      ...ciclos.map((c) => ({
        fecha: (c.cierreReal ?? c.cierrePrevisto) as Date,
        tipo: 'CICLO_CIERRE' as const,
        titulo: `Cierre del Ciclo ${c.numero} · ${c.nombre}`,
        ref: { tipo: 'CICLO' as const, id: c.id },
        cumplido: Boolean(c.cierreReal),
      })),
    ];
    return { mes, items: items.sort((a, b) => a.fecha.getTime() - b.fecha.getTime()) };
  }

  /** The append-only history, newest first, as one timeline across every element. */
  async timeline(entidad?: string, take = 150) {
    if (entidad && !ENTIDADES.includes(entidad))
      throw new BadRequestException('Entidad desconocida');
    return this.prisma.devEvento.findMany({
      where: entidad ? { entidad } : {},
      orderBy: { createdAt: 'desc' },
      take: Math.min(Math.max(take, 1), 300),
      select: {
        id: true,
        entidad: true,
        entidadId: true,
        accion: true,
        antes: true,
        despues: true,
        motivo: true,
        autorNombre: true,
        createdAt: true,
      },
    });
  }

  /**
   * Open work per person (spec §7 H): tickets, projects and activities still open, by the
   * «responsable» they carry. «Sin asignar» collects what has nobody.
   */
  async carga() {
    const [tickets, proyectos, actividades] = await Promise.all([
      this.prisma.devTicket.groupBy({
        by: ['responsable'],
        where: { estado: { notIn: CLOSED_TICKET } },
        _count: { _all: true },
      }),
      this.prisma.devProyecto.groupBy({
        by: ['responsable'],
        where: { estado: { notIn: DONE_PROJECT } },
        _count: { _all: true },
      }),
      this.prisma.devTicketActividad.groupBy({
        by: ['responsable'],
        where: { estado: { in: ['PENDIENTE', 'EN_CURSO', 'BLOQUEADA'] } },
        _count: { _all: true },
      }),
    ]);
    const vencidos = await this.prisma.devTicket.groupBy({
      by: ['responsable'],
      where: { estado: { notIn: CLOSED_TICKET }, fechaObjetivo: { lt: new Date() } },
      _count: { _all: true },
    });
    const people = new Map<
      string,
      {
        responsable: string;
        tickets: number;
        vencidos: number;
        proyectos: number;
        actividades: number;
      }
    >();
    const row = (name: string | null) => {
      const key = name?.trim() || 'Sin asignar';
      let person = people.get(key);
      if (!person) {
        person = { responsable: key, tickets: 0, vencidos: 0, proyectos: 0, actividades: 0 };
        people.set(key, person);
      }
      return person;
    };
    for (const t of tickets) row(t.responsable).tickets += t._count._all;
    for (const v of vencidos) row(v.responsable).vencidos += v._count._all;
    for (const p of proyectos) row(p.responsable).proyectos += p._count._all;
    for (const a of actividades) row(a.responsable).actividades += a._count._all;
    return [...people.values()].sort(
      (a, b) => b.tickets + b.proyectos + b.actividades - (a.tickets + a.proyectos + a.actividades),
    );
  }
}
