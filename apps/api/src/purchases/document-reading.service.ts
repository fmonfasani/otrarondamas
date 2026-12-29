import {
  BadRequestException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { CompanyScopedPrismaService } from '../prisma/company-scoped-prisma.service';
import { AiReadingsService } from '../ai/ai-readings.service';
import type { AiFile, AiFileType } from '../ai/ai-provider';
import { argentinaDay } from '../sales/sale-daily-counters';
import { DocumentLoadingService } from './document-loading.service';
import { MAX_SHEETS, SHEET_MAX_BYTES, sniffSheet } from './supplier-document-files.service';
import {
  READING_INSTRUCTIONS,
  READING_SCHEMA,
  cleanReading,
  netPrice,
  type ReadHeader,
} from './document-reading';
import { receiverStatus } from './cuit';
import { SupplierQuantityFormatService } from './supplier-quantity-format.service';
import { boxSizeFromDescription, quantityMeanings, unitCostOf, unitsOf } from './quantity-format';

type Db = ReturnType<CompanyScopedPrismaService['forCompany']>;

/** Words of a company name that say nothing about which one it is. */
const NAME_NOISE = new Set([
  'SOCIEDAD',
  'ANONIMA',
  'RESPONSABILIDAD',
  'LIMITADA',
  'DISTRIBUIDORA',
  'COMERCIAL',
]);

const AI_TYPES = new Set<AiFileType>(['image/jpeg', 'image/png', 'image/webp', 'application/pdf']);

/**
 * SSD-PROC-DOC-001 E2 (D-DOC-05, PR-DOC-02): reads the lines of a supplier's document from its
 * photos with the shared AI, then matches each line like DOC-V03 does by hand. Nothing is saved
 * but the reading's log: the person reviews the lines and confirms with the E1 load.
 */
@Injectable()
export class DocumentReadingService {
  constructor(
    private readonly prismaFactory: CompanyScopedPrismaService,
    private readonly readings: AiReadingsService,
    private readonly loading: DocumentLoadingService,
    private readonly formats: SupplierQuantityFormatService,
  ) {}

  /** The sheets as the AI reads them: what their bytes say they are, never the browser. */
  static filesOf(uploads: Express.Multer.File[] | undefined): AiFile[] {
    const files = uploads ?? [];
    if (files.length === 0) throw new BadRequestException('Elegí la foto o el PDF del documento.');
    if (files.length > MAX_SHEETS)
      throw new BadRequestException(`Van hasta ${MAX_SHEETS} hojas por documento.`);
    return files.map((file) => {
      if (file.size > SHEET_MAX_BYTES)
        throw new BadRequestException('Cada hoja puede pesar hasta 10 MB.');
      const kind = sniffSheet(file.buffer);
      if (!kind || !AI_TYPES.has(kind.mimeType as AiFileType)) {
        throw new BadRequestException('Las hojas tienen que ser fotos (JPG, PNG o WebP) o un PDF.');
      }
      return { mimeType: kind.mimeType as AiFileType, data: file.buffer };
    });
  }

  async read(
    companyId: string,
    userId: string,
    supplierId: string | null,
    uploads: Express.Multer.File[] | undefined,
  ) {
    return this.readFiles(companyId, userId, supplierId, DocumentReadingService.filesOf(uploads));
  }

  /** The sheets already checked: from an upload, or from the «Por revisar» tray (stage G). */
  async readFiles(companyId: string, userId: string, supplierId: string | null, files: AiFile[]) {
    const db = this.prismaFactory.forCompany(companyId);
    // A chosen supplier first: a wrong one never spends a reading.
    if (supplierId) {
      const chosen = await db.proveedor.findUnique({
        where: { id: supplierId },
        select: { id: true },
      });
      if (!chosen) throw new NotFoundException('Proveedor no encontrado');
    }

    const result = await this.readings.read(
      companyId,
      userId,
      'DOCUMENTO_PROVEEDOR',
      { instructions: READING_INSTRUCTIONS, files, schema: READING_SCHEMA },
      (output) => cleanReading(output).renglones.length,
    );
    const reading = cleanReading(result.output);
    if (!reading.legible) {
      throw new UnprocessableEntityException({
        message: 'No se lee bien. Sacá otra foto con más luz y el papel derecho.',
        code: 'DOC_LECTURA_ILEGIBLE',
      });
    }
    const header = await this.headerOf(db, companyId, reading.encabezado);
    const supplier = supplierId ?? header.proveedor?.id ?? null;
    const matched = supplier
      ? await this.loading.match(
          companyId,
          supplier,
          reading.renglones.map((line) => ({
            codigo: line.codigo ?? undefined,
            descripcion: line.descripcion || undefined,
          })),
        )
      : reading.renglones.map(() => ({
          producto: null,
          via: null,
          sugerencias: [],
          combo: null,
          aviso: null,
        }));
    // D-DOC-07: each printed quantity in every format, and the units in the supplier's format.
    const formato = supplier ? await this.formats.current(db, supplier) : null;
    const productIds = matched.flatMap((m) => (m.producto ? [m.producto.id] : []));
    const boxes = supplier
      ? await this.formats.boxSizes(db, supplier, productIds)
      : new Map<string, number>();
    return {
      preciosSinIva: reading.preciosSinIva,
      total: reading.total,
      impuestosInternos: reading.impuestosInternos,
      percepciones: reading.percepciones,
      netoNoGravado: reading.netoNoGravado,
      exento: reading.exento,
      ivas: reading.ivas,
      percepcionesDetalle: reading.percepcionesDetalle,
      ...header,
      formato: formato ? { cantidad: formato.cantidad, origen: formato.origen } : null,
      renglones: reading.renglones.map((line, i) => {
        const product = matched[i].producto;
        const porBulto =
          (product ? boxes.get(product.id) : undefined) ?? boxSizeFromDescription(line.descripcion);
        const cantidades = quantityMeanings(line.cantidadTexto, porBulto);
        const cantidad = unitsOf(cantidades, formato?.cantidad ?? null, line.cantidad);
        // A box price over loose units (Delinter) becomes the cost of one unit.
        const cost = unitCostOf(cantidad, netPrice(line), line.importe, porBulto);
        return {
          ...line,
          cantidad,
          cantidadIA: line.cantidad,
          porBulto,
          cantidades,
          costoUnitario: cost?.costo ?? null,
          precioPorBulto: cost?.precioPorBulto ?? false,
          ...matched[i],
        };
      }),
      lectura: {
        proveedor: result.provider,
        modelo: result.model,
        cupoRestante: result.cupoRestante,
      },
    };
  }

  /**
   * The header read from the photo, like the ARCA QR gives it (D-DOC-05): the supplier is the one
   * with the issuer's CUIT (BR-DOC-001). If the AI took the Business's own CUIT as the issuer's,
   * the other CUIT printed is the supplier's. Without a CUIT (a remito X), up to 3 suppliers whose
   * name shares a word with the issuer's are suggested; none is chosen.
   */
  private async headerOf(db: Db, companyId: string, read: ReadHeader) {
    const business = await db.empresa.findUnique({
      where: { id: companyId },
      select: { cuit: true },
    });
    const own = business?.cuit ?? null;
    const issuer = read.cuitEmisor && read.cuitEmisor !== own ? read.cuitEmisor : null;
    const cuit =
      issuer ?? (read.cuitEmisor === own && read.cuitReceptor !== own ? read.cuitReceptor : null);
    // The AI took the Business's CUIT as the issuer's: then the Business is the receiver.
    const swapped = !!own && read.cuitEmisor === own;
    const cuitReceptor = swapped ? own : read.cuitReceptor;
    const encabezado = { ...read, cuitEmisor: cuit, cuitReceptor };
    const view = { id: true, nombre: true, activo: true } as const;
    const proveedor = cuit ? await db.proveedor.findFirst({ where: { cuit }, select: view }) : null;
    const words = (read.nombreEmisor ?? '')
      .split(/[^\p{L}\p{N}]+/u)
      .filter((w) => w.length >= 4 && !NAME_NOISE.has(w.toUpperCase()));
    const parecidos =
      proveedor || cuit || words.length === 0
        ? []
        : await db.proveedor.findMany({
            where: {
              activo: true,
              OR: words.map((w) => ({ nombre: { contains: w, mode: 'insensitive' as const } })),
            },
            select: view,
            take: 3,
          });
    const { tipo, letra, puntoVenta, numero } = read;
    const repeated =
      proveedor && tipo && letra && puntoVenta !== null && numero !== null
        ? await db.documentoProveedor.findFirst({
            where: { proveedorId: proveedor.id, tipo, letra, puntoVenta, numero },
            select: { id: true, createdAt: true },
          })
        : null;
    return {
      encabezado,
      receptor: receiverStatus(own, cuitReceptor),
      proveedor,
      parecidos,
      repetido: repeated ? { id: repeated.id, fecha: argentinaDay(repeated.createdAt) } : null,
    };
  }
}
