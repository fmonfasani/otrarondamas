import { Injectable, UnprocessableEntityException } from '@nestjs/common';
import { recordAudit } from '../auditoria/audit-catalog';
import type { RoleHolder } from '../authorization/canonical-permissions';
import { canSeeCost } from '../catalog/cost-visibility';
import { writeXlsx } from '../catalog/import/xlsx';
import { valuationCost } from '../catalog/product-cost';
import { productSearchParams } from '../catalog/product-search';
import { ProductSearchService } from '../catalog/product-search.service';
import { oneOf } from '../search/list-search';
import {
  MAX_EXPORT_ROWS,
  PREVIEW_ROWS,
  exportCards,
  exportColumns,
  exportRows,
  type ExportLot,
} from './stock-export';

type ViewResult = Awaited<ReturnType<ProductSearchService['view']>>;
type Db = ViewResult['db'];

/** Argentina is UTC-3 all year. */
const dayInArgentina = (now: Date) =>
  new Date(now.getTime() - 3 * 3_600_000).toISOString().slice(0, 10);

/**
 * SSD-PINV-001 INV-V07 (D-PINV-04 B) — the stock in a spreadsheet, with the filters of the Stock
 * screen: it asks the same search, so the file has the same products (AC-1). Costs are read only
 * for who may see them (BR-PINV-008), and every download is recorded (BR-PINV-009).
 */
@Injectable()
export class StockExportService {
  constructor(private readonly productSearch: ProductSearchService) {}

  private async build(companyId: string, holder: RoleHolder, query: Record<string, unknown>) {
    const porLote = oneOf(query.porLote) === 'true';
    const view = await this.productSearch.view(companyId, holder, query, 'stock');
    const byId = new Map(view.rows.map((row) => [row.id, row]));
    const products = view.ids.flatMap((id) => byId.get(id) ?? []);
    const [costs, lots] = await Promise.all([
      canSeeCost(holder) ? this.costs(view.db) : undefined,
      porLote ? this.lots(view.db) : undefined,
    ]);
    return {
      porLote,
      view,
      columns: exportColumns(porLote, costs !== undefined),
      rows: exportRows(products, view.names, { lots, costs }),
      cards: exportCards(products, view.noticeDays ?? 0, costs),
    };
  }

  /** ADR-DAT-009: the average cost, or the last one before anything entered with a cost. */
  private async costs(db: Db) {
    const products = await db.producto.findMany({
      where: { activo: true },
      select: { id: true, costo: true, costoPromedio: true },
    });
    return new Map(products.map((p) => [p.id, valuationCost(p).toNumber()]));
  }

  /** The lots with units, what expires first on top. */
  private async lots(db: Db) {
    const lots = await db.lote.findMany({
      where: { cantidad: { not: 0 }, Producto: { activo: true } },
      select: {
        productoId: true,
        numeroLote: true,
        vencimiento: true,
        cantidad: true,
        Ubicacion: { select: { nombre: true } },
      },
      orderBy: [{ vencimiento: { sort: 'asc', nulls: 'last' } }, { createdAt: 'asc' }],
    });
    const byProduct = new Map<string, ExportLot[]>();
    for (const { productoId, Ubicacion, cantidad, ...lot } of lots) {
      const own = byProduct.get(productoId) ?? [];
      own.push({ ...lot, ubicacion: Ubicacion.nombre, cantidad: cantidad.toNumber() });
      byProduct.set(productoId, own);
    }
    return byProduct;
  }

  /** What the screen shows before downloading: the first rows, the cards and the filters. */
  async preview(companyId: string, holder: RoleHolder, query: Record<string, unknown>) {
    const { view, rows, columns, cards, porLote } = await this.build(companyId, holder, query);
    const { total, opciones, sugerencias } = view.resultados;
    return {
      total,
      opciones,
      sugerencias,
      porLote,
      tarjetas: cards,
      diasAnticipacion: view.noticeDays,
      columnas: columns.map((c) => c.titulo),
      filasArchivo: rows.length,
      maximo: MAX_EXPORT_ROWS,
      filas: rows.slice(0, PREVIEW_ROWS),
    };
  }

  async file(
    companyId: string,
    holder: RoleHolder,
    userId: string,
    query: Record<string, unknown>,
    now = new Date(),
  ) {
    const { view, rows, columns, porLote } = await this.build(companyId, holder, query);
    if (rows.length > MAX_EXPORT_ROWS) {
      const [asked, most] = [rows.length, MAX_EXPORT_ROWS].map((n) => n.toLocaleString('es-AR'));
      throw new UnprocessableEntityException(
        `El archivo tendría ${asked} filas y el máximo es ${most}. Filtrá, por ejemplo, por categoría y bajalo por partes.`,
      );
    }
    const file = writeXlsx([
      {
        name: 'STOCK',
        rows: [
          columns.map((c) => c.titulo),
          ...rows.map((row) => columns.map((c) => c.valor(row))),
        ],
        widths: columns.map((c) => c.ancho),
      },
    ]);
    // Recorded before it is handed over: without its record there is no file.
    await recordAudit(view.db, companyId, userId, {
      accion: 'STOCK_EXPORTADO',
      entidad: 'Producto',
      despues: { filtros: chosenFilters(query), porLote, filas: rows.length },
    });
    return { buffer: Buffer.from(file), nombre: `stock-${dayInArgentina(now)}.xlsx` };
  }
}

/** What was really filtering, as the search understood it: nothing else of the address is kept. */
export function chosenFilters(query: Record<string, unknown>): Record<string, unknown> {
  const { lists, q, precioMin, precioMax, alta, modificado, precioARevisar } = productSearchParams(
    query,
    'stock',
  );
  const all = {
    q,
    ...lists,
    precioMin,
    precioMax,
    alta,
    modificado,
    precioARevisar: precioARevisar || null,
  };
  return Object.fromEntries(Object.entries(all).filter(([, v]) => v !== null && v !== ''));
}
