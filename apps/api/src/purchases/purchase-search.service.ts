import { Injectable } from '@nestjs/common';
import { CompanyScopedPrismaService } from '../prisma/company-scoped-prisma.service';
import { argentinaDay } from '../sales/sale-daily-counters';
import {
  searchDocuments,
  searchPayables,
  searchPurchases,
  searchSuppliers,
  type ProductNames,
} from './purchase-search';
import { documentLabel, dueGroup } from './supplier-documents';
import { CHARGES, DOCUMENTABLE, SupplierDocumentsService } from './supplier-documents.service';

type ScopedClient = ReturnType<CompanyScopedPrismaService['forCompany']>;
type Query = Record<string, unknown>;

const DOCUMENT_NUMBER = { tipo: true, letra: true, puntoVenta: true, numero: true } as const;

/** SSD-SRC-001 stage 3 — reads what each list of Compras searches, always of one Business. */
@Injectable()
export class PurchaseSearchService {
  constructor(
    private readonly prismaFactory: CompanyScopedPrismaService,
    private readonly documents: SupplierDocumentsService,
  ) {}

  /** The products ever bought: what the purchases and the documents can be found by. */
  private async boughtProducts(db: ScopedClient): Promise<ProductNames> {
    const products = await db.producto.findMany({
      where: { CompraItem: { some: {} } },
      select: { id: true, nombre: true, codigoInterno: true },
    });
    return new Map(products.map((p) => [p.id, { nombre: p.nombre, codigo: p.codigoInterno }]));
  }

  async purchases(companyId: string, query: Query) {
    const db = this.prismaFactory.forCompany(companyId);
    const [purchases, names] = await Promise.all([
      db.compra.findMany({
        select: {
          id: true,
          numero: true,
          numeroFactura: true,
          estado: true,
          total: true,
          saldo: true,
          totalPagado: true,
          fechaOrden: true,
          proveedorId: true,
          Proveedor: { select: { nombre: true } },
          CompraItem: { select: { productoId: true } },
          DocumentoProveedorCompra: {
            where: { reemplazadaAt: null },
            select: { DocumentoProveedor: { select: DOCUMENT_NUMBER } },
          },
        },
      }),
      this.boughtProducts(db),
    ]);
    const rows = purchases.map((p) => ({
      id: p.id,
      numero: p.numero,
      numeroFactura: p.numeroFactura,
      estado: p.estado,
      total: p.total.toNumber(),
      saldo: p.saldo.toNumber(),
      pagado: p.totalPagado.toNumber(),
      fecha: p.fechaOrden.getTime(),
      proveedorId: p.proveedorId,
      proveedor: p.Proveedor.nombre,
      productos: [...new Set(p.CompraItem.map((i) => i.productoId))],
      documentos: p.DocumentoProveedorCompra.map((a) => documentLabel(a.DocumentoProveedor)),
    }));
    return searchPurchases(rows, names, query);
  }

  async suppliers(companyId: string, query: Query) {
    const db = this.prismaFactory.forCompany(companyId);
    const [suppliers, bought, owed] = await Promise.all([
      db.proveedor.findMany({
        select: {
          id: true,
          nombre: true,
          cuit: true,
          condicionIva: true,
          plazoPagoDias: true,
          telefono: true,
          email: true,
          activo: true,
        },
      }),
      db.compra.groupBy({
        by: ['proveedorId'],
        where: { estado: { in: [...DOCUMENTABLE] } },
        _sum: { total: true },
        _count: { _all: true },
        _max: { fechaOrden: true },
      }),
      db.compra.groupBy({
        by: ['proveedorId'],
        // The same orders «A pagar» adds up.
        where: { estado: { in: [...DOCUMENTABLE] }, saldo: { gt: 0 } },
        _sum: { saldo: true },
      }),
    ]);
    const purchasesOf = new Map(bought.map((b) => [b.proveedorId, b]));
    const debtOf = new Map(owed.map((o) => [o.proveedorId, o._sum.saldo?.toNumber() ?? 0]));
    return searchSuppliers(
      suppliers.map((s) => {
        const b = purchasesOf.get(s.id);
        return {
          ...s,
          debe: debtOf.get(s.id) ?? 0,
          comprado: b?._sum.total?.toNumber() ?? 0,
          compras: b?._count._all ?? 0,
          ultimaCompra: b?._max.fechaOrden?.getTime() ?? null,
        };
      }),
      query,
    );
  }

  async supplierDocuments(companyId: string, query: Query) {
    const db = this.prismaFactory.forCompany(companyId);
    const [docs, names] = await Promise.all([
      db.documentoProveedor.findMany({
        select: {
          id: true,
          ...DOCUMENT_NUMBER,
          fecha: true,
          vencimiento: true,
          importe: true,
          cae: true,
          sinAutorizacion: true,
          arcaConstatacion: true,
          proveedorId: true,
          Proveedor: { select: { nombre: true } },
          _count: { select: { DocumentoProveedorAdjunto: true } },
          DocumentoProveedorCompra: {
            select: {
              reemplazadaAt: true,
              Compra: {
                select: { saldo: true, estado: true, CompraItem: { select: { productoId: true } } },
              },
            },
          },
        },
      }),
      this.boughtProducts(db),
    ]);
    const today = argentinaDay(new Date());
    const open = new Set<string>(DOCUMENTABLE);
    const rows = docs.map((d) => {
      const charged = d.DocumentoProveedorCompra.filter((a) => a.reemplazadaAt === null);
      const debe =
        CHARGES.has(d.tipo) && charged.length > 0
          ? charged.some((a) => open.has(a.Compra.estado) && a.Compra.saldo.greaterThan(0))
          : null;
      return {
        id: d.id,
        tipo: d.tipo,
        etiqueta: documentLabel(d),
        fecha: d.fecha.getTime(),
        vencimiento: d.vencimiento.getTime(),
        importe: d.importe.toNumber(),
        cae: d.cae,
        sinAutorizacion: d.sinAutorizacion,
        arca: d.arcaConstatacion,
        hojas: d._count.DocumentoProveedorAdjunto,
        proveedorId: d.proveedorId,
        proveedor: d.Proveedor.nombre,
        productos: [
          ...new Set(
            d.DocumentoProveedorCompra.flatMap((a) => a.Compra.CompraItem.map((i) => i.productoId)),
          ),
        ],
        debe,
        grupo: debe ? dueGroup(argentinaDay(d.vencimiento), today) : null,
      };
    });
    const { ids, ...found } = searchDocuments(rows, names, query);
    const [page, light] = [
      await this.documents.listAll(companyId, ids),
      new Map(rows.map((r) => [r.id, r])),
    ];
    const byId = new Map(page.map((d) => [d.id, d]));
    return {
      ...found,
      filas: ids.flatMap((id) => {
        const doc = byId.get(id);
        const { debe = null, grupo = null } = light.get(id) ?? {};
        return doc ? [{ ...doc, debe, grupo }] : [];
      }),
    };
  }

  async payables(companyId: string, query: Query) {
    const { hoy, ordenes } = await this.documents.payables(companyId);
    return { hoy, ...searchPayables(ordenes, query) };
  }
}
