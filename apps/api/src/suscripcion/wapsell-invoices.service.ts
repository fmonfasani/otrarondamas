import { createHash, randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import * as path from 'node:path';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { recordAudit } from '../auditoria/audit-catalog';
import { photoPath } from '../catalog/product-photos';
import { requirePhotoDir } from '../catalog/product-photos.service';
import { dayInArgentina } from '../customers/open-debts';
import { sniffChatFile } from '../messaging/chat-files';
import { CompanyScopedPrismaService } from '../prisma/company-scoped-prisma.service';

export const INVOICE_MAX_BYTES = 10 * 1024 * 1024;

export type InvoiceInput = { numero: string; fecha: string; monto: string };

/** «c 1-12» → «C 1-12»: the same number typed twice is the same invoice. */
export const invoiceNumber = (typed: string) => typed.trim().replace(/\s+/g, ' ').toUpperCase();

/** A real day, not in the future; null otherwise. */
export function invoiceDay(typed: string, today: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(typed) || typed > today) return null;
  const day = new Date(`${typed}T00:00:00.000Z`);
  return !Number.isNaN(day.getTime()) && day.toISOString().slice(0, 10) === typed ? day : null;
}

const view = (row: { id: string; numero: string; fecha: Date; monto: Prisma.Decimal }) => ({
  id: row.id,
  numero: row.numero,
  fecha: row.fecha.toISOString().slice(0, 10),
  monto: row.monto.toNumber(),
});
const VIEW = { id: true, numero: true, fecha: true, monto: true } as const;

/**
 * OR-B4-086 — the invoices Wapsell makes to a Business for its plan. Wapsell makes them in ARCA and
 * uploads the PDF; the Owner sees and downloads them in «Tu plan». The files go to the volume of the
 * supplier documents, under `facturas-wapsell/`, and are only served through these checks.
 */
@Injectable()
export class WapsellInvoicesService {
  constructor(private readonly prismaFactory: CompanyScopedPrismaService) {}

  /** Newest first. */
  async list(businessId: string) {
    const rows = await this.prismaFactory.forCompany(businessId).facturaWapsell.findMany({
      where: { businessId, quitadaAt: null },
      orderBy: [{ fecha: 'desc' }, { createdAt: 'desc' }],
      select: VIEW,
    });
    return rows.map(view);
  }

  async add(
    businessId: string,
    actorUsuarioId: string,
    input: InvoiceInput,
    file: { buffer: Buffer; size: number } | undefined,
  ) {
    if (!file?.buffer?.length) throw new BadRequestException('Elegí el PDF de la factura.');
    if (file.size > INVOICE_MAX_BYTES) {
      throw new BadRequestException('La factura puede pesar hasta 10 MB.');
    }
    if (sniffChatFile(file.buffer)?.mimeType !== 'application/pdf') {
      throw new BadRequestException('La factura tiene que ser un PDF.');
    }
    const fecha = invoiceDay(input.fecha, dayInArgentina(new Date()));
    if (!fecha) throw new BadRequestException('Revisá la fecha de la factura.');
    const monto = new Prisma.Decimal(input.monto);
    if (!monto.isPositive() || monto.isZero()) {
      throw new BadRequestException('Revisá el importe de la factura.');
    }
    const numero = invoiceNumber(input.numero);
    const storageKey = `${businessId}/facturas-wapsell/${randomUUID()}.pdf`;
    const full = photoPath(requirePhotoDir(), storageKey);
    if (!full) throw new NotFoundException('Negocio no encontrado');
    await fs.mkdir(path.dirname(full), { recursive: true });
    await fs.writeFile(full, file.buffer);
    try {
      return await this.prismaFactory.forCompany(businessId).$transaction(async (tx) => {
        const created = await tx.facturaWapsell.create({
          data: {
            businessId,
            numero,
            fecha,
            monto,
            storageKey,
            sizeBytes: file.size,
            hash: createHash('sha256').update(file.buffer).digest('hex'),
          },
          select: VIEW,
        });
        await recordAudit(tx, businessId, actorUsuarioId, {
          accion: 'PLATFORM_FACTURA_SUBIDA',
          entidad: 'FacturaWapsell',
          entidadId: created.id,
          despues: { numero, fecha: input.fecha, monto: monto.toString() },
        });
        return view(created);
      });
    } catch (error) {
      await fs.rm(full, { force: true });
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException(`La factura ${numero} ya está subida.`);
      }
      throw error;
    }
  }

  /** Uploaded by mistake: the Business stops seeing it, and its number can be uploaded again. */
  async remove(businessId: string, actorUsuarioId: string, id: string) {
    await this.prismaFactory.forCompany(businessId).$transaction(async (tx) => {
      const invoice = await tx.facturaWapsell.findFirst({
        where: { id, businessId, quitadaAt: null },
        select: { numero: true },
      });
      if (!invoice) throw new NotFoundException('Factura no encontrada');
      await tx.facturaWapsell.updateMany({
        where: { id, businessId, quitadaAt: null },
        data: { quitadaAt: new Date() },
      });
      await recordAudit(tx, businessId, actorUsuarioId, {
        accion: 'PLATFORM_FACTURA_QUITADA',
        entidad: 'FacturaWapsell',
        entidadId: id,
        antes: { numero: invoice.numero },
      });
    });
    return { id };
  }

  /** The PDF of an invoice of this Business. */
  async file(businessId: string, id: string) {
    const invoice = await this.prismaFactory.forCompany(businessId).facturaWapsell.findFirst({
      where: { id, businessId, quitadaAt: null },
      select: { storageKey: true, numero: true },
    });
    const full = invoice ? photoPath(requirePhotoDir(), invoice.storageKey) : null;
    if (!invoice || !full) throw new NotFoundException('Factura no encontrada');
    return {
      path: full,
      name: `factura-wapsell-${invoice.numero.replace(/[^A-Z0-9]+/g, '-')}.pdf`,
    };
  }
}
