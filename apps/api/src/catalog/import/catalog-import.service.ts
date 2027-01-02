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
import { CompanyScopedPrismaService } from '../../prisma/company-scoped-prisma.service';
import { productAuditEntry, recordAudit } from '../../auditoria/product-audit';
import { NEW_PRODUCT_FLAGS, nextCatalogFlags } from '../catalog-flags';
import {
  MAX_PHOTOS as MAX_PHOTOS_PER_PRODUCT,
  PHOTO_MAX_BYTES,
  photoPath,
  photoStorageDir,
  sniffPhoto,
} from '../product-photos';
import { requirePhotoDir } from '../product-photos.service';
import {
  type FileCheck,
  type PhotoColumn,
  type PhotoGroup,
  type PhotoRequest,
  MAX_ZIP_FILES,
  PHOTO_COLUMNS,
  PHOTO_ZIP_MAX_BYTES,
  PhotoZipError,
  type ZipPhoto,
  finalOrder,
  photoColumnOf,
  photoSummary,
  planPhotos,
  readPhotoZip,
} from './photo-import';
import { LINKS_DEADLINE_MS, LinkError, MAX_LINKS, downloadLink } from './photo-url';

/** Links downloaded at the same time. */
const LINK_CONCURRENCY = 6;
import {
  type AnalyzedRow,
  type CategoryTree,
  type ProductColumn,
  type ProductChange,
  IMPORT_MAX_BYTES,
  MAX_IMPORT_ROWS,
  IVA_TEXT,
  PRODUCT_COLUMNS,
  analyzeRow,
  cellText,
  columnOf,
  summarize,
} from './product-import';
import { type SheetCells, XlsxError, readXlsx, writeXlsx } from './xlsx';
import { assertCanPublish } from '../../negocio/plan-limits';

type ScopedClient = ReturnType<CompanyScopedPrismaService['forCompany']>;
type ScopedTx = Parameters<Parameters<ScopedClient['$transaction']>[0]>[0];

/** Rows applied per transaction: a failure loses at most one batch, which is retried whole. */
const BATCH = 100;
/** A confirmation that has been running this long without finishing is taken as stopped. */
const STALE_MS = 5 * 60 * 1000;

export type RowResult = {
  fila: number;
  codigo: string;
  resultado: 'CREADO' | 'ACTUALIZADO' | 'SIN_CAMBIOS' | 'ERROR';
  motivo?: string;
};

export type PhotoResult = {
  codigo: string;
  resultado: 'AGREGADAS' | 'REEMPLAZADAS' | 'SIN_CAMBIOS' | 'ERROR';
  fotos: number;
  motivo?: string;
};

/** What the FOTOS sheet and the ZIP asked for, as analysed (`ImportacionCatalogo.fotos`). */
type PhotoPlan = {
  groups: PhotoGroup[];
  sinUsar: string[];
  duplicados: string[];
};

/** The first bytes of an .xlsx and of a .zip (both are ZIP files). */
const XLSX_MAGIC = Buffer.from([0x50, 0x4b, 0x03, 0x04]);
/** An analysed import's photos wait this long for a confirmation; then their files are removed. */
const STAGED_PHOTOS_MS = 24 * 60 * 60 * 1000;
/** A stored photo name: `<uuid>.<ext>`. */
const PHOTO_KEY = /^[0-9a-f-]{36}\.(?:jpg|png|webp)$/;

/** Where the photos of an analysed import wait, inside the photos folder. */
function stagingDir(root: string, companyId: string, importId?: string): string {
  return path.join(root, 'importaciones', companyId, ...(importId ? [importId] : []));
}

/**
 * Bulk load of goods (Owner, 2026-12-10), stage 1: the PRODUCTOS sheet. Analysing stores what each
 * row would do; confirming applies only the valid rows, in batches, exactly as the product form
 * does (same flags, same audit entries). Photos come in stage 2.
 */
@Injectable()
export class CatalogImportService {
  constructor(private readonly prismaFactory: CompanyScopedPrismaService) {}

  /** The template: PRODUCTOS with an example, FOTOS (stage 2) and the business's CATEGORIAS. */
  async template(companyId: string): Promise<Buffer> {
    const tree = await this.categoryTree(this.prismaFactory.forCompany(companyId));
    const first = tree[0]?.subfamilias[0]?.tipos[0];
    const example = [
      'CREAR',
      'BSA-0001',
      '7790895000997',
      'Gaseosa cola 2,25 L',
      'Marca',
      tree[0]?.nombre ?? 'Familia',
      tree[0]?.subfamilias[0]?.nombre ?? 'Subfamilia',
      first?.nombre ?? 'Tipo',
      first?.subtipos[0]?.nombre ?? 'Subtipo',
      'UNIDAD',
      1200,
      1800,
      1650,
      '21',
      6,
      'No',
      'Botella retornable',
      'Sí',
      'No',
    ];
    const categories = categoryRows(tree);
    const help = [
      ['Cómo completar la planilla'],
      ['Una fila por producto en la hoja PRODUCTOS. La fila 1 son los títulos: no los cambies.'],
      [
        'accion: CREAR para un producto nuevo, ACTUALIZAR para uno que ya existe (se busca por codigo_interno).',
      ],
      ['Al ACTUALIZAR, una celda vacía deja el dato como está.'],
      ['familia, subfamilia, tipo y subtipo tienen que existir: copialos de la hoja CATEGORIAS.'],
      ['unidad_base: UNIDAD, KILOGRAMO, LITRO, METRO, PACK o CAJA.'],
      ['Montos: solo el número (1234,50). Sí/No en controla_vencimiento, activo y publicado.'],
      [
        'alicuota_iva: 21, 10,5, 27, 5, 2,5, 0, Exento o No gravado. Vacía: al CREAR queda 21 % sin revisar; al ACTUALIZAR no cambia.',
      ],
      ['La importación no cambia el stock ni crea compras.'],
      [''],
      ['Fotos (opcional): hasta 5 por producto, JPG, PNG o WebP de hasta 5 MB.'],
      [
        'Subí un ZIP con fotos llamadas CODIGO__01.jpg, CODIGO__02.jpg… o listalas en la hoja FOTOS.',
      ],
      [
        'En FOTOS: nombre_archivo (tal como está en el ZIP) o url_origen (un link https directo a la foto).',
      ],
      [
        'accion de fotos: AGREGAR (suma), REEMPLAZAR (borra las actuales; se confirma aparte) o CONSERVAR.',
      ],
      ['es_principal: Sí en la foto que va primera en la tienda.'],
    ];
    return Buffer.from(
      writeXlsx([
        {
          name: 'PRODUCTOS',
          rows: [[...PRODUCT_COLUMNS], example],
          widths: PRODUCT_COLUMNS.map(() => 18),
        },
        {
          name: 'FOTOS',
          rows: [
            [
              'codigo_interno',
              'orden_imagen',
              'nombre_archivo',
              'url_origen',
              'texto_alternativo',
              'es_principal',
              'accion',
            ],
          ],
          widths: [18, 14, 24, 40, 30, 14, 14],
        },
        { name: 'CATEGORIAS', rows: categories, widths: [24, 24, 24, 24] },
        { name: 'INSTRUCCIONES', rows: help, widths: [110] },
      ]),
    );
  }

  /**
   * Every product of the business in the template's own PRODUCTOS layout, marked ACTUALIZAR, so the
   * file can be edited in Excel and loaded back with the bulk import. Read only: stock, photos and
   * suppliers are not in it (the import does not change them either).
   */
  async exportProducts(companyId: string): Promise<Buffer> {
    const db = this.prismaFactory.forCompany(companyId);
    const [tree, products] = await Promise.all([
      this.categoryTree(db),
      db.producto.findMany({
        orderBy: { codigoInterno: 'asc' },
        include: { Familia: true, Subfamilia: true, Tipo: true, Subtipo: true },
      }),
    ]);
    const yes = (value: boolean) => (value ? 'Sí' : 'No');
    const rows: Array<Array<string | number | null>> = [[...PRODUCT_COLUMNS]];
    for (const p of products) {
      rows.push([
        'ACTUALIZAR',
        p.codigoInterno,
        p.codigoBarras,
        p.nombre,
        p.marca,
        p.Familia.nombre,
        p.Subfamilia.nombre,
        p.Tipo.nombre,
        p.Subtipo.nombre,
        p.unidadBase,
        Number(p.costo),
        Number(p.precioMinorista),
        p.precioMayorista === null ? null : Number(p.precioMayorista),
        // D-CAT-01: an unreviewed rate goes out empty, so loading the file back does not confirm it.
        p.alicuotaIvaRevisada ? IVA_TEXT[p.alicuotaIva] : null,
        Number(p.stockMinimo),
        yes(p.controlaVencimiento),
        p.descripcion,
        yes(p.activo),
        yes(p.publicado),
      ]);
    }
    return Buffer.from(
      writeXlsx([
        { name: 'PRODUCTOS', rows, widths: PRODUCT_COLUMNS.map(() => 18) },
        { name: 'CATEGORIAS', rows: categoryRows(tree), widths: [24, 24, 24, 24] },
      ]),
    );
  }

  /**
   * Reads and checks a spreadsheet, and the ZIP of photos when there is one; stores the analysis
   * for review and confirmation. The photos that pass wait in a folder of this import (for the
   * preview's thumbnails) until it is confirmed.
   */
  async analyze(
    companyId: string,
    userId: string,
    file: { originalname: string; buffer: Buffer },
    zip?: { buffer: Buffer },
  ) {
    if (!file?.buffer?.length) throw new BadRequestException('Elegí el archivo Excel.');
    if (file.buffer.length > IMPORT_MAX_BYTES) {
      throw new BadRequestException('El archivo supera los 10 MB.');
    }
    if (!file.buffer.subarray(0, 4).equals(XLSX_MAGIC)) {
      throw new BadRequestException('El archivo no es un Excel (.xlsx).');
    }
    let sheets: SheetCells[];
    try {
      sheets = readXlsx(file.buffer);
    } catch (error) {
      throw new BadRequestException(
        error instanceof XlsxError
          ? error.message
          : 'No pudimos leer el Excel. Guardalo de nuevo como .xlsx.',
      );
    }
    const sheet = sheets.find((s) => s.name.trim().toUpperCase() === 'PRODUCTOS') ?? sheets[0];
    if (!sheet) throw new BadRequestException('El Excel no tiene hojas.');
    const columns = this.headerColumns(sheet);
    if (!columns.has('accion') || !columns.has('codigo_interno')) {
      throw new BadRequestException(
        'La hoja PRODUCTOS necesita las columnas accion y codigo_interno en la fila 1. Descargá la plantilla.',
      );
    }

    const db = this.prismaFactory.forCompany(companyId);
    const [tree, products, packs] = await Promise.all([
      this.categoryTree(db),
      db.producto.findMany({ select: { codigoInterno: true, codigoBarras: true } }),
      db.presentacion.findMany({
        where: { codigoBarras: { not: null } },
        select: { codigoBarras: true },
      }),
    ]);
    const existing = new Set(products.map((p) => p.codigoInterno.toLowerCase()));
    // F1 D5: barcodes the business already uses, to refuse one taken by another product or pack.
    const barcodeOwners = new Map<string, string | null>();
    for (const p of packs) barcodeOwners.set(p.codigoBarras as string, null);
    for (const p of products) {
      if (p.codigoBarras) barcodeOwners.set(p.codigoBarras, p.codigoInterno.toLowerCase());
    }
    const seen = new Map<string, number>();
    const rows: AnalyzedRow[] = [];
    for (let number = 2; number <= sheet.lastRow; number++) {
      const row = sheet.rows.get(number);
      const read = (column: ProductColumn) => {
        const at = columns.get(column);
        return at ? cellText(row?.get(at)) : '';
      };
      if (PRODUCT_COLUMNS.every((column) => !read(column))) continue;
      if (rows.length >= MAX_IMPORT_ROWS) {
        throw new BadRequestException(
          `El Excel tiene más de ${MAX_IMPORT_ROWS} productos. Partilo en varios archivos.`,
        );
      }
      rows.push(analyzeRow(number, read, tree, existing, seen, barcodeOwners));
    }
    const photoRequests = this.photoRequests(sheets);
    if (rows.length === 0 && photoRequests.length === 0 && !zip?.buffer?.length) {
      throw new BadRequestException('La hoja PRODUCTOS no tiene productos.');
    }

    const id = randomUUID();
    const photos = await this.analyzePhotos(db, companyId, id, rows, photoRequests, zip);
    const record = await db.importacionCatalogo.create({
      data: {
        id,
        businessId: companyId,
        usuarioId: userId,
        archivoNombre: (file.originalname || 'importacion.xlsx').slice(0, 200),
        archivoHash: createHash('sha256').update(file.buffer).digest('hex'),
        resumen: summarize(rows),
        filas: rows as unknown as Prisma.InputJsonValue,
        ...(photos ? { fotos: photos as unknown as Prisma.InputJsonValue } : {}),
      },
    });
    return this.view(record);
  }

  /** The rows of the FOTOS sheet, when it has any. */
  private photoRequests(sheets: SheetCells[]): PhotoRequest[] {
    const sheet = sheets.find((s) => s.name.trim().toUpperCase() === 'FOTOS');
    if (!sheet) return [];
    const columns = new Map<PhotoColumn, number>();
    const header = [...(sheet.rows.get(1) ?? new Map<number, string>()).entries()].sort(
      ([a], [b]) => a - b,
    );
    for (const [number, text] of header) {
      const column = photoColumnOf(text);
      if (column && !columns.has(column)) columns.set(column, number);
    }
    const requests: PhotoRequest[] = [];
    for (let number = 2; number <= sheet.lastRow; number++) {
      const row = sheet.rows.get(number);
      const read = (column: PhotoColumn) => {
        const at = columns.get(column);
        return at ? cellText(row?.get(at)) : '';
      };
      if (PHOTO_COLUMNS.every((column) => !read(column))) continue;
      if (requests.length >= MAX_ZIP_FILES) {
        throw new BadRequestException(`La hoja FOTOS tiene más de ${MAX_ZIP_FILES} filas.`);
      }
      requests.push({
        fila: number,
        codigo: read('codigo_interno'),
        orden: read('orden_imagen'),
        archivo: read('nombre_archivo'),
        url: read('url_origen'),
        alt: read('texto_alternativo'),
        principal: read('es_principal'),
        accion: read('accion'),
      });
    }
    return requests;
  }

  /**
   * Plans the photos of each product and puts the good ones in this import's waiting folder.
   * Null when the import has no photos at all.
   */
  private async analyzePhotos(
    db: ScopedClient,
    companyId: string,
    importId: string,
    rows: AnalyzedRow[],
    requests: PhotoRequest[],
    zip: { buffer: Buffer } | undefined,
  ): Promise<PhotoPlan | null> {
    if (!requests.length && !zip?.buffer?.length) return null;
    let files = new Map<string, ZipPhoto>();
    let duplicados: string[] = [];
    if (zip?.buffer?.length) {
      if (zip.buffer.length > PHOTO_ZIP_MAX_BYTES) {
        throw new BadRequestException('El ZIP de fotos supera los 50 MB. Partilo en varios.');
      }
      if (!zip.buffer.subarray(0, 4).equals(XLSX_MAGIC)) {
        throw new BadRequestException('El archivo de fotos no es un ZIP.');
      }
      try {
        ({ files, duplicated: duplicados } = readPhotoZip(zip.buffer));
      } catch (error) {
        throw new BadRequestException(
          error instanceof PhotoZipError ? error.message : 'No pudimos leer el ZIP de fotos.',
        );
      }
    }

    const products = await db.producto.findMany({
      select: { codigoInterno: true, _count: { select: { ProductoFoto: true } } },
    });
    const counts = new Map(
      products.map((p) => [p.codigoInterno.toLowerCase(), p._count.ProductoFoto]),
    );
    for (const row of rows) {
      if (row.accion === 'CREAR' && row.estado === 'VALIDO')
        counts.set(row.codigo.toLowerCase(), 0);
    }
    const links = await this.downloadLinks(requests);
    const checks = new Map<string, FileCheck>();
    const check = (archivo: string): FileCheck | null => {
      const key = archivo.toLowerCase();
      const photo = files.get(key);
      if (!photo) return null;
      if (!checks.has(key)) checks.set(key, this.checkFile(photo, duplicados));
      return checks.get(key) ?? null;
    };
    const plan = planPhotos({
      requests,
      zipNames: [...files.values()].map((photo) => photo.name),
      product: (codigo) => {
        const photos = counts.get(codigo.toLowerCase());
        return photos === undefined ? null : { photos };
      },
      file: check,
      link: (url) => links.get(url)?.check ?? null,
      newKey: (ext) => `${randomUUID()}.${ext}`,
    });

    const planned = plan.groups.flatMap((g) => g.fotos);
    if (planned.length) {
      const root = requirePhotoDir();
      await this.sweepStaging(root, companyId);
      const dir = stagingDir(root, companyId, importId);
      await fs.mkdir(dir, { recursive: true });
      for (const photo of planned) {
        const fromZip = files.get(photo.archivo.toLowerCase())?.data;
        const data = fromZip ?? (photo.url ? links.get(photo.url)?.data : undefined);
        if (data) await fs.writeFile(path.join(dir, photo.key), data);
      }
    }
    return { groups: plan.groups, sinUsar: plan.sinUsar, duplicados };
  }

  /**
   * Downloads the photos of the rows that give only a link (stage 3), a few at a time, within a
   * total time: the preview has to answer. Each one is checked like an uploaded photo.
   */
  private async downloadLinks(
    requests: PhotoRequest[],
  ): Promise<Map<string, { check: FileCheck; data?: Buffer }>> {
    const urls = [
      ...new Set(
        requests.filter((r) => !r.archivo.trim() && r.url.trim()).map((r) => r.url.trim()),
      ),
    ];
    const results = new Map<string, { check: FileCheck; data?: Buffer }>();
    const refuse = (url: string, motivo: string) =>
      results.set(url, { check: { ok: false, motivo } });
    urls
      .slice(MAX_LINKS)
      .forEach((url) =>
        refuse(url, `no se descargó: cada importación lleva hasta ${MAX_LINKS} links.`),
      );
    const queue = urls.slice(0, MAX_LINKS);
    const deadline = Date.now() + LINKS_DEADLINE_MS;
    const worker = async () => {
      for (let url = queue.shift(); url !== undefined; url = queue.shift()) {
        if (Date.now() > deadline) {
          refuse(url, 'no se llegó a descargar a tiempo: probá de nuevo con menos links.');
          continue;
        }
        try {
          const data = await downloadLink(url);
          const kind = sniffPhoto(data);
          if (kind) {
            results.set(url, {
              check: { ok: true, mimeType: kind.mimeType, ext: kind.ext, size: data.length },
              data,
            });
          } else {
            refuse(url, 'no lleva a una foto JPG, PNG o WebP.');
          }
        } catch (error) {
          refuse(
            url,
            error instanceof LinkError ? `no sirve: ${error.message}` : 'no se pudo descargar.',
          );
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(LINK_CONCURRENCY, queue.length) }, worker));
    return results;
  }

  /** A file of the ZIP as a photo: by its content, like a photo uploaded one by one. */
  private checkFile(photo: ZipPhoto, duplicados: string[]): FileCheck {
    if (duplicados.some((name) => name.toLowerCase() === photo.name.toLowerCase())) {
      return { ok: false, motivo: 'hay dos archivos con ese nombre en el ZIP.' };
    }
    if (!photo.data || photo.size > PHOTO_MAX_BYTES) {
      return { ok: false, motivo: 'pesa más de 5 MB.' };
    }
    const kind = sniffPhoto(Buffer.from(photo.data));
    if (!kind) return { ok: false, motivo: 'no es una foto JPG, PNG o WebP.' };
    return { ok: true, mimeType: kind.mimeType, ext: kind.ext, size: photo.size };
  }

  /** Removes the waiting photos of this business's imports analysed long ago and never confirmed. */
  private async sweepStaging(root: string, companyId: string) {
    const dir = stagingDir(root, companyId);
    let entries: string[] = [];
    try {
      entries = await fs.readdir(dir);
    } catch {
      return;
    }
    const before = Date.now() - STAGED_PHOTOS_MS;
    for (const entry of entries) {
      const full = path.join(dir, entry);
      const stat = await fs.stat(full).catch(() => null);
      if (stat && stat.mtimeMs < before) await fs.rm(full, { recursive: true, force: true });
    }
  }

  /**
   * A photo of an import, for the preview's thumbnail: from the waiting folder, or (once
   * confirmed) the product photo it became. Only photos this import planned are served.
   */
  async photoFile(companyId: string, id: string, key: string) {
    if (!PHOTO_KEY.test(key)) throw new NotFoundException('Foto no encontrada');
    const record = await this.prismaFactory
      .forCompany(companyId)
      .importacionCatalogo.findUnique({ where: { id } });
    const plan = record?.fotos as PhotoPlan | null | undefined;
    const photo = plan?.groups.flatMap((g) => g.fotos).find((f) => f.key === key);
    const root = photoStorageDir();
    if (!photo || !root) throw new NotFoundException('Foto no encontrada');
    for (const full of [
      path.join(stagingDir(root, companyId, id), key),
      photoPath(root, `${companyId}/${key}`),
    ]) {
      if (!full) continue;
      try {
        await fs.access(full);
        return { path: full, mimeType: photo.mimeType };
      } catch {
        // Not there: try the next place.
      }
    }
    throw new NotFoundException('Foto no encontrada');
  }

  async get(companyId: string, id: string) {
    const record = await this.prismaFactory
      .forCompany(companyId)
      .importacionCatalogo.findUnique({ where: { id } });
    if (!record) throw new NotFoundException('Importación no encontrada');
    return this.view(record);
  }

  /**
   * Applies the valid rows. Idempotent: a confirmed import answers with its result again, and one
   * that stopped halfway resumes after the last batch it applied (each batch moves `aplicadas` in
   * the same transaction as its products).
   */
  async confirm(
    companyId: string,
    userId: string,
    id: string,
    options: { reemplazarFotos?: boolean } = {},
  ) {
    const db = this.prismaFactory.forCompany(companyId);
    const record = await db.importacionCatalogo.findUnique({ where: { id } });
    if (!record) throw new NotFoundException('Importación no encontrada');
    if (record.estado === 'CONFIRMADA') return this.view(record);
    const plan = record.fotos as PhotoPlan | null;
    const replaces = plan?.groups.some((g) => g.estado === 'VALIDO' && g.accion === 'REEMPLAZAR');
    // Replacing photos deletes the ones the products have: it needs its own, explicit yes.
    if (replaces && !options.reemplazarFotos) {
      throw new BadRequestException(
        'Esta importación reemplaza fotos de productos. Confirmá el reemplazo para seguir.',
      );
    }

    const staleBefore = new Date(Date.now() - STALE_MS);
    const taken = await db.importacionCatalogo.updateMany({
      where: {
        id,
        OR: [{ estado: 'ANALIZADA' }, { estado: 'CONFIRMANDO', confirmadaAt: { lt: staleBefore } }],
      },
      data: { estado: 'CONFIRMANDO', confirmadaAt: new Date() },
    });
    if (taken.count === 0) {
      throw new ConflictException('Esta importación ya se está aplicando. Esperá unos segundos.');
    }

    const rows = record.filas as unknown as AnalyzedRow[];
    for (let start = record.aplicadas; start < rows.length; start += BATCH) {
      const batch = rows.slice(start, start + BATCH);
      await db.$transaction(async (tx) => {
        const current = await tx.importacionCatalogo.findUnique({ where: { id } });
        const results = (current?.resultado as RowResult[] | null) ?? [];
        for (const row of batch) results.push(await this.applyRow(tx, companyId, userId, row));
        await tx.importacionCatalogo.update({
          where: { id },
          data: {
            aplicadas: start + batch.length,
            resultado: results as unknown as Prisma.InputJsonValue,
            // Each batch renews the lease, so a long import is not taken as stopped.
            confirmadaAt: new Date(),
          },
        });
      });
    }
    if (plan) await this.applyPhotos(db, companyId, userId, id, plan);
    const done = await db.importacionCatalogo.update({
      where: { id },
      data: { estado: 'CONFIRMADA', confirmadaAt: new Date() },
    });
    const root = photoStorageDir();
    if (root) await fs.rm(stagingDir(root, companyId, id), { recursive: true, force: true });
    return this.view(done);
  }

  /**
   * The photos, one product at a time, after the products (so a product created by this import
   * gets its photos). Each product's photos are one transaction that also records its result:
   * an interrupted confirmation resumes with the next product.
   */
  private async applyPhotos(
    db: ScopedClient,
    companyId: string,
    userId: string,
    id: string,
    plan: PhotoPlan,
  ) {
    const current = await db.importacionCatalogo.findUnique({ where: { id } });
    const done = ((current?.fotosResultado as PhotoResult[] | null) ?? []).length;
    for (const group of plan.groups.slice(done)) {
      const result = await this.applyPhotoGroup(db, companyId, userId, id, group);
      if (result.removed.length) {
        const root = photoStorageDir();
        for (const key of result.removed) {
          const full = root ? photoPath(root, key) : null;
          if (full) await fs.rm(full, { force: true });
        }
      }
    }
  }

  private async applyPhotoGroup(
    db: ScopedClient,
    companyId: string,
    userId: string,
    id: string,
    group: PhotoGroup,
  ): Promise<{ removed: string[] }> {
    const record = async (tx: ScopedTx, result: PhotoResult) => {
      const current = await tx.importacionCatalogo.findUnique({ where: { id } });
      const results = (current?.fotosResultado as PhotoResult[] | null) ?? [];
      results.push(result);
      await tx.importacionCatalogo.update({
        where: { id },
        data: {
          fotosResultado: results as unknown as Prisma.InputJsonValue,
          confirmadaAt: new Date(),
        },
      });
    };
    const fail = async (motivo: string) => {
      await db.$transaction((tx) =>
        record(tx, { codigo: group.codigo, resultado: 'ERROR', fotos: 0, motivo }),
      );
      return { removed: [] };
    };
    if (group.estado !== 'VALIDO') return fail(group.errores.map((e) => e.motivo).join(' '));
    if (group.accion === 'CONSERVAR' || group.fotos.length === 0) {
      await db.$transaction((tx) =>
        record(tx, { codigo: group.codigo, resultado: 'SIN_CAMBIOS', fotos: 0 }),
      );
      return { removed: [] };
    }

    // The files first, to their final place (same names on a retry: copying again is harmless).
    const root = requirePhotoDir();
    const copied: string[] = [];
    for (const photo of group.fotos) {
      const storageKey = `${companyId}/${photo.key}`;
      const target = photoPath(root, storageKey) as string;
      try {
        await fs.mkdir(path.dirname(target), { recursive: true });
        await fs.copyFile(path.join(stagingDir(root, companyId, id), photo.key), target);
        copied.push(target);
      } catch {
        const already = await fs.access(target).then(
          () => true,
          () => false,
        );
        if (!already) {
          await Promise.all(copied.map((file) => fs.rm(file, { force: true })));
          return fail('Las fotos ya no están en el servidor: volvé a subir el Excel y el ZIP.');
        }
      }
    }

    let removed: string[] = [];
    let error: string | null = null;
    await db.$transaction(
      async (tx) => {
        const product = await tx.producto.findFirst({
          where: { codigoInterno: { equals: group.codigo, mode: 'insensitive' } },
          select: { id: true, nombre: true },
        });
        const existing = product
          ? await tx.productoFoto.findMany({
              where: { productoId: product.id },
              orderBy: { orden: 'asc' },
              select: { id: true, storageKey: true },
            })
          : [];
        const kept = group.accion === 'REEMPLAZAR' ? [] : existing;
        if (!product) error = 'El producto no se creó: revisá su fila en PRODUCTOS.';
        else if (kept.length + group.fotos.length > MAX_PHOTOS_PER_PRODUCT) {
          error = `El producto ya tiene ${kept.length} fotos: con estas pasaría de ${MAX_PHOTOS_PER_PRODUCT}.`;
        }
        if (error || !product) {
          await record(tx, {
            codigo: group.codigo,
            resultado: 'ERROR',
            fotos: 0,
            motivo: error ?? '',
          });
          return;
        }
        if (group.accion === 'REEMPLAZAR' && existing.length) {
          await tx.productoFoto.deleteMany({ where: { id: { in: existing.map((p) => p.id) } } });
          removed = existing.map((p) => p.storageKey);
        }
        const added: string[] = [];
        for (const [index, photo] of group.fotos.entries()) {
          const created = await tx.productoFoto.create({
            data: {
              businessId: companyId,
              productoId: product.id,
              orden: kept.length + index + 1000,
              storageKey: `${companyId}/${photo.key}`,
              mimeType: photo.mimeType,
              sizeBytes: photo.sizeBytes,
              origenArchivo: photo.archivo.slice(0, 255),
              origenUrl: photo.url,
              textoAlternativo: photo.alt,
            },
            select: { id: true },
          });
          added.push(created.id);
        }
        const order = finalOrder(
          kept.map((p) => p.id),
          added,
          group.fotos[0]?.principal ?? false,
        );
        for (const [orden, photoId] of order.entries()) {
          await tx.productoFoto.update({ where: { id: photoId }, data: { orden } });
        }
        await recordAudit(tx, companyId, userId, {
          accion: 'PRODUCTO_EDITADO',
          entidad: 'Producto',
          entidadId: product.id,
          antes: { nombre: product.nombre, fotos: existing.length },
          despues: { nombre: product.nombre, fotos: order.length, origen: 'importacion' },
        });
        await record(tx, {
          codigo: group.codigo,
          resultado: group.accion === 'REEMPLAZAR' ? 'REEMPLAZADAS' : 'AGREGADAS',
          fotos: added.length,
        });
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
    if (error) {
      await Promise.all(copied.map((file) => fs.rm(file, { force: true })));
      return { removed: [] };
    }
    return { removed };
  }

  private async applyRow(
    tx: ScopedTx,
    companyId: string,
    userId: string,
    row: AnalyzedRow,
  ): Promise<RowResult> {
    const base = { fila: row.fila, codigo: row.codigo };
    if (row.estado !== 'VALIDO' || !row.cambio) {
      return { ...base, resultado: 'ERROR', motivo: row.errores.map((e) => e.motivo).join(' ') };
    }
    const change = row.cambio;
    // Checked again here: the catalog may have changed since the analysis.
    const existing = await tx.producto.findFirst({
      where: { codigoInterno: { equals: change.codigoInterno, mode: 'insensitive' } },
    });
    try {
      if (row.accion === 'CREAR') {
        if (existing)
          return { ...base, resultado: 'ERROR', motivo: 'Ya existe un producto con ese código.' };
        return { ...base, ...(await this.create(tx, companyId, userId, change)) };
      }
      if (!existing)
        return { ...base, resultado: 'ERROR', motivo: 'Ya no existe un producto con ese código.' };
      return { ...base, ...(await this.update(tx, companyId, userId, existing, change)) };
    } catch (error) {
      // D-PLT-03: a row that doesn't fit in the plan is a row error too.
      if (error instanceof BadRequestException || error instanceof ConflictException) {
        return { ...base, resultado: 'ERROR', motivo: error.message };
      }
      throw error;
    }
  }

  private async create(
    tx: ScopedTx,
    companyId: string,
    userId: string,
    change: ProductChange,
  ): Promise<Pick<RowResult, 'resultado'>> {
    const flags = nextCatalogFlags(NEW_PRODUCT_FLAGS, {
      activo: change.activo,
      publicado: change.publicado,
    });
    if (flags.publicado) await assertCanPublish(tx, companyId);
    const product = await tx.producto.create({
      data: {
        businessId: companyId,
        codigoInterno: change.codigoInterno,
        codigoBarras: change.codigoBarras ?? null,
        nombre: change.nombre ?? change.codigoInterno,
        marca: change.marca ?? null,
        familiaId: change.familiaId as string,
        subfamiliaId: change.subfamiliaId as string,
        tipoId: change.tipoId as string,
        subtipoId: change.subtipoId as string,
        unidadBase: change.unidadBase as Prisma.ProductoUncheckedCreateInput['unidadBase'],
        costo: change.costo as string,
        precioMinorista: change.precioMinorista as string,
        precioMayorista: change.precioMayorista ?? null,
        ...(change.alicuotaIva
          ? { alicuotaIva: change.alicuotaIva, alicuotaIvaRevisada: true }
          : {}),
        stockMinimo: change.stockMinimo ?? 0,
        controlaVencimiento: change.controlaVencimiento ?? false,
        descripcion: change.descripcion ?? null,
        ...flags,
      },
    });
    await recordAudit(tx, companyId, userId, {
      accion: 'PRODUCTO_CREADO',
      entidad: 'Producto',
      entidadId: product.id,
      despues: {
        nombre: product.nombre,
        codigoInterno: product.codigoInterno,
        costo: product.costo,
        precioMinorista: product.precioMinorista,
        precioMayorista: product.precioMayorista,
        publicado: product.publicado,
        origen: 'importacion',
      },
    });
    return { resultado: 'CREADO' };
  }

  private async update(
    tx: ScopedTx,
    companyId: string,
    userId: string,
    existing: Prisma.ProductoGetPayload<object>,
    change: ProductChange,
  ): Promise<Pick<RowResult, 'resultado'>> {
    const flags = nextCatalogFlags(existing, {
      activo: change.activo,
      publicado: change.publicado,
    });
    if (flags.publicado && !existing.publicado) await assertCanPublish(tx, companyId);
    // The code identifies the product; it is never changed by an import.
    const fields: Partial<ProductChange> = { ...change };
    delete fields.codigoInterno;
    const data: Prisma.ProductoUncheckedUpdateInput = {
      ...fields,
      ...flags,
      // Same as the form: a rate set by a person is a reviewed rate (D-CAT-01).
      ...(change.alicuotaIva ? { alicuotaIvaRevisada: true } : {}),
      // Same as the form: a price set by a person answers the pending suggestion (D10).
      ...(change.precioMinorista === undefined ? {} : { precioSugerido: null }),
    };
    const updated = await tx.producto.update({ where: { id: existing.id }, data });
    const entry = productAuditEntry(existing, updated);
    if (!entry) return { resultado: 'SIN_CAMBIOS' };
    await recordAudit(tx, companyId, userId, entry);
    return { resultado: 'ACTUALIZADO' };
  }

  /** Header cells of row 1 to their column numbers; unknown headers are ignored. */
  private headerColumns(sheet: SheetCells): Map<ProductColumn, number> {
    const columns = new Map<ProductColumn, number>();
    const header = [...(sheet.rows.get(1) ?? new Map<number, string>()).entries()].sort(
      ([a], [b]) => a - b,
    );
    for (const [number, text] of header) {
      const column = columnOf(text);
      if (column && !columns.has(column)) columns.set(column, number);
    }
    return columns;
  }

  /** The business's active categories as a tree, by name. */
  private async categoryTree(db: ScopedClient): Promise<CategoryTree> {
    const [families, subfamilies, types, subtypes] = await Promise.all([
      db.familia.findMany({ where: { activo: true }, orderBy: { nombre: 'asc' } }),
      db.subfamilia.findMany({ where: { activo: true }, orderBy: { nombre: 'asc' } }),
      db.tipo.findMany({ where: { activo: true }, orderBy: { nombre: 'asc' } }),
      db.subtipo.findMany({ where: { activo: true }, orderBy: { nombre: 'asc' } }),
    ]);
    return families.map((family) => ({
      id: family.id,
      nombre: family.nombre,
      subfamilias: subfamilies
        .filter((s) => s.familiaId === family.id)
        .map((subfamily) => ({
          id: subfamily.id,
          nombre: subfamily.nombre,
          tipos: types
            .filter((t) => t.subfamiliaId === subfamily.id)
            .map((type) => ({
              id: type.id,
              nombre: type.nombre,
              subtipos: subtypes
                .filter((s) => s.tipoId === type.id)
                .map((s) => ({ id: s.id, nombre: s.nombre })),
            })),
        })),
    }));
  }

  private photoView(plan: PhotoPlan | null) {
    if (!plan) return null;
    return {
      resumen: photoSummary(plan.groups),
      sinUsar: plan.sinUsar,
      grupos: plan.groups.map((group) => ({
        codigo: group.codigo,
        accion: group.accion,
        filas: group.filas,
        estado: group.estado,
        errores: group.errores,
        fotos: group.fotos.map((photo) => ({
          archivo: photo.archivo,
          principal: photo.principal,
          alt: photo.alt,
          url: photo.url ?? null,
          miniatura: photo.key,
        })),
      })),
    };
  }

  private view(record: Prisma.ImportacionCatalogoGetPayload<object>) {
    const rows = record.filas as unknown as AnalyzedRow[];
    return {
      id: record.id,
      archivoNombre: record.archivoNombre,
      estado: record.estado,
      resumen: record.resumen,
      createdAt: record.createdAt,
      confirmadaAt: record.estado === 'CONFIRMADA' ? record.confirmadaAt : null,
      filas: rows.map((row) => ({
        fila: row.fila,
        accion: row.accion,
        codigo: row.codigo,
        nombre: row.nombre,
        estado: row.estado,
        errores: row.errores,
      })),
      resultado: (record.resultado as RowResult[] | null) ?? null,
      fotos: this.photoView(record.fotos as PhotoPlan | null),
      fotosResultado: (record.fotosResultado as PhotoResult[] | null) ?? null,
    };
  }
}

/** The CATEGORIAS sheet: every active path, one row each, with the column titles first. */
function categoryRows(tree: CategoryTree): string[][] {
  const rows: string[][] = [['familia', 'subfamilia', 'tipo', 'subtipo']];
  for (const family of tree)
    for (const subfamily of family.subfamilias)
      for (const type of subfamily.tipos)
        for (const subtype of type.subtipos)
          rows.push([family.nombre, subfamily.nombre, type.nombre, subtype.nombre]);
  return rows;
}
