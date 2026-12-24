import { Injectable } from '@nestjs/common';
import { EstadoPedido } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { brandOf, publicBrand } from '../negocio/marca';
import { StoreCatalogService } from '../store/store-catalog.service';
import { blocksOfBuyer } from '../store-blocks/blocks';
import { MAX_INBOX } from './buyer-chats.service';

/** Orders read per store: enough for «recent» and to count what the customer buys again. */
const ORDERS_PER_STORE = 30;
const MAX_RECENT = 20;
const MAX_FREQUENT = 12;
const ITEMS_SHOWN = 3;

type Tienda = { nombre: string; slug: string; marca: ReturnType<typeof publicBrand> };

export type RecentPurchase = {
  id: string;
  numero: number | null;
  estado: EstadoPedido;
  total: string;
  creadoAt: string;
  tienda: Tienda;
  items: Array<{ producto: string; cantidad: string }>;
  cantidadItems: number;
};

/** «Frecuente» = bought in two or more orders that were not cancelled. Not the same as a favorite. */
export type FrequentProduct = {
  productoId: string;
  nombre: string;
  tienda: Tienda;
  veces: number;
  ultimaAt: string;
  /** It can be bought today. */
  disponible: boolean;
  /** Today's price and photo, never the old order's; null when the store could not be read. */
  precio: string | null;
  foto: string | null;
};

type Account = {
  id: string;
  businessId: string;
  esMayorista: boolean;
  Empresa: { nombre: string; slug: string | null; configuracion: unknown };
};

/**
 * Inicio I05 (Owner, 2026-12-10) — the buyer's purchases in every store, read-only.
 *
 * Same isolation as the chat inbox: the buyer's store accounts are found with the system client
 * (ADR-DAT-019 allowlist), and every following read is pinned to that account's own business and
 * customer id, so a row only carries what that store already shows this customer.
 */
@Injectable()
export class BuyerPurchasesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly catalog: StoreCatalogService,
  ) {}

  async purchases(
    compradorId: string,
  ): Promise<{ recientes: RecentPurchase[]; frecuentes: FrequentProduct[] }> {
    const accounts = await this.prisma.cliente.findMany({
      where: { compradorId, activo: true, Empresa: { interno: false } },
      select: {
        id: true,
        businessId: true,
        esMayorista: true,
        Empresa: {
          select: {
            nombre: true,
            slug: true,
            configuracion: true,
            TiendaBloqueada: { where: blocksOfBuyer(compradorId), select: { id: true } },
          },
        },
      },
      take: MAX_INBOX,
    });
    const perStore = await Promise.all(accounts.map((a) => this.store(a)));
    // OR-B4-065: a store they blocked keeps their purchases, and offers them nothing.
    const offering = perStore.filter((_, i) => accounts[i].Empresa.TiendaBloqueada.length === 0);
    const recientes = perStore
      .flatMap((s) => s.recientes)
      .sort((a, b) => b.creadoAt.localeCompare(a.creadoAt))
      .slice(0, MAX_RECENT);
    const frecuentes = offering
      .flatMap((s) => s.frecuentes)
      .sort((a, b) => b.veces - a.veces || b.ultimaAt.localeCompare(a.ultimaAt))
      .slice(0, MAX_FREQUENT);
    return { recientes, frecuentes: await this.today(accounts, frecuentes) };
  }

  /** OR-B4-063: price, photo and stock of the day, so «+» adds them straight to the cart. */
  private async today(accounts: Account[], products: FrequentProduct[]) {
    const today = new Map<string, Pick<FrequentProduct, 'disponible' | 'precio' | 'foto'>>();
    for (const account of accounts) {
      const picks = products
        .filter((p) => p.tienda.slug === account.Empresa.slug)
        .map(({ productoId }) => ({ productoId, presentacionId: null, cantidad: 1 }));
      if (picks.length === 0) continue;
      const lines = await this.catalog
        .cartLines(account.businessId, picks, {
          publicOnly: true,
          wholesale: account.esMayorista,
        })
        .catch(() => null);
      if (!lines) continue;
      for (const { productoId } of picks) {
        const line = lines.find((l) => l.productoId === productoId);
        today.set(productoId, {
          disponible: line?.estado === 'OK',
          precio: line?.precio ?? null,
          foto: line?.foto ?? null,
        });
      }
    }
    return products.map((p) => ({ ...p, ...today.get(p.productoId) }));
  }

  private async store(
    account: Account,
  ): Promise<{ recientes: RecentPurchase[]; frecuentes: FrequentProduct[] }> {
    if (!account.Empresa.slug) return { recientes: [], frecuentes: [] };
    const tienda: Tienda = {
      nombre: account.Empresa.nombre,
      slug: account.Empresa.slug,
      marca: publicBrand(brandOf(account.Empresa.configuracion as never)),
    };
    const pedidos = await this.prisma.pedido.findMany({
      where: { businessId: account.businessId, clienteId: account.id },
      select: {
        id: true,
        numero: true,
        estado: true,
        total: true,
        costoEnvio: true,
        createdAt: true,
        PedidoItem: {
          where: { businessId: account.businessId },
          select: {
            productoId: true,
            cantidad: true,
            Producto: { select: { nombre: true, activo: true, publicado: true } },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: ORDERS_PER_STORE,
    });

    const recientes: RecentPurchase[] = pedidos.map((p) => ({
      id: p.id,
      numero: p.numero,
      estado: p.estado,
      total: p.total.add(p.costoEnvio).toFixed(2),
      creadoAt: p.createdAt.toISOString(),
      tienda,
      items: p.PedidoItem.slice(0, ITEMS_SHOWN).map((i) => ({
        producto: i.Producto.nombre,
        cantidad: i.cantidad.toString(),
      })),
      cantidadItems: p.PedidoItem.length,
    }));

    const counts = new Map<string, FrequentProduct>();
    for (const p of pedidos) {
      if (p.estado === EstadoPedido.CANCELADO || p.estado === EstadoPedido.RECHAZADO) continue;
      const inOrder = new Set<string>();
      for (const i of p.PedidoItem) {
        if (inOrder.has(i.productoId)) continue;
        inOrder.add(i.productoId);
        const prev = counts.get(i.productoId);
        if (prev) prev.veces += 1;
        else
          counts.set(i.productoId, {
            productoId: i.productoId,
            nombre: i.Producto.nombre,
            tienda,
            veces: 1,
            ultimaAt: p.createdAt.toISOString(),
            disponible: i.Producto.activo && i.Producto.publicado,
            precio: null,
            foto: null,
          });
      }
    }
    return { recientes, frecuentes: [...counts.values()].filter((f) => f.veces >= 2) };
  }
}
