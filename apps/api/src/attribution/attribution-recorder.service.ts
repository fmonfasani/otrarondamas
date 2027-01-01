import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { CompanyScopedPrismaService } from '../prisma/company-scoped-prisma.service';
import { PrismaService } from '../prisma/prisma.service';
import { balanceOf, takenOff } from './attribution-amounts';
import { AttributionUpkeepService } from './attribution-upkeep.service';

const SWEEP_MS = 30_000;
const BATCH = 200;

type NewSale = {
  ventaId: string;
  businessId: string;
  codeId: string;
  creadorUserId: string;
  total: Prisma.Decimal;
  createdAt: Date;
};
type Reversal = {
  recordId: string;
  businessId: string;
  motivo: 'ANULACION' | 'DEVOLUCION';
  origenId: string;
  /** Products returned; for a voided sale, everything. */
  devuelto: Prisma.Decimal;
  /** Nothing of the sale stands: voided, or every unit returned. */
  todo: boolean;
};

/**
 * SSD-ATR-001, plan B of D-RED-17 (there is no outbox yet) — turns the captures into attributions by
 * reading the ERP's own tables, which it never writes. It looks for what is still to be done (a sale
 * with a capture and no record; a voided sale or a processed return with no adjustment) instead of
 * keeping a mark by date: a sale that commits late is never skipped, and doing it twice changes
 * nothing. Only finding them needs the system client (ADR-DAT-019); each write is inside its business.
 */
@Injectable()
export class AttributionRecorderService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(AttributionRecorderService.name);
  private timer?: ReturnType<typeof setInterval>;
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly prismaFactory: CompanyScopedPrismaService,
    private readonly upkeep: AttributionUpkeepService,
  ) {}

  onModuleInit() {
    this.timer = setInterval(() => void this.tick(), SWEEP_MS);
    this.timer.unref?.();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  /** One pass: new sales first, so a sale already voided gets its record and then its reversal. */
  async tick() {
    if (this.running) return;
    this.running = true;
    try {
      await this.upkeep.run();
      await this.recordSales();
      await this.recordReversals();
    } catch (error) {
      this.warn('attribution.sweep.failed', error);
    } finally {
      this.running = false;
    }
  }

  /**
   * BR-ATR-007 and BR-ATR-008: sales with a capture (their own, or their order's) and no record. The
   * creator's own purchases are left out, and so are those of a creator whose account is gone.
   */
  async recordSales(): Promise<number> {
    const sales = await this.prisma.$queryRaw<NewSale[]>`
      SELECT s."ventaId", s."businessId", s."codeId", k."creadorUserId", s."total", s."createdAt"
      FROM (
        SELECT v."id" AS "ventaId", v."businessId", c."codeId", v."total", v."createdAt", v."clienteId"
        FROM "AttributionCapture" c
        JOIN "Venta" v ON v."businessId" = c."businessId" AND v."id" = c."origenId"
        WHERE c."origenTipo" = 'VENTA'
        UNION ALL
        SELECT v."id", v."businessId", c."codeId", v."total", v."createdAt", v."clienteId"
        FROM "AttributionCapture" c
        JOIN "Venta" v ON v."businessId" = c."businessId" AND v."pedidoId" = c."origenId"
        WHERE c."origenTipo" = 'PEDIDO'
      ) s
      JOIN "AttributionCode" k ON k."businessId" = s."businessId" AND k."id" = s."codeId"
      WHERE NOT EXISTS (SELECT 1 FROM "AttributionRecord" r
                        WHERE r."businessId" = s."businessId" AND r."ventaId" = s."ventaId")
        AND NOT EXISTS (SELECT 1 FROM "Cliente" cl JOIN "Comprador" b ON b."id" = cl."compradorId"
                        WHERE cl."id" = s."clienteId" AND b."userId" = k."creadorUserId")
        AND NOT EXISTS (SELECT 1 FROM "NetworkProfile" p
                        WHERE p."userId" = k."creadorUserId" AND p."estado" = 'ANONIMIZADO')
      ORDER BY s."createdAt", s."ventaId"
      LIMIT ${BATCH}`;
    let recorded = 0;
    for (const sale of sales) {
      try {
        const { count } = await this.prismaFactory
          .forCompany(sale.businessId)
          .attributionRecord.createMany({
            data: [
              {
                businessId: sale.businessId,
                ventaId: sale.ventaId,
                codeId: sale.codeId,
                creadorUserId: sale.creadorUserId,
                // D-ATR-04 A: `total` is the products net of discounts; the delivery fee is apart.
                montoAtribuido: sale.total,
                eventId: `venta:${sale.ventaId}`,
                // The period of an attribution is the sale's, not when this pass found it.
                createdAt: sale.createdAt,
              },
            ],
            skipDuplicates: true,
          });
        recorded += count;
      } catch (error) {
        this.warn('attribution.record.failed', error, sale.businessId);
      }
    }
    return recorded;
  }

  /** BR-ATR-010/011, D-ATR-11 A: voided sales, and returns PROCESADA that did give something back. */
  async recordReversals(): Promise<number> {
    const due = await this.prisma.$queryRaw<Reversal[]>`
      SELECT r."id" AS "recordId", r."businessId", 'ANULACION' AS "motivo", v."id" AS "origenId",
             r."montoAtribuido" AS "devuelto", true AS "todo", v."anuladaAt" AS "cuando"
      FROM "AttributionRecord" r
      JOIN "Venta" v ON v."businessId" = r."businessId" AND v."id" = r."ventaId"
      WHERE r."estado" = 'VIGENTE' AND v."estado" = 'ANULADA'
      UNION ALL
      SELECT r."id", r."businessId", 'DEVOLUCION', d."id", d."montoTotal",
             NOT EXISTS (
               SELECT 1 FROM "VentaItem" i
               WHERE i."businessId" = r."businessId" AND i."ventaId" = r."ventaId"
                 AND i."cantidad" > (
                   SELECT COALESCE(SUM(di."cantidad"), 0)
                   FROM "DevolucionClienteItem" di
                   JOIN "DevolucionCliente" dd ON dd."id" = di."devolucionClienteId"
                   JOIN "Reembolso" rr ON rr."devolucionClienteId" = dd."id"
                   WHERE di."ventaItemId" = i."id" AND dd."estado" = 'PROCESADA'
                     AND rr."estado" <> 'RECHAZADO')),
             d."fechaProcesada"
      FROM "AttributionRecord" r
      JOIN "DevolucionCliente" d ON d."businessId" = r."businessId" AND d."ventaId" = r."ventaId"
      JOIN "Reembolso" b ON b."devolucionClienteId" = d."id"
      WHERE r."estado" = 'VIGENTE' AND d."estado" = 'PROCESADA' AND b."estado" <> 'RECHAZADO'
        AND (d."montoTotal" > 0 OR r."montoAtribuido" = 0)
        AND NOT EXISTS (SELECT 1 FROM "AttributionAdjustment" a
                        WHERE a."businessId" = r."businessId" AND a."eventId" = 'devolucion:' || d."id")
      ORDER BY "cuando" NULLS LAST, "origenId"
      LIMIT ${BATCH}`;
    let applied = 0;
    for (const reversal of due) {
      try {
        if (await this.reverse(reversal)) applied += 1;
      } catch (error) {
        this.warn('attribution.reversal.failed', error, reversal.businessId);
      }
    }
    return applied;
  }

  private reverse(r: Reversal): Promise<boolean> {
    const { businessId, recordId } = r;
    return this.prismaFactory.forCompany(businessId).$transaction(async (tx) => {
      // §30: the balance is read with the record locked, so two returns cannot both take the same.
      await tx.$queryRaw`SELECT "id" FROM "AttributionRecord"
        WHERE "businessId" = ${businessId} AND "id" = ${recordId} FOR UPDATE`;
      const record = await tx.attributionRecord.findFirst({
        where: { id: recordId, estado: 'VIGENTE' },
        select: { montoAtribuido: true, AttributionAdjustment: { select: { monto: true } } },
      });
      if (!record) return false;
      const eventId = `${r.motivo.toLowerCase()}:${r.origenId}`;
      if (await tx.attributionAdjustment.count({ where: { eventId } })) return false;
      const left = balanceOf(record.montoAtribuido, record.AttributionAdjustment);
      const taken = takenOff(left, r);
      if (taken.gt(0)) {
        await tx.attributionAdjustment.create({
          data: {
            businessId,
            recordId,
            motivo: r.motivo,
            origenId: r.origenId,
            monto: taken.negated(),
            eventId,
          },
        });
      }
      if (taken.gte(left)) {
        await tx.attributionRecord.updateMany({
          where: { id: recordId },
          data: { estado: 'REVERTIDA' },
        });
      }
      return true;
    });
  }

  private warn(event: string, error: unknown, businessId?: string) {
    this.logger.warn(
      JSON.stringify({
        event,
        businessId,
        error: error instanceof Error ? error.message.slice(0, 200) : 'desconocido',
      }),
    );
  }
}
