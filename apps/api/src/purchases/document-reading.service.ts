import {
  BadRequestException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { CompanyScopedPrismaService } from '../prisma/company-scoped-prisma.service';
import { AiReadingsService } from '../ai/ai-readings.service';
import type { AiFile, AiFileType } from '../ai/ai-provider';
import { DocumentLoadingService } from './document-loading.service';
import { MAX_SHEETS, SHEET_MAX_BYTES, sniffSheet } from './supplier-document-files.service';
import { READING_INSTRUCTIONS, READING_SCHEMA, cleanReading } from './document-reading';
import { SupplierQuantityFormatService } from './supplier-quantity-format.service';
import { boxSizeFromDescription, quantityMeanings, unitCostOf, unitsOf } from './quantity-format';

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
    supplierId: string,
    uploads: Express.Multer.File[] | undefined,
  ) {
    const files = DocumentReadingService.filesOf(uploads);
    // The supplier first: a wrong one never spends a reading.
    const supplier = await this.prismaFactory
      .forCompany(companyId)
      .proveedor.findUnique({ where: { id: supplierId }, select: { id: true } });
    if (!supplier) throw new NotFoundException('Proveedor no encontrado');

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
    const matched = await this.loading.match(
      companyId,
      supplierId,
      reading.renglones.map((line) => ({
        codigo: line.codigo ?? undefined,
        descripcion: line.descripcion || undefined,
      })),
    );
    // D-DOC-07: each printed quantity in every format, and the units in the supplier's format.
    const db = this.prismaFactory.forCompany(companyId);
    const formato = await this.formats.current(db, supplierId);
    const productIds = matched.flatMap((m) => (m.producto ? [m.producto.id] : []));
    const boxes = await this.formats.boxSizes(db, supplierId, productIds);
    return {
      preciosSinIva: reading.preciosSinIva,
      total: reading.total,
      formato: formato ? { cantidad: formato.cantidad, origen: formato.origen } : null,
      renglones: reading.renglones.map((line, i) => {
        const product = matched[i].producto;
        const porBulto =
          (product ? boxes.get(product.id) : undefined) ?? boxSizeFromDescription(line.descripcion);
        const cantidades = quantityMeanings(line.cantidadTexto, porBulto);
        const cantidad = unitsOf(cantidades, formato?.cantidad ?? null, line.cantidad);
        // A box price over loose units (Delinter) becomes the cost of one unit.
        const cost = unitCostOf(cantidad, line.precioUnitario, line.importe, porBulto);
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
}
