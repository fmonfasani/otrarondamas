import { createHash, randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import * as path from 'node:path';
import {
  BadRequestException,
  ConflictException,
  HttpException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, type EstadoBandejaDocumento } from '@prisma/client';
import { CompanyScopedPrismaService } from '../prisma/company-scoped-prisma.service';
import { photoPath } from '../catalog/product-photos';
import { requirePhotoDir } from '../catalog/product-photos.service';
import type { AiFile, AiFileType } from '../ai/ai-provider';
import { DocumentLoadingService, type CostRule } from './document-loading.service';
import { DocumentReadingService } from './document-reading.service';
import { sniffSheet } from './supplier-document-files.service';
import {
  STALE_READING_MS,
  exceptionsOf,
  type InboxSheet,
  type StoredReading,
} from './supplier-document-inbox';

/** What the tray still holds: loaded and discarded documents leave it. */
const OPEN: EstadoBandejaDocumento[] = ['LEYENDO', 'POR_REVISAR', 'FALLO', 'EN_ESPERA'];

const ROW = {
  id: true,
  estado: true,
  hojas: true,
  lectura: true,
  motivo: true,
  documentoId: true,
  createdAt: true,
  updatedAt: true,
  Usuario: { select: { nombre: true } },
} as const;

type Row = Prisma.BandejaDocumentoGetPayload<{ select: typeof ROW }>;

/** The tray reads in the background: long, dense invoices can take more than a minute. */
export const BACKGROUND_READING_MS = 120_000;

const CUT = 'La lectura se cortó antes de terminar: tocá «Leer de nuevo».';

/** The reason a reading failed, as the person can act on it; never an internal error. */
export function readingFailure(error: unknown): string {
  if (error instanceof HttpException) {
    const body = error.getResponse();
    const message = typeof body === 'string' ? body : (body as { message?: unknown }).message;
    if (typeof message === 'string' && message.trim()) return message.trim().slice(0, 300);
  }
  return 'No se pudo leer: probá de nuevo en un rato.';
}

/** A reading «Leyendo» for too long was cut (the API restarted): it shows as failed. */
function stateOf(row: Pick<Row, 'estado' | 'updatedAt' | 'motivo'>, now = Date.now()) {
  if (row.estado === 'LEYENDO' && now - row.updatedAt.getTime() > STALE_READING_MS) {
    return { estado: 'FALLO' as const, motivo: CUT };
  }
  return { estado: row.estado, motivo: row.motivo };
}

/** What the tray shows of the reading: supplier, number and total, without the lines. */
function summaryOf(reading: StoredReading | null) {
  if (!reading) return null;
  const header = (reading.encabezado ?? {}) as Record<string, unknown>;
  return {
    proveedor: reading.proveedor?.nombre ?? (header.nombreEmisor as string | null) ?? null,
    tipo: (header.tipo as string | null) ?? null,
    letra: (header.letra as string | null) ?? null,
    puntoVenta: (header.puntoVenta as number | null) ?? null,
    numero: (header.numero as number | null) ?? null,
    total: reading.total ?? null,
    renglones: reading.renglones?.length ?? 0,
  };
}

/**
 * Plan v2 stage G: the «Por revisar» tray. The photos are saved at once and the person goes back
 * to the counter; the AI reads and matches them in the background, and a failure keeps its reason
 * without losing the photos. Each document then shows only what does not close (revisión por
 * excepción). A document can also wait on hold, without stock or debt, until someone decides.
 * The files share the attachments' folder, so a loaded document keeps them as its own.
 */
@Injectable()
export class SupplierDocumentInboxService {
  private readonly logger = new Logger(SupplierDocumentInboxService.name);

  constructor(
    private readonly prismaFactory: CompanyScopedPrismaService,
    private readonly reading: DocumentReadingService,
    private readonly loading: DocumentLoadingService,
  ) {}

  private view(row: Row, rule: CostRule, withReading = false) {
    const reading = (row.lectura as StoredReading | null) ?? null;
    const { estado, motivo } = stateOf(row);
    return {
      id: row.id,
      estado,
      motivo,
      hojas: ((row.hojas as InboxSheet[] | null) ?? []).length,
      subidoPor: row.Usuario?.nombre ?? null,
      creadoEn: row.createdAt,
      documentoId: row.documentoId,
      resumen: summaryOf(reading),
      excepciones:
        estado === 'POR_REVISAR' || estado === 'EN_ESPERA' ? exceptionsOf(reading, rule) : [],
      ...(withReading ? { lectura: row.lectura } : {}),
    };
  }

  private async find(companyId: string, id: string) {
    const db = this.prismaFactory.forCompany(companyId);
    const row = await db.bandejaDocumento.findFirst({ where: { id }, select: ROW });
    if (!row) throw new NotFoundException('Documento no encontrado en «Por revisar».');
    return { db, row };
  }

  /** The photos are kept, then read in the background: the answer does not wait for the AI. */
  async add(companyId: string, userId: string, uploads: Express.Multer.File[] | undefined) {
    const files = DocumentReadingService.filesOf(uploads);
    const dir = requirePhotoDir();
    const sheets: InboxSheet[] = [];
    const written: string[] = [];
    try {
      for (const file of files) {
        const ext = sniffSheet(file.data)?.ext ?? 'bin';
        const storageKey = `${companyId}/documentos/${randomUUID()}.${ext}`;
        const full = photoPath(dir, storageKey) as string;
        await fs.mkdir(path.dirname(full), { recursive: true });
        await fs.writeFile(full, file.data);
        written.push(full);
        sheets.push({
          storageKey,
          mimeType: file.mimeType,
          sizeBytes: file.data.length,
          hash: createHash('sha256').update(file.data).digest('hex'),
        });
      }
      const db = this.prismaFactory.forCompany(companyId);
      const row = await db.bandejaDocumento.create({
        data: { businessId: companyId, usuarioId: userId, hojas: sheets },
        select: ROW,
      });
      this.readLater(companyId, userId, row.id, files);
      return this.view(row, await this.loading.costRule(db));
    } catch (error) {
      await Promise.all(written.map((full) => fs.rm(full, { force: true })));
      throw error;
    }
  }

  /** Fire and forget: the reading's own failure is kept on the document. */
  private readLater(companyId: string, userId: string, id: string, files: AiFile[]) {
    void this.readNow(companyId, userId, id, files).catch((error) =>
      this.logger.warn(
        JSON.stringify({
          event: 'compras.bandeja.lectura.failed',
          bandejaId: id,
          error: error instanceof Error ? error.message.slice(0, 200) : 'desconocido',
        }),
      ),
    );
  }

  private async readNow(companyId: string, userId: string, id: string, files: AiFile[]) {
    const db = this.prismaFactory.forCompany(companyId);
    try {
      // Nobody waits for it: it gets the time a long invoice needs, not the 20 s of the screen.
      const reading = await this.reading.readFiles(
        companyId,
        userId,
        null,
        files,
        BACKGROUND_READING_MS,
      );
      // Through JSON, as it is stored: decimals become strings.
      const lectura = JSON.parse(JSON.stringify(reading)) as Prisma.InputJsonValue;
      await db.bandejaDocumento.updateMany({
        where: { id, estado: 'LEYENDO' },
        data: { estado: 'POR_REVISAR', lectura, motivo: null },
      });
    } catch (error) {
      await db.bandejaDocumento.updateMany({
        where: { id, estado: 'LEYENDO' },
        data: { estado: 'FALLO', motivo: readingFailure(error) },
      });
    }
  }

  async list(companyId: string) {
    const db = this.prismaFactory.forCompany(companyId);
    const rows = await db.bandejaDocumento.findMany({
      where: { estado: { in: OPEN } },
      orderBy: { createdAt: 'desc' },
      take: 50,
      select: ROW,
    });
    const rule = await this.loading.costRule(db);
    return rows.map((row) => this.view(row, rule));
  }

  /** One document with all it read, to review it in the load. */
  async get(companyId: string, id: string) {
    const { db, row } = await this.find(companyId, id);
    return this.view(row, await this.loading.costRule(db), true);
  }

  /** A failed (or cut) reading, read again from the photos kept. */
  async retry(companyId: string, userId: string, id: string) {
    const { db, row } = await this.find(companyId, id);
    if (stateOf(row).estado !== 'FALLO') {
      throw new ConflictException('Solo se vuelve a leer un documento cuya lectura falló.');
    }
    const dir = requirePhotoDir();
    const files: AiFile[] = [];
    for (const sheet of (row.hojas as InboxSheet[] | null) ?? []) {
      const full = photoPath(dir, sheet.storageKey);
      if (!full) throw new NotFoundException('No se encontró la foto del documento.');
      files.push({ mimeType: sheet.mimeType as AiFileType, data: await fs.readFile(full) });
    }
    const updated = await db.bandejaDocumento.update({
      where: { id },
      data: { estado: 'LEYENDO', motivo: null },
      select: ROW,
    });
    this.readLater(companyId, userId, id, files);
    return this.view(updated, await this.loading.costRule(db));
  }

  /** On hold: no stock and no debt until someone decides (a third party's invoice, say). */
  async hold(companyId: string, id: string, note: string) {
    const text = note.trim();
    if (!text) throw new BadRequestException('Escribí por qué queda en espera.');
    const { db, row } = await this.find(companyId, id);
    if (!['POR_REVISAR', 'FALLO', 'EN_ESPERA'].includes(stateOf(row).estado)) {
      throw new ConflictException('Ese documento no se puede dejar en espera.');
    }
    const updated = await db.bandejaDocumento.update({
      where: { id },
      data: { estado: 'EN_ESPERA', motivo: text.slice(0, 300) },
      select: ROW,
    });
    return this.view(updated, await this.loading.costRule(db));
  }

  /** It leaves the tray; the photos stay stored (nothing is lost by mistake). */
  async discard(companyId: string, id: string) {
    const { db, row } = await this.find(companyId, id);
    if (row.estado === 'CARGADO') {
      throw new ConflictException('Ese documento ya está cargado.');
    }
    await db.bandejaDocumento.update({ where: { id }, data: { estado: 'DESCARTADO' } });
    return { id, estado: 'DESCARTADO' as const };
  }

  /** A sheet's file, for the panel only. */
  async file(companyId: string, id: string, orden: number) {
    const { row } = await this.find(companyId, id);
    const sheet = ((row.hojas as InboxSheet[] | null) ?? [])[orden];
    const full = sheet ? photoPath(requirePhotoDir(), sheet.storageKey) : null;
    if (!sheet || !full) throw new NotFoundException('Hoja no encontrada');
    return { path: full, mimeType: sheet.mimeType };
  }
}
