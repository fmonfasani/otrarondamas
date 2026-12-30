import { promises as fs } from 'node:fs';
import * as path from 'node:path';
import { ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { photoPath, photoStorageDir } from '../catalog/product-photos';
import { EmailService } from '../email/email.service';
import { ExplorerService } from '../explorer/explorer.service';
import { isServableChatFile } from '../messaging/chat-files';
import { publicName } from '../orders/order-ratings.service';
import { PrismaService } from '../prisma/prisma.service';
import { fileOf, shownCopy, type ReportCopy } from './report-copy';
import { liftedEmail, suspendedEmail } from './report-emails';
import {
  REASONS,
  reportsAbout,
  subjectOf,
  suspensionReason,
  type Reason,
  type ReportTarget,
  type Subject,
} from './report-rules';

/** What the screen shows: to review, suspended now, and already closed. */
export const TABS = {
  abiertos: { estados: ['ABIERTO'], orderBy: { createdAt: 'asc' }, take: 200 },
  suspendidos: { estados: ['SUSPENDIDO'], orderBy: { resueltoAt: 'desc' }, take: 200 },
  cerrados: { estados: ['DESCARTADO', 'RESTITUIDO'], orderBy: { resueltoAt: 'desc' }, take: 100 },
} as const satisfies Record<
  string,
  { estados: string[]; orderBy: Prisma.ReporteOrderByWithRelationInput; take: number }
>;
export type Tab = keyof typeof TABS;

const REPORT = {
  id: true,
  tipo: true,
  comercioId: true,
  productoId: true,
  creadorId: true,
  reportadoId: true,
  opinionId: true,
  motivo: true,
  detalle: true,
  contenido: true,
  estado: true,
  resolucion: true,
  resueltoAt: true,
  createdAt: true,
  Empresa: { select: { nombre: true, slug: true, suspendidaAt: true, suspensionMotivo: true } },
  Producto: { select: { nombre: true, suspendidoAt: true, suspensionMotivo: true } },
  Creador: {
    select: { NetworkProfile: { select: { alias: true, estado: true, suspensionMotivo: true } } },
  },
  Comprador: { select: { nombre: true, email: true } },
  Cliente: { select: { nombre: true, email: true } },
  Reportado: {
    select: {
      nombre: true,
      email: true,
      compradorId: true,
      suspendidoAt: true,
      suspensionMotivo: true,
      Comprador: { select: { email: true, suspendidoAt: true, suspensionMotivo: true } },
    },
  },
  Opinion: {
    select: {
      suspendidoAt: true,
      suspensionMotivo: true,
      Cliente: {
        select: { nombre: true, email: true, Comprador: { select: { email: true } } },
      },
    },
  },
  Usuario: { select: { nombre: true, email: true, Empresa: { select: { nombre: true } } } },
  ResueltoPor: { select: { nombre: true } },
} satisfies Prisma.ReporteSelect;
type Row = Prisma.ReporteGetPayload<{ select: typeof REPORT }>;

/** Who reported, for Wapsell alone. Null when they deleted their account. */
function reporterOf(row: Row) {
  if (row.Comprador) return { como: 'COMPRADOR' as const, ...row.Comprador };
  if (row.Cliente) return { como: 'CLIENTE' as const, ...row.Cliente };
  if (!row.Usuario) return null;
  const { nombre, email, Empresa } = row.Usuario;
  return { como: 'EQUIPO' as const, nombre, email, negocio: Empresa.nombre };
}

/** The reported subject as it is today: its name, where it is seen and whether it is suspended. */
function subjectToday(row: Row) {
  const { sobre } = subjectOf(row);
  if (sobre === 'CREADOR') {
    const profile = row.Creador?.NetworkProfile;
    const alias = profile && profile.estado !== 'ANONIMIZADO' ? profile.alias : null;
    return {
      sobre,
      nombre: alias ? `@${alias}` : 'Cuenta eliminada',
      tienda: null,
      enlace: alias && `/@/${alias}`,
      suspendido: profile?.estado === 'SUSPENDIDO',
      motivo: profile?.suspensionMotivo ?? null,
    };
  }
  if (row.Reportado) {
    const { nombre, Comprador } = row.Reportado;
    const suspended = Comprador?.suspendidoAt ? Comprador : row.Reportado;
    return {
      sobre,
      nombre,
      tienda: null,
      enlace: null,
      suspendido: suspended.suspendidoAt !== null,
      motivo: suspended.suspensionMotivo,
    };
  }
  const store = row.Empresa as NonNullable<Row['Empresa']>;
  const page = `/tienda/${store.slug}`;
  if (row.Opinion) {
    return {
      sobre,
      nombre: publicName(row.Opinion.Cliente.nombre),
      tienda: store.nombre,
      enlace: `${page}?seccion=opiniones`,
      suspendido: row.Opinion.suspendidoAt !== null,
      motivo: row.Opinion.suspensionMotivo,
    };
  }
  if (sobre === 'TIENDA' || !row.Producto) {
    return {
      sobre,
      nombre: store.nombre,
      tienda: null,
      enlace: page,
      suspendido: store.suspendidaAt !== null,
      motivo: store.suspensionMotivo,
    };
  }
  return {
    sobre,
    nombre: row.Producto.nombre,
    tienda: store.nombre,
    enlace: `${page}/producto/${row.productoId}`,
    suspendido: row.Producto.suspendidoAt !== null,
    motivo: row.Producto.suspensionMotivo,
  };
}

const reportShown = (row: Row) => ({
  id: row.id,
  tipo: row.tipo,
  motivo: REASONS[row.motivo as Reason] ?? row.motivo,
  detalle: row.detalle,
  fecha: row.createdAt.toISOString(),
  quien: reporterOf(row),
  contenido: shownCopy(row.contenido as unknown as ReportCopy),
  estado: row.estado,
  resolucion: row.resolucion,
  resueltoAt: row.resueltoAt?.toISOString() ?? null,
  resueltoPor: row.ResueltoPor?.nombre ?? null,
});

export type Case = ReturnType<typeof subjectToday> & {
  clave: string;
  reportes: Array<ReturnType<typeof reportShown>>;
};

const gone = () => new NotFoundException('Ese reporte no existe.');
const already = () => new ConflictException('Ese reporte ya se resolvió. Actualizá la página.');

/**
 * OR-B4-065 — Wapsell's side of the reports: what was reported, together when it is about the same
 * store, product, creator, customer or comment, and the two answers, suspend or dismiss (and lifting a suspension).
 * The reported one reads the reason and never who reported: a business's audit trail and the
 * emails carry no name and no text of the reports. Platform-wide (system client, ADR-DAT-019
 * allowlist), only behind PlatformAdminGuard.
 */
@Injectable()
export class ModerationService {
  private readonly logger = new Logger(ModerationService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly email: EmailService,
    private readonly explorer: ExplorerService,
  ) {}

  async cases(tab: Tab): Promise<{ pendientes: number; casos: Case[] }> {
    const { estados, orderBy, take } = TABS[tab];
    const [pendientes, rows] = await Promise.all([
      this.prisma.reporte.count({ where: { estado: 'ABIERTO' } }),
      this.prisma.reporte.findMany({
        where: { estado: { in: [...estados] } },
        orderBy,
        take,
        select: REPORT,
      }),
    ]);
    const cases = new Map<string, Case>();
    for (const row of rows) {
      const { sobre, id } = subjectOf(row);
      const clave = `${sobre}:${id}`;
      const known = cases.get(clave);
      if (known) known.reportes.push(reportShown(row));
      else cases.set(clave, { clave, ...subjectToday(row), reportes: [reportShown(row)] });
    }
    return { pendientes, casos: [...cases.values()] };
  }

  /** Suspends what the report is about, and answers with it every open report about the same. */
  async suspend(adminId: string, reportId: string, reason: string, now = new Date()) {
    const why = suspensionReason(reason);
    const report = await this.prisma.reporte.findUnique({
      where: { id: reportId },
      select: REPORT,
    });
    if (!report) throw gone();
    if (report.estado !== 'ABIERTO') throw already();
    const subject = subjectOf(report);
    await this.prisma.$transaction(async (tx) => {
      const answered = await tx.reporte.updateMany({
        where: { ...reportsAbout(subject), estado: 'ABIERTO' },
        data: { estado: 'SUSPENDIDO', resolucion: why, resueltoPorId: adminId, resueltoAt: now },
      });
      if (answered.count === 0) throw already();
      await this.setSuspended(tx, subject, { at: now, why });
      await this.record(tx, adminId, report, 'SUSPENDIO', why);
    });
    this.explorer.forget();
    await this.tell(report, (name, store) => suspendedEmail(subject.sobre, name, store, why));
    return { suspendido: true };
  }

  /** Closes these reports without doing anything to what they are about. */
  async dismiss(adminId: string, ids: readonly string[], now = new Date()) {
    const { count } = await this.prisma.reporte.updateMany({
      where: { id: { in: [...ids] }, estado: 'ABIERTO' },
      data: { estado: 'DESCARTADO', resueltoPorId: adminId, resueltoAt: now },
    });
    if (count === 0) throw already();
    return { descartados: count };
  }

  /** Lifts the suspension of what the report is about. */
  async lift(adminId: string, reportId: string, now = new Date()) {
    const report = await this.prisma.reporte.findUnique({
      where: { id: reportId },
      select: REPORT,
    });
    if (!report) throw gone();
    if (report.estado !== 'SUSPENDIDO') throw already();
    const subject = subjectOf(report);
    await this.prisma.$transaction(async (tx) => {
      const lifted = await tx.reporte.updateMany({
        where: { ...reportsAbout(subject), estado: 'SUSPENDIDO' },
        data: { estado: 'RESTITUIDO', resueltoPorId: adminId, resueltoAt: now },
      });
      if (lifted.count === 0) throw already();
      await this.setSuspended(tx, subject, null);
      await this.record(tx, adminId, report, 'LEVANTO_SUSPENSION', null);
    });
    this.explorer.forget();
    await this.tell(report, (name, store) => liftedEmail(subject.sobre, name, store));
    return { suspendido: false };
  }

  /**
   * A suspended product leaves the store and, once lifted, its business publishes it again. A
   * suspended creator comes back with a private profile, which they publish again (BR-PRF-006).
   */
  private async setSuspended(
    tx: Prisma.TransactionClient,
    { sobre, id }: { sobre: Subject; id: string },
    suspension: { at: Date; why: string } | null,
  ) {
    const suspensionMotivo = suspension?.why ?? null;
    const at = suspension?.at ?? null;
    if (sobre === 'TIENDA') {
      await tx.empresa.update({
        where: { id },
        data: { suspendidaAt: at, suspensionMotivo },
      });
    } else if (sobre === 'PRODUCTO') {
      await tx.producto.update({
        where: { id },
        data: {
          suspendidoAt: at,
          suspensionMotivo,
          ...(at ? { publicado: false, destacado: false } : {}),
        },
      });
    } else if (sobre === 'OPINION') {
      // Only the words go: the stars keep counting in the store's average.
      await tx.valoracionPedido.update({
        where: { id },
        data: { suspendidoAt: at, suspensionMotivo },
      });
    } else if (sobre === 'CLIENTE') {
      await this.setCustomerSuspended(tx, id, { suspendidoAt: at, suspensionMotivo });
    } else {
      // The account may have been deleted meanwhile: an anonymous profile stays as it is.
      await tx.networkProfile.updateMany({
        where: { userId: id, estado: { in: ['ACTIVO', 'SUSPENDIDO'] } },
        data: at
          ? { estado: 'SUSPENDIDO', suspensionMotivo }
          : { estado: 'ACTIVO', suspensionMotivo, visibilidad: 'PRIVADO' },
      });
    }
  }

  /**
   * OR-B4-067 — a buyer is suspended once, for the chats of every store; whoever has no Wapsell
   * account, in the store where they are a customer. Lifting it clears both: they may have joined
   * that customer to a new account meanwhile.
   */
  private async setCustomerSuspended(
    tx: Prisma.TransactionClient,
    id: string,
    data: { suspendidoAt: Date | null; suspensionMotivo: string | null },
  ) {
    const { count } = await tx.comprador.updateMany({ where: { id }, data });
    if (count > 0 && data.suspendidoAt) return;
    await tx.cliente.updateMany({ where: { OR: [{ id }, { compradorId: id }] }, data });
  }

  /**
   * The business's own audit trail (its Owner reads it). A person has none, and a business does not
   * hear what became of whom it reported: the report keeps it.
   */
  private async record(
    tx: Prisma.TransactionClient,
    adminId: string,
    report: ReportTarget & { Producto: { nombre: string } | null },
    action: 'SUSPENDIO' | 'LEVANTO_SUSPENSION',
    why: string | null,
  ) {
    if (!report.comercioId || report.tipo === 'PERSONA') return;
    if (report.tipo === 'OPINION') {
      await tx.auditLog.create({
        data: {
          businessId: report.comercioId,
          usuarioId: adminId,
          accion: `PLATFORM_${action}_OPINION`,
          entidadAfectada: 'ValoracionPedido',
          entidadId: report.opinionId,
          valoresPosteriores: { suspendido: action === 'SUSPENDIO' },
          motivo: why,
        },
      });
      return;
    }
    const product = report.tipo === 'PRODUCTO' ? report.Producto : null;
    await tx.auditLog.create({
      data: {
        businessId: report.comercioId,
        usuarioId: adminId,
        accion: `PLATFORM_${action}_${product ? 'PRODUCTO' : 'TIENDA'}`,
        entidadAfectada: product ? 'Producto' : 'Empresa',
        entidadId: product ? report.productoId : report.comercioId,
        valoresPosteriores: {
          suspendido: action === 'SUSPENDIO',
          ...(product ? { nombre: product.nombre } : {}),
        },
        motivo: why,
      },
    });
  }

  /** The store's Owners, or the person, hear it by email. A failed email changes nothing. */
  private async tell(
    report: Row,
    write: (name: string, store: string | null) => { subject: string; html: string },
  ) {
    const { nombre, tienda } = subjectToday(report);
    const mail = write(nombre, tienda);
    for (const email of await this.toTell(report)) {
      try {
        await this.email.send(email, mail.subject, mail.html);
      } catch (error) {
        this.logger.warn(`moderation email failed: ${(error as Error).message}`);
      }
    }
  }

  private async toTell(report: Row): Promise<string[]> {
    const person = report.Reportado ?? report.Opinion?.Cliente;
    if (person) {
      const { email, Comprador } = person;
      return [Comprador?.email ?? email ?? ''].filter(Boolean);
    }
    const people = await this.prisma.user.findMany({
      where: report.creadorId
        ? { id: report.creadorId, NetworkProfile: { estado: { not: 'ANONIMIZADO' } } }
        : {
            Membership: {
              some: { businessId: report.comercioId as string, role: 'OWNER', status: 'ACTIVE' },
            },
          },
      select: { email: true },
    });
    return people.map(({ email }) => email);
  }

  /** A file named in a report's copy, while the store or the person keeps it. */
  async file(reportId: string, fileId: string) {
    const report = await this.prisma.reporte.findUnique({
      where: { id: reportId },
      select: { contenido: true, comercioId: true },
    });
    const wanted = report && fileOf(report.contenido as unknown as ReportCopy, fileId);
    const found =
      wanted?.en === 'CHAT'
        ? await this.chatFile(report?.comercioId as string, wanted.attachmentId)
        : wanted && this.photoFile(wanted);
    if (!found) throw new NotFoundException('Ese archivo ya no está.');
    try {
      await fs.access(found.path);
    } catch {
      throw new NotFoundException('Ese archivo ya no está.');
    }
    return found;
  }

  private photoFile({ storageKey, mimeType }: { storageKey: string; mimeType: string }) {
    const dir = photoStorageDir();
    const full = dir && photoPath(dir, storageKey);
    return full ? { path: full, filename: path.basename(full), mimeType } : null;
  }

  private async chatFile(businessId: string, id: string) {
    const dir = process.env.MESSAGING_STORAGE_DIR;
    const attachment = await this.prisma.attachment.findFirst({
      where: { id, businessId, deletedAt: null },
      select: { storageKey: true, filename: true, mimeType: true },
    });
    const full =
      dir && attachment && isServableChatFile(attachment.mimeType)
        ? photoPath(dir, attachment.storageKey)
        : null;
    return full && attachment
      ? { path: full, filename: attachment.filename, mimeType: attachment.mimeType }
      : null;
  }
}
