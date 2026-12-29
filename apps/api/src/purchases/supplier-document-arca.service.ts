import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import type { ConstatacionArca } from '@prisma/client';
import { ArcaWscdcClient, type Constatacion } from '../arca/arca-wscdc.client';
import { receiptTypeCode } from '../arca/arca-wscdc';
import { CompanyScopedPrismaService } from '../prisma/company-scoped-prisma.service';
import { argentinaDay } from '../sales/sale-daily-counters';

/** What ARCA said, kept on the document. */
const STATE: Record<Constatacion['kind'], ConstatacionArca> = {
  verified: 'VERIFICADA',
  rejected: 'RECHAZADA',
  unavailable: 'SIN_CONSULTAR',
};

/**
 * Plan v2 stage F — after a supplier's receipt is loaded, ARCA (WSCDC) is asked whether it is
 * registered and authorized, and the answer stays on the document: «Verificada en ARCA»,
 * «Rechazada en ARCA» with ARCA's observations, or «Sin consultar» with the reason. It never
 * blocks nor undoes the load (Owner, 2026-12-29: «no bloquees nada»): stock, debt and costs stay.
 * Remitos, letter X and receipts printed without authorization are not asked.
 */
@Injectable()
export class SupplierDocumentArcaService {
  private readonly logger = new Logger(SupplierDocumentArcaService.name);

  constructor(
    private readonly prismaFactory: CompanyScopedPrismaService,
    private readonly wscdc: ArcaWscdcClient,
  ) {}

  /** After the load answered: the person is not kept waiting for ARCA. */
  checkLater(companyId: string, documentId: string): void {
    this.check(companyId, documentId).catch((error) =>
      this.logger.warn(
        JSON.stringify({
          event: 'purchases.arca.check.failed',
          documentId,
          error: String(error).slice(0, 200),
        }),
      ),
    );
  }

  /** «Consultar en ARCA» again, or the check after the load. Null when it is not asked. */
  async check(companyId: string, documentId: string, supplierId?: string) {
    const db = this.prismaFactory.forCompany(companyId);
    const doc = await db.documentoProveedor.findFirst({
      where: { id: documentId, ...(supplierId ? { proveedorId: supplierId } : {}) },
      include: { Proveedor: { select: { cuit: true } } },
    });
    if (!doc) throw new NotFoundException('Documento no encontrado');
    const tipo = receiptTypeCode(doc.tipo, doc.letra);
    if (!tipo || doc.sinAutorizacion) return null;

    const cuit = (doc.Proveedor.cuit ?? '').replace(/\D/g, '');
    const cae = doc.cae ?? '';
    let answer: Constatacion;
    if (!cae) answer = { kind: 'unavailable', reason: 'Falta el CAE para consultarla en ARCA' };
    else if (cuit.length !== 11)
      answer = {
        kind: 'unavailable',
        reason: 'Falta el CUIT del proveedor para consultarla en ARCA',
      };
    else
      answer = await this.wscdc.check({
        cuitEmisor: cuit,
        puntoVenta: doc.puntoVenta,
        tipo,
        numero: doc.numero,
        fecha: argentinaDay(doc.fecha),
        importe: Number(doc.importe),
        cae,
      });
    const detalle =
      answer.kind === 'unavailable'
        ? answer.reason
        : answer.notes.join(' · ').slice(0, 1000) || null;
    const saved = await db.documentoProveedor.update({
      where: { id: doc.id },
      data: {
        arcaConstatacion: STATE[answer.kind],
        arcaConstatadaEn: new Date(),
        arcaDetalle: detalle,
      },
      select: { arcaConstatacion: true, arcaConstatadaEn: true, arcaDetalle: true },
    });
    return arcaView(saved);
  }
}

export function arcaView(doc: {
  arcaConstatacion: ConstatacionArca | null;
  arcaConstatadaEn: Date | null;
  arcaDetalle: string | null;
}) {
  return doc.arcaConstatacion
    ? { estado: doc.arcaConstatacion, consultadaEn: doc.arcaConstatadaEn, detalle: doc.arcaDetalle }
    : null;
}
