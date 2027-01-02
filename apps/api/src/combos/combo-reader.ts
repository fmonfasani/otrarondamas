import { Prisma } from '@prisma/client';
import type { CompanyScopedPrismaService } from '../prisma/company-scoped-prisma.service';
import { lotsOf, storeStock, type StockOf } from '../branches/branch-stock';
import { reservedByProduct } from '../inventory/reservations';
import { STORE_PHOTO_SELECT, storePhotoRef } from '../catalog/product-photos';
import {
  comboPrice,
  comboVigencia,
  combosInStock,
  savedPercent,
  separateTotal,
  type ComboInForce,
  type ComboVigencia,
} from './combo-price';

type CompanyScopedClient = ReturnType<CompanyScopedPrismaService['forCompany']>;
type CompanyScopedTx = Parameters<Parameters<CompanyScopedClient['$transaction']>[0]>[0];
/** The business's scoped client, or a transaction of it: both read combos the same way. */
type Reader = Pick<CompanyScopedTx, 'combo' | 'lote' | 'pedidoItem' | 'checkoutPedido'>;

export const COMBO_INCLUDE = {
  ComboComponente: {
    orderBy: { id: 'asc' },
    include: {
      Producto: {
        select: {
          id: true,
          nombre: true,
          codigoInterno: true,
          unidadBase: true,
          precioMinorista: true,
          costo: true,
          activo: true,
          publicado: true,
          suspendidoAt: true,
          ProductoFoto: { orderBy: { orden: 'asc' }, take: 1, select: STORE_PHOTO_SELECT },
        },
      },
    },
  },
} satisfies Prisma.ComboInclude;

export type ComboWithParts = Prisma.ComboGetPayload<{ include: typeof COMBO_INCLUDE }>;

const ZERO = new Prisma.Decimal(0);

/** Base units available now of each product: what the lots hold less what orders reserved. */
export async function availableUnits(
  db: Reader,
  of: StockOf,
  productIds: string[],
): Promise<Map<string, number>> {
  const available = new Map<string, number>();
  if (productIds.length === 0) return available;
  const batches = await db.lote.findMany({
    where: { productoId: { in: productIds }, ...lotsOf(of) },
    select: { productoId: true, cantidad: true },
  });
  for (const b of batches) {
    available.set(b.productoId, (available.get(b.productoId) ?? 0) + Number(b.cantidad));
  }
  const reserved = await reservedByProduct(db, of, productIds);
  for (const id of productIds) {
    available.set(id, Math.max(0, (available.get(id) ?? 0) - (reserved.get(id) ?? 0)));
  }
  return available;
}

const money = (d: Prisma.Decimal) => d.toFixed(2);

/** What the panel shows of a combo (SSD §24 ComboRow). Costs only for who may see them. */
export function comboRow(
  combo: ComboWithParts,
  available: ReadonlyMap<string, number>,
  now: Date,
  seesCost: boolean,
) {
  const parts = combo.ComboComponente.map((c) => ({
    productoId: c.productoId,
    cantidad: c.cantidad,
    precioLista: c.Producto.precioMinorista,
  }));
  const separate = separateTotal(parts);
  const price = comboPrice(combo, separate);
  const cost = combo.ComboComponente.reduce(
    (sum, c) => sum.plus(c.Producto.costo.times(c.cantidad)),
    ZERO,
  ).toDecimalPlaces(2);
  const profit = price.minus(cost);
  const vigencia: ComboVigencia = comboVigencia(combo, now);
  const aRevisar: string[] = [];
  if (price.gte(separate)) aRevisar.push('mas-caro');
  if (profit.lt(ZERO)) aRevisar.push('bajo-costo');
  if (combo.ComboComponente.some((c) => !c.Producto.activo || c.Producto.suspendidoAt)) {
    aRevisar.push('producto-inactivo');
  }
  return {
    id: combo.id,
    nombre: combo.nombre,
    descripcion: combo.descripcion,
    tipo: combo.tipo,
    precio: money(price),
    descuentoPorcentaje: savedPercent(price, separate),
    porcentajeGuardado: combo.descuentoPorcentaje?.toNumber() ?? null,
    estado: combo.estado,
    publicado: combo.publicado,
    vigencia,
    desde: combo.desde?.toISOString() ?? null,
    hasta: combo.hasta?.toISOString() ?? null,
    updatedAt: combo.updatedAt.toISOString(),
    precioPorSeparado: money(separate),
    ahorro: money(separate.minus(price).gt(ZERO) ? separate.minus(price) : ZERO),
    ...(seesCost
      ? {
          costo: money(cost),
          ganancia: money(profit),
          gananciaPorcentaje: cost.gt(ZERO)
            ? profit.times(100).dividedBy(cost).toDecimalPlaces(1).toNumber()
            : null,
        }
      : {}),
    alcanzan: combosInStock(combo.ComboComponente, available),
    aRevisar,
    componentes: combo.ComboComponente.map((c) => ({
      productoId: c.productoId,
      nombre: c.Producto.nombre,
      codigo: c.Producto.codigoInterno,
      cantidad: c.cantidad.toNumber(),
      unidadBase: c.Producto.unidadBase,
      precio: money(c.Producto.precioMinorista),
      ...(seesCost ? { costo: money(c.Producto.costo) } : {}),
      disponible: available.get(c.productoId) ?? 0,
      activo: c.Producto.activo && !c.Producto.suspendidoAt,
      fotoId: c.Producto.ProductoFoto[0]?.id ?? null,
    })),
  };
}

/** Where `now` falls inside the combo's days (BR-COMBO-007), as a Prisma filter. */
const inForce = (now: Date): Prisma.ComboWhereInput => ({
  estado: 'ACTIVO',
  // BR-COMBO-018: only a published combo is shown and charged in the store.
  publicado: true,
  AND: [
    { OR: [{ desde: null }, { desde: { lte: now } }] },
    { OR: [{ hasta: null }, { hasta: { gt: now } }] },
  ],
});

/**
 * BR-COMBO-010 — the combos in force that use only the given products, priced with today's list
 * prices, for the checkout to complete. Read through the business's scoped client.
 */
export async function currentCombos(
  db: Reader,
  productIds: readonly string[],
  now: Date = new Date(),
): Promise<ComboInForce[]> {
  if (productIds.length === 0) return [];
  const combos = await db.combo.findMany({
    where: {
      ...inForce(now),
      ComboComponente: {
        some: { productoId: { in: [...productIds] } },
        every: {
          productoId: { in: [...productIds] },
          Producto: { activo: true, suspendidoAt: null },
        },
      },
    },
    include: COMBO_INCLUDE,
  });
  return combos.map((combo) => {
    const componentes = combo.ComboComponente.map((c) => ({
      productoId: c.productoId,
      cantidad: c.cantidad,
      precioLista: c.Producto.precioMinorista,
    }));
    return {
      id: combo.id,
      nombre: combo.nombre,
      precio: comboPrice(combo, separateTotal(componentes)),
      componentes,
    };
  });
}

/**
 * BR-COMBO-008 — what the store shows: combos in force whose products are all published, with a
 * photo and for sale, cheaper than their products by themselves, and at least one in stock.
 */
export async function storeCombos(db: Reader, now: Date = new Date()) {
  const combos = await db.combo.findMany({
    where: {
      ...inForce(now),
      ComboComponente: {
        every: {
          Producto: {
            activo: true,
            publicado: true,
            suspendidoAt: null,
            ProductoFoto: { some: {} },
          },
        },
      },
    },
    include: COMBO_INCLUDE,
    orderBy: { createdAt: 'desc' },
    take: 50,
  });
  const ids = [...new Set(combos.flatMap((c) => c.ComboComponente.map((p) => p.productoId)))];
  const available = await storeStock((of) => availableUnits(db, of, ids));
  return combos
    .map((combo) => {
      const parts = combo.ComboComponente.map((c) => ({
        productoId: c.productoId,
        cantidad: c.cantidad,
        precioLista: c.Producto.precioMinorista,
      }));
      const separate = separateTotal(parts);
      const price = comboPrice(combo, separate);
      return {
        id: combo.id,
        nombre: combo.nombre,
        descripcion: combo.descripcion,
        precio: money(price),
        precioPorSeparado: money(separate),
        ahorro: money(separate.minus(price)),
        descuentoPorcentaje: savedPercent(price, separate),
        alcanzan: combosInStock(combo.ComboComponente, available),
        componentes: combo.ComboComponente.map((c) => ({
          productoId: c.productoId,
          nombre: c.Producto.nombre,
          cantidad: c.cantidad.toNumber(),
          precio: money(c.Producto.precioMinorista),
          foto: c.Producto.ProductoFoto[0] ? storePhotoRef(c.Producto.ProductoFoto[0]) : null,
        })),
      };
    })
    .filter((c) => c.componentes.length > 1 && Number(c.ahorro) > 0 && c.alcanzan > 0);
}
