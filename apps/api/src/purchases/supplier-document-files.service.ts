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
import { CompanyScopedPrismaService } from '../prisma/company-scoped-prisma.service';
import { recordAudit } from '../auditoria/audit-catalog';
import { sniffChatFile } from '../messaging/chat-files';
import { photoPath } from '../catalog/product-photos';
import { requirePhotoDir } from '../catalog/product-photos.service';
import { documentLabel } from './supplier-documents';

/** Sheets per document: an invoice of several pages, each one photographed. */
export const MAX_SHEETS = 5;
/** Per sheet; a PDF sent by mail is usually far below this. */
export const SHEET_MAX_BYTES = 10 * 1024 * 1024;

const FILE_VIEW = {
  id: true,
  orden: true,
  mimeType: true,
  sizeBytes: true,
  createdAt: true,
} as const;

/** A photo (JPG, PNG, WebP) or a PDF, read from its first bytes, never from what the browser says. */
export function sniffSheet(buffer: Buffer): { mimeType: string; ext: string } | null {
  const kind = sniffChatFile(buffer);
  if (!kind) return null;
  return kind.type === 'IMAGE' || kind.mimeType === 'application/pdf'
    ? { mimeType: kind.mimeType, ext: kind.ext }
    : null;
}

/**
 * D-DOC-12: the photo of a supplier document, kept as its attachment, private to the Business.
 * The files go to the same volume as product photos (no new volume), under `documentos/`, named by
 * the Business and a random id; the rows go through the Business's scoped client, so another
 * Business's document is simply not found. The same file again tells which document has it
 * (D-DOC-13), without refusing it: two documents can share a sheet (a delivery note stapled to
 * its invoice).
 */
@Injectable()
export class SupplierDocumentFilesService {
  constructor(private readonly prismaFactory: CompanyScopedPrismaService) {}

  private async documentOf(companyId: string, supplierId: string, documentId: string) {
    const db = this.prismaFactory.forCompany(companyId);
    const doc = await db.documentoProveedor.findFirst({
      where: { id: documentId, proveedorId: supplierId },
      select: { id: true, tipo: true, letra: true, puntoVenta: true, numero: true },
    });
    if (!doc) throw new NotFoundException('Documento no encontrado');
    return { db, doc };
  }

  async list(companyId: string, supplierId: string, documentId: string) {
    const { db } = await this.documentOf(companyId, supplierId, documentId);
    return db.documentoProveedorAdjunto.findMany({
      where: { documentoId: documentId },
      orderBy: { orden: 'asc' },
      select: FILE_VIEW,
    });
  }

  /** Adds a sheet at the end; the 6th is refused. */
  async add(
    companyId: string,
    userId: string,
    supplierId: string,
    documentId: string,
    file: { buffer: Buffer; size: number } | undefined,
  ) {
    if (!file?.buffer?.length) throw new BadRequestException('Elegí la foto del documento.');
    if (file.size > SHEET_MAX_BYTES) {
      throw new BadRequestException('Cada hoja puede pesar hasta 10 MB.');
    }
    const kind = sniffSheet(file.buffer);
    if (!kind)
      throw new BadRequestException('Solo se pueden subir fotos JPG, PNG o WebP, o un PDF.');
    const dir = requirePhotoDir();
    const { db, doc } = await this.documentOf(companyId, supplierId, documentId);
    const hash = createHash('sha256').update(file.buffer).digest('hex');
    const same = await db.documentoProveedorAdjunto.findFirst({
      where: { hash, documentoId: { not: documentId } },
      select: {
        DocumentoProveedor: { select: { tipo: true, letra: true, puntoVenta: true, numero: true } },
      },
    });

    const storageKey = `${companyId}/documentos/${randomUUID()}.${kind.ext}`;
    const full = photoPath(dir, storageKey) as string;
    await fs.mkdir(path.dirname(full), { recursive: true });
    await fs.writeFile(full, file.buffer);
    try {
      const sheet = await db.$transaction(
        async (tx) => {
          const sheets = await tx.documentoProveedorAdjunto.findMany({
            where: { documentoId: documentId },
            orderBy: { orden: 'desc' },
            select: { orden: true },
          });
          if (sheets.length >= MAX_SHEETS) {
            throw new BadRequestException(`Cada documento lleva hasta ${MAX_SHEETS} hojas.`);
          }
          const created = await tx.documentoProveedorAdjunto.create({
            data: {
              businessId: companyId,
              documentoId: documentId,
              orden: (sheets[0]?.orden ?? -1) + 1,
              storageKey,
              mimeType: kind.mimeType,
              sizeBytes: file.size,
              hash,
            },
            select: FILE_VIEW,
          });
          await recordAudit(tx, companyId, userId, {
            accion: 'DOCUMENTO_PROVEEDOR_ADJUNTO',
            entidad: 'DocumentoProveedor',
            entidadId: documentId,
            despues: { documento: documentLabel(doc), hojas: sheets.length + 1 },
          });
          return created;
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );
      return { ...sheet, repetidaEn: same ? documentLabel(same.DocumentoProveedor) : null };
    } catch (error) {
      await fs.rm(full, { force: true });
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034') {
        throw new ConflictException('Se estaban subiendo otras hojas a la vez. Probá de nuevo.');
      }
      throw error;
    }
  }

  /** The stored file of a sheet, for the panel only. */
  async file(companyId: string, supplierId: string, documentId: string, sheetId: string) {
    const { db } = await this.documentOf(companyId, supplierId, documentId);
    const sheet = await db.documentoProveedorAdjunto.findFirst({
      where: { id: sheetId, documentoId: documentId },
      select: { storageKey: true, mimeType: true },
    });
    const full = sheet ? photoPath(requirePhotoDir(), sheet.storageKey) : null;
    if (!sheet || !full) throw new NotFoundException('Hoja no encontrada');
    return { path: full, mimeType: sheet.mimeType };
  }
}
