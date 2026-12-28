import { createHash } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import 'multer';
import { CompanyScopedPrismaService } from '../prisma/company-scoped-prisma.service';
import { recordAudit } from '../auditoria/audit-catalog';
import { classifyCode } from '../catalog/product-identifiers';
import { resolveCode } from '../catalog/code-resolver';
import { XlsxError, readXlsx } from '../catalog/import/xlsx';
import { searchWords } from './document-loading.service';
import {
  PRICE_LIST_FIELDS,
  PRICE_LIST_MAX_BYTES,
  PRICE_LIST_MAX_ROWS,
  type ColumnMap,
  type ListRow,
  type PriceTable,
  columnProblem,
  detectColumns,
  parseCsv,
  pendingRows,
  readRows,
  sheetRows,
  summaryOf,
  tableFrom,
} from './price-list';

type Scoped = ReturnType<CompanyScopedPrismaService['forCompany']>;

/** Rows that get name suggestions; past this, unmatched rows wait for a person without them. */
const SUGGESTED_ROWS_MAX = 1000;

const XLSX_TYPES = new Set([
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/octet-stream',
]);

/** A list's view as the panel reads it. */
export interface PriceListView {
  id: string;
  proveedorId: string;
  archivoNombre: string;
  listaFecha: string;
  estado: 'REVISION' | 'APLICADA' | 'DESCARTADA';
  createdAt: string;
  aplicadaAt: string | null;
  omitidas: Array<{ fila: number; motivo: string }>;
  renglones: ListRow[];
  pendientes: number;
  resumen: ReturnType<typeof summaryOf>;
  resultado: unknown;
}

/**
 * D-PROC-11 (Owner, 2026-12-19) / PROC-V08: a supplier's price list from a spreadsheet. The file
 * is read and each row matched (the supplier's own code, then a barcode, then a name that is only
 * suggested); the list waits in review; applying it, once, updates the supplier's costs, codes and
 * list date. It never creates products nor changes sale prices (BR-PROC-040).
 */
@Injectable()
export class SupplierPriceListsService {
  constructor(private readonly prismaFactory: CompanyScopedPrismaService) {}

  private async supplierOrFail(db: Scoped, supplierId: string) {
    const supplier = await db.proveedor.findUnique({ where: { id: supplierId } });
    if (!supplier) throw new NotFoundException('Proveedor no encontrado');
    return supplier;
  }

  /** The file as a table: an Excel's first sheet, or a CSV. */
  private tableOf(file: Express.Multer.File | undefined): PriceTable {
    if (!file?.buffer?.length)
      throw new BadRequestException('Subí la lista del proveedor (Excel o CSV).');
    if (file.size > PRICE_LIST_MAX_BYTES)
      throw new BadRequestException('La lista puede pesar hasta 5 MB.');
    const name = (file.originalname ?? '').toLowerCase();
    let rows: string[][];
    if (name.endsWith('.xlsx') || (!name.endsWith('.csv') && XLSX_TYPES.has(file.mimetype))) {
      try {
        const [sheet] = readXlsx(new Uint8Array(file.buffer));
        rows = sheet ? sheetRows(sheet) : [];
      } catch (error) {
        if (error instanceof XlsxError)
          throw new BadRequestException(
            'No pudimos leer el Excel. Guardalo como .xlsx o como CSV.',
          );
        throw error;
      }
    } else if (
      name.endsWith('.csv') ||
      name.endsWith('.txt') ||
      file.mimetype.startsWith('text/')
    ) {
      const utf8 = file.buffer.toString('utf8');
      // A CSV saved by Excel on Windows comes in Latin-1: its accents do not read as UTF-8.
      rows = parseCsv(utf8.includes('\uFFFD') ? file.buffer.toString('latin1') : utf8);
    } else {
      throw new BadRequestException('La lista tiene que ser un Excel (.xlsx) o un CSV.');
    }
    const table = tableFrom(rows);
    if (table.rows.length === 0)
      throw new BadRequestException('La lista no tiene renglones debajo de los títulos.');
    if (table.rows.length > PRICE_LIST_MAX_ROWS) {
      throw new BadRequestException(`La lista puede tener hasta ${PRICE_LIST_MAX_ROWS} renglones.`);
    }
    return table;
  }

  /** Step 2 of PROC-V08: the headers, the first rows and the columns we think hold each field. */
  async columns(companyId: string, supplierId: string, file: Express.Multer.File | undefined) {
    const db = this.prismaFactory.forCompany(companyId);
    await this.supplierOrFail(db, supplierId);
    const table = this.tableOf(file);
    return {
      archivoNombre: file?.originalname ?? 'lista',
      encabezados: table.headers,
      muestra: table.rows.slice(0, 5),
      renglones: table.rows.length,
      columnas: detectColumns(table.headers),
    };
  }

  /** Step 3: the list read with the chosen columns and each row matched, in review. */
  async create(
    companyId: string,
    supplierId: string,
    file: Express.Multer.File | undefined,
    columnsJson: string | undefined,
    listDate: string | undefined,
    userId: string,
  ): Promise<PriceListView> {
    const db = this.prismaFactory.forCompany(companyId);
    await this.supplierOrFail(db, supplierId);
    const table = this.tableOf(file);
    const map = this.columnMapFrom(columnsJson, table.headers);
    const problem = columnProblem(map, table.headers.length);
    if (problem) throw new BadRequestException(problem);
    const date = this.listDateFrom(listDate);
    const { rows, skipped } = readRows(table, map);
    if (rows.length === 0) throw new BadRequestException('Ningún renglón tiene código y costo.');
    const matched = await this.match(db, supplierId, rows);
    const created = await db.importacionListaProveedor.create({
      data: {
        businessId: companyId,
        proveedorId: supplierId,
        usuarioId: userId,
        archivoNombre: (file?.originalname ?? 'lista').slice(0, 200),
        archivoHash: createHash('sha256')
          .update(file?.buffer ?? Buffer.alloc(0))
          .digest('hex'),
        listaFecha: date,
        columnas: { ...map, omitidas: skipped } as unknown as Prisma.InputJsonValue,
        renglones: matched as unknown as Prisma.InputJsonValue,
      } as Prisma.ImportacionListaProveedorUncheckedCreateInput,
    });
    return this.viewOf(created);
  }

  private columnMapFrom(json: string | undefined, headers: string[]): ColumnMap {
    if (!json) return detectColumns(headers);
    let parsed: unknown;
    try {
      parsed = JSON.parse(json);
    } catch {
      throw new BadRequestException('Las columnas elegidas no se pueden leer.');
    }
    const map = detectColumns([]);
    for (const field of PRICE_LIST_FIELDS) {
      const value = (parsed as Record<string, unknown>)?.[field];
      map[field] =
        typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : null;
    }
    return map;
  }

  /** The list's date: a valid YYYY-MM-DD not after today (Argentina), or today. */
  private listDateFrom(raw: string | undefined): Date {
    const today = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Argentina/Buenos_Aires',
    }).format(new Date());
    const day = raw?.trim() || today;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || Number.isNaN(Date.parse(day))) {
      throw new BadRequestException('La fecha de la lista no es válida.');
    }
    if (day > today)
      throw new BadRequestException('La fecha de la lista no puede ser posterior a hoy.');
    return new Date(`${day}T00:00:00.000Z`);
  }

  /** SP-PROC-01: the supplier's own code, then a barcode, then (only suggested) a name. */
  private async match(
    db: Scoped,
    supplierId: string,
    rows: ReturnType<typeof readRows>['rows'],
  ): Promise<ListRow[]> {
    const links = await db.productoProveedor.findMany({
      where: { proveedorId: supplierId },
      select: {
        productoId: true,
        codigoProveedor: true,
        costoUnitario: true,
        Producto: { select: { nombre: true } },
        Presentacion: { select: { nombre: true, factorConversion: true } },
      },
    });
    const identifiers = await db.identificadorProducto.findMany({
      where: { tipo: 'PROVEEDOR', proveedorId: supplierId, activo: true },
      select: { valor: true, productoId: true, Producto: { select: { nombre: true } } },
    });
    const linkOf = new Map(links.map((l) => [l.productoId, l]));
    const byCode = new Map<string, { productoId: string; nombre: string }>();
    for (const l of links)
      if (l.codigoProveedor)
        byCode.set(l.codigoProveedor.toUpperCase(), {
          productoId: l.productoId,
          nombre: l.Producto.nombre,
        });
    for (const id of identifiers)
      if (!byCode.has(id.valor.toUpperCase()))
        byCode.set(id.valor.toUpperCase(), {
          productoId: id.productoId,
          nombre: id.Producto.nombre,
        });

    const result: ListRow[] = [];
    let suggested = 0;
    const withLink = (row: ListRow): ListRow => {
      const link = row.productoId ? linkOf.get(row.productoId) : undefined;
      if (!link) return row;
      const factor = link.Presentacion?.factorConversion.toNumber() ?? 1;
      const before =
        link.costoUnitario === null
          ? null
          : Math.round(link.costoUnitario.toNumber() * factor * 100) / 100;
      return {
        ...row,
        factor,
        unidad: link.Presentacion?.nombre ?? null,
        costoAnterior: before,
        accion: row.accion === 'VINCULAR' ? 'ACTUALIZAR' : row.accion,
      };
    };
    for (const read of rows) {
      const base: ListRow = {
        ...read,
        productoId: null,
        producto: null,
        via: null,
        accion: 'SIN_EMPAREJAR',
        costoAnterior: null,
        factor: 1,
        unidad: null,
        sugerencias: [],
      };
      const own = byCode.get(read.codigo.toUpperCase());
      if (own) {
        result.push(
          withLink({
            ...base,
            productoId: own.productoId,
            producto: own.nombre,
            via: 'CODIGO_PROVEEDOR',
            accion: 'VINCULAR',
          }),
        );
        continue;
      }
      const barcode =
        read.gtin ?? (classifyCode(read.codigo)?.kind === 'gtin' ? read.codigo : null);
      const scanned =
        barcode && classifyCode(barcode)?.kind === 'gtin'
          ? await resolveCode(db, barcode).catch(() => null)
          : null;
      if (scanned) {
        result.push(
          withLink({
            ...base,
            productoId: scanned.producto.id,
            producto: scanned.producto.nombre,
            via: 'CODIGO_BARRAS',
            accion: 'VINCULAR',
          }),
        );
        continue;
      }
      const words = read.descripcion ? searchWords(read.descripcion).slice(0, 2) : [];
      if (words.length && suggested < SUGGESTED_ROWS_MAX) {
        suggested++;
        const options = await db.producto.findMany({
          where: {
            activo: true,
            AND: words.map((w) => ({ nombre: { contains: w, mode: 'insensitive' as const } })),
          },
          select: { id: true, nombre: true },
          take: 3,
          orderBy: { nombre: 'asc' },
        });
        if (options.length) {
          result.push(
            withLink({
              ...base,
              productoId: options[0].id,
              producto: options[0].nombre,
              via: 'NOMBRE',
              accion: 'SUGERIDO',
              sugerencias: options,
            }),
          );
          continue;
        }
      }
      result.push(base);
    }
    return result;
  }

  private viewOf(row: {
    id: string;
    proveedorId: string;
    archivoNombre: string;
    listaFecha: Date;
    estado: 'REVISION' | 'APLICADA' | 'DESCARTADA';
    createdAt: Date;
    aplicadaAt: Date | null;
    columnas: Prisma.JsonValue;
    renglones: Prisma.JsonValue;
    resultado: Prisma.JsonValue;
  }): PriceListView {
    const rows = row.renglones as unknown as ListRow[];
    const columns = row.columnas as { omitidas?: Array<{ fila: number; motivo: string }> } | null;
    return {
      id: row.id,
      proveedorId: row.proveedorId,
      archivoNombre: row.archivoNombre,
      listaFecha: row.listaFecha.toISOString().slice(0, 10),
      estado: row.estado,
      createdAt: row.createdAt.toISOString(),
      aplicadaAt: row.aplicadaAt?.toISOString() ?? null,
      omitidas: columns?.omitidas ?? [],
      renglones: rows,
      pendientes: pendingRows(rows),
      resumen: summaryOf(rows),
      resultado: row.resultado,
    };
  }

  private async listOrFail(db: Scoped, supplierId: string, listId: string) {
    const found = await db.importacionListaProveedor.findFirst({
      where: { id: listId, proveedorId: supplierId },
    });
    if (!found) throw new NotFoundException('Lista no encontrada');
    return found;
  }

  async get(companyId: string, supplierId: string, listId: string) {
    const db = this.prismaFactory.forCompany(companyId);
    return this.viewOf(await this.listOrFail(db, supplierId, listId));
  }

  /** The supplier's latest lists, newest first, without their rows. */
  async recent(companyId: string, supplierId: string) {
    const db = this.prismaFactory.forCompany(companyId);
    await this.supplierOrFail(db, supplierId);
    const lists = await db.importacionListaProveedor.findMany({
      where: { proveedorId: supplierId },
      orderBy: { createdAt: 'desc' },
      take: 10,
    });
    return lists.map((l) => {
      const { renglones, ...rest } = this.viewOf(l);
      return { ...rest, renglones: renglones.length };
    });
  }

  /**
   * A person decides a row in review: this product (confirming a suggestion, or choosing one for a
   * row without a match) or leave it out. Only a product of this business can be chosen.
   */
  async decideRow(
    companyId: string,
    supplierId: string,
    listId: string,
    fila: number,
    decision: { productoId?: string | null; ignorar?: boolean },
  ) {
    const db = this.prismaFactory.forCompany(companyId);
    return db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "ImportacionListaProveedor" WHERE "businessId" = ${companyId} AND "id" = ${listId} FOR UPDATE`;
      const list = await this.listOrFail(tx as unknown as Scoped, supplierId, listId);
      if (list.estado !== 'REVISION')
        throw new ConflictException('Esta lista ya no está en revisión.');
      const rows = list.renglones as unknown as ListRow[];
      const index = rows.findIndex((r) => r.fila === fila);
      if (index < 0) throw new NotFoundException('Renglón no encontrado');
      const row = rows[index];
      if (decision.ignorar) {
        rows[index] = { ...row, accion: 'IGNORAR' };
      } else if (decision.productoId) {
        const product = await tx.producto.findFirst({
          where: { id: decision.productoId },
          select: { id: true, nombre: true },
        });
        if (!product) throw new BadRequestException('Ese producto no existe en tu catálogo.');
        const link = await tx.productoProveedor.findFirst({
          where: { proveedorId: supplierId, productoId: product.id },
          select: {
            costoUnitario: true,
            Presentacion: { select: { nombre: true, factorConversion: true } },
          },
        });
        const factor = link?.Presentacion?.factorConversion.toNumber() ?? 1;
        rows[index] = {
          ...row,
          productoId: product.id,
          producto: product.nombre,
          via: 'PERSONA',
          accion: link ? 'ACTUALIZAR' : 'VINCULAR',
          factor,
          unidad: link?.Presentacion?.nombre ?? null,
          costoAnterior: link?.costoUnitario
            ? Math.round(link.costoUnitario.toNumber() * factor * 100) / 100
            : null,
        };
      } else {
        throw new BadRequestException('Elegí el producto o ignorá el renglón.');
      }
      const updated = await tx.importacionListaProveedor.update({
        where: { id: listId },
        data: { renglones: rows as unknown as Prisma.InputJsonValue },
      });
      return this.viewOf(updated);
    });
  }

  /**
   * «Aplicar»: in one transaction, each ACTUALIZAR row changes the supplier's cost (and list date),
   * each VINCULAR row adds the product to the supplier with its code and cost. Rows without a
   * product, ignored or still suggested change nothing; a suggested row blocks applying. Applying
   * an applied list again returns what it did then (CA-V08-3). The cost is per the supplier's unit
   * and kept per base unit.
   */
  async apply(companyId: string, supplierId: string, listId: string, userId: string) {
    const db = this.prismaFactory.forCompany(companyId);
    return db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "ImportacionListaProveedor" WHERE "businessId" = ${companyId} AND "id" = ${listId} FOR UPDATE`;
      const list = await this.listOrFail(tx as unknown as Scoped, supplierId, listId);
      if (list.estado === 'APLICADA') return this.viewOf(list);
      if (list.estado !== 'REVISION') throw new ConflictException('Esta lista fue descartada.');
      const rows = list.renglones as unknown as ListRow[];
      const pending = pendingRows(rows);
      if (pending > 0) {
        throw new BadRequestException(
          pending === 1
            ? 'Queda un renglón sugerido por nombre: confirmalo o ignoralo antes de aplicar.'
            : `Quedan ${pending} renglones sugeridos por nombre: confirmalos o ignoralos antes de aplicar.`,
        );
      }
      let changed = 0;
      let linked = 0;
      for (const row of rows) {
        if (!row.productoId || (row.accion !== 'ACTUALIZAR' && row.accion !== 'VINCULAR')) continue;
        const perBase = new Prisma.Decimal(row.costo)
          .dividedBy(row.factor || 1)
          .toDecimalPlaces(4, Prisma.Decimal.ROUND_HALF_UP);
        const existing = await tx.productoProveedor.findFirst({
          where: { proveedorId: supplierId, productoId: row.productoId },
          select: { id: true },
        });
        if (existing) {
          await tx.productoProveedor.update({
            where: { id: existing.id },
            data: {
              costoUnitario: perBase,
              listaFecha: list.listaFecha,
              codigoProveedor: row.codigo,
            },
          });
          changed++;
        } else {
          await tx.productoProveedor.create({
            data: {
              businessId: companyId,
              productoId: row.productoId,
              proveedorId: supplierId,
              codigoProveedor: row.codigo,
              costoUnitario: perBase,
              listaFecha: list.listaFecha,
            } as Prisma.ProductoProveedorUncheckedCreateInput,
          });
          linked++;
        }
      }
      const result = { costosActualizados: changed, productosSumados: linked, ...summaryOf(rows) };
      const updated = await tx.importacionListaProveedor.update({
        where: { id: listId },
        data: {
          estado: 'APLICADA',
          aplicadaAt: new Date(),
          resultado: result as unknown as Prisma.InputJsonValue,
        },
      });
      await recordAudit(tx, companyId, userId, {
        accion: 'LISTA_PROVEEDOR_APLICADA',
        entidad: 'ImportacionListaProveedor',
        entidadId: listId,
        despues: { proveedorId: supplierId, listaFecha: list.listaFecha, ...result },
      });
      return this.viewOf(updated);
    });
  }

  /** Leaves a list in review without applying it. */
  async discard(companyId: string, supplierId: string, listId: string) {
    const db = this.prismaFactory.forCompany(companyId);
    return db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "ImportacionListaProveedor" WHERE "businessId" = ${companyId} AND "id" = ${listId} FOR UPDATE`;
      const list = await this.listOrFail(tx as unknown as Scoped, supplierId, listId);
      if (list.estado === 'APLICADA') throw new ConflictException('Esta lista ya se aplicó.');
      const updated = await tx.importacionListaProveedor.update({
        where: { id: listId },
        data: { estado: 'DESCARTADA' },
      });
      return this.viewOf(updated);
    });
  }
}
