import { createHash } from 'node:crypto';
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
  type AnalyzedRow,
  type CategoryTree,
  type ProductColumn,
  type ProductChange,
  IMPORT_MAX_BYTES,
  MAX_IMPORT_ROWS,
  PRODUCT_COLUMNS,
  analyzeRow,
  cellText,
  columnOf,
  summarize,
} from './product-import';
import { type SheetCells, XlsxError, readXlsx, writeXlsx } from './xlsx';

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

/** The first bytes of an .xlsx (a ZIP file). */
const XLSX_MAGIC = Buffer.from([0x50, 0x4b, 0x03, 0x04]);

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
      6,
      'No',
      'Botella retornable',
      'Sí',
      'No',
    ];
    const categories: string[][] = [['familia', 'subfamilia', 'tipo', 'subtipo']];
    for (const family of tree)
      for (const subfamily of family.subfamilias)
        for (const type of subfamily.tipos)
          for (const subtype of type.subtipos)
            categories.push([family.nombre, subfamily.nombre, type.nombre, subtype.nombre]);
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
      ['La importación no cambia el stock ni crea compras.'],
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

  /** Reads and checks a spreadsheet; stores the analysis for review and confirmation. */
  async analyze(companyId: string, userId: string, file: { originalname: string; buffer: Buffer }) {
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
    const [tree, products] = await Promise.all([
      this.categoryTree(db),
      db.producto.findMany({ select: { codigoInterno: true } }),
    ]);
    const existing = new Set(products.map((p) => p.codigoInterno.toLowerCase()));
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
      rows.push(analyzeRow(number, read, tree, existing, seen));
    }
    if (rows.length === 0) throw new BadRequestException('La hoja PRODUCTOS no tiene productos.');

    const record = await db.importacionCatalogo.create({
      data: {
        empresaId: companyId,
        usuarioId: userId,
        archivoNombre: (file.originalname || 'importacion.xlsx').slice(0, 200),
        archivoHash: createHash('sha256').update(file.buffer).digest('hex'),
        resumen: summarize(rows),
        filas: rows as unknown as Prisma.InputJsonValue,
      },
    });
    return this.view(record);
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
  async confirm(companyId: string, userId: string, id: string) {
    const db = this.prismaFactory.forCompany(companyId);
    const record = await db.importacionCatalogo.findUnique({ where: { id } });
    if (!record) throw new NotFoundException('Importación no encontrada');
    if (record.estado === 'CONFIRMADA') return this.view(record);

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
    const done = await db.importacionCatalogo.update({
      where: { id },
      data: { estado: 'CONFIRMADA', confirmadaAt: new Date() },
    });
    return this.view(done);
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
      if (error instanceof BadRequestException) {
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
    const product = await tx.producto.create({
      data: {
        empresaId: companyId,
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
    // The code identifies the product; it is never changed by an import.
    const fields: Partial<ProductChange> = { ...change };
    delete fields.codigoInterno;
    const data: Prisma.ProductoUncheckedUpdateInput = {
      ...fields,
      ...flags,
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
    };
  }
}
