import { Injectable } from '@nestjs/common';
import { visibleBranchIds } from '../branches/branch-scope';
import { valuationCost } from '../catalog/product-cost';
import { inTransitByProduct } from '../inventory/stock-in-transit';
import { CompanyScopedPrismaService } from '../prisma/company-scoped-prisma.service';
import { assertNoPersonDimension } from './process-indicators';
import { profitability } from './profitability';
import { lineAmount, ReportsService } from './reports.service';

const DAY_MS = 24 * 60 * 60 * 1000;
/** PostgreSQL takes a limited number of parameters in one query. */
const CHUNK = 5000;

/**
 * Rentabilidad (SSD-RNT-001): read only. «Sold» is the same set as Reportes (BR-FIN-023) and the
 * cost comes from the stock movements. Every query is scoped by the Business.
 */
@Injectable()
export class ProfitabilityService {
  constructor(
    private readonly prismaFactory: CompanyScopedPrismaService,
    private readonly reports: ReportsService,
  ) {}

  /** The stock movements of these sales and orders: out is positive, back is negative. */
  private async exitsOf(companyId: string, operationIds: string[]) {
    const exits: Array<{ productoId: string; cantidad: number; costoUnitario: number | null }> = [];
    for (let i = 0; i < operationIds.length; i += CHUNK) {
      const rows = await this.prismaFactory.forCompany(companyId).movimientoStock.findMany({
        where: {
          businessId: companyId,
          referenciaId: { in: operationIds.slice(i, i + CHUNK) },
        },
        select: { productoId: true, tipoMovimiento: true, cantidad: true, costoUnitario: true },
      });
      for (const row of rows) {
        exits.push({
          productoId: row.productoId,
          cantidad: Number(row.cantidad) * (row.tipoMovimiento === 'SALIDA' ? 1 : -1),
          costoUnitario: row.costoUnitario === null ? null : Number(row.costoUnitario),
        });
      }
    }
    return exits;
  }

  async report(companyId: string, desde: string, hasta: string) {
    const { from, to } = this.reports.range(desde, hasta);
    const db = this.prismaFactory.forCompany(companyId);
    const [sold, products, lots, onTheWay, returned] = await Promise.all([
      this.reports.totals(companyId, from, to),
      db.producto.findMany({
        where: { businessId: companyId },
        select: {
          id: true,
          nombre: true,
          costo: true,
          costoPromedio: true,
          Familia: { select: { nombre: true } },
        },
      }),
      db.lote.findMany({
        where: { businessId: companyId, cantidad: { gt: 0 } },
        select: { productoId: true, cantidad: true },
      }),
      // BR-SUC-037: what a branch sent and nobody received yet is still its stock.
      inTransitByProduct(db, { originBranches: visibleBranchIds(companyId) }),
      // What customers brought back and went to the stock again (devoluciones.service.ts).
      db.movimientoStock.findMany({
        where: {
          businessId: companyId,
          tipoMovimiento: 'ENTRADA',
          causa: 'DEVOLUCION',
          createdAt: { gte: from, lt: to },
        },
        select: { cantidad: true, costoUnitario: true },
      }),
    ]);
    const stock = new Map([...onTheWay].map(([id, units]) => [id, Number(units)]));
    for (const lot of lots) {
      stock.set(lot.productoId, (stock.get(lot.productoId) ?? 0) + Number(lot.cantidad));
    }
    const result = profitability({
      operaciones: sold.tx.map((t) => ({
        id: t.id,
        total: t.total,
        lines: t.lines.map((l) => ({
          productoId: l.productoId,
          cantidad: Number(l.cantidad),
          importe: lineAmount(l),
        })),
      })),
      salidas: await this.exitsOf(
        companyId,
        sold.tx.map((t) => t.id),
      ),
      productos: products.map((p) => ({
        id: p.id,
        nombre: p.nombre,
        categoria: p.Familia.nombre,
        costo: Number(valuationCost(p)),
        stock: stock.get(p.id) ?? 0,
      })),
      devoluciones: sold.devoluciones,
      costoReingresado: returned.reduce(
        (sum, m) => sum + Number(m.cantidad) * Number(m.costoUnitario ?? 0),
        0,
      ),
      dias: Math.round((to.getTime() - from.getTime()) / DAY_MS),
    });
    return assertNoPersonDimension({ desde, hasta, ...result });
  }
}
