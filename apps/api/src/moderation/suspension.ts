import { ConflictException } from '@nestjs/common';
import type { Prisma, PrismaClient } from '@prisma/client';

/**
 * OR-B4-065 — what Wapsell suspends after a report, as the rest of the API asks about it.
 *
 * A suspended store leaves the public side of Wapsell (its page, its products, the search, new
 * customers and new orders). Its panel, the orders in progress and the chats of its customers go
 * on, so nobody who paid is left without an answer. A suspended product is never published (CHECK
 * `Producto_suspendido`). A suspended creator is `NetworkProfile.estado = 'SUSPENDIDO'`.
 */
export const STORE_ON = {
  suspendidaAt: null,
  // OR-B4-074: 7 days without paying the plan pause the store the same way.
  pausadaPorPagoAt: null,
} satisfies Prisma.EmpresaWhereInput;

/** What anyone may see of a store's products: active, published, and the store not suspended. */
export const PUBLIC_PRODUCT = {
  activo: true,
  publicado: true,
  // Owner 2026-12-25: nothing is shown without a photo; a published product without one stays
  // out of sight until it gets one.
  ProductoFoto: { some: {} },
  Empresa: STORE_ON,
} satisfies Prisma.ProductoWhereInput;

/** To a customer. */
export const STORE_SUSPENDED = 'Esta tienda está suspendida y no toma pedidos nuevos.';
export const STORE_SUSPENDED_SIGN_UP =
  'Esta tienda está suspendida: por ahora no suma clientes nuevos.';

/**
 * OR-B4-074: the store's plan went 7 days unpaid. The customer never learns why: the words say only
 * that it is not available for now.
 */
export const STORE_PAUSED = 'Esta tienda no está tomando pedidos por ahora.';
export const STORE_PAUSED_SIGN_UP = 'Esta tienda no está sumando clientes nuevos por ahora.';

/** To the store's team, when it writes to someone it has nothing in progress with. */
export const STORE_CANNOT_WRITE =
  'Tu tienda está suspendida: solo podés escribirle a quien tiene un pedido en curso o te escribió después de la suspensión.';

export const STORE_CANNOT_CONTACT =
  'Tu tienda está suspendida: por ahora no podés escribirles a creadores nuevos.';

/** To a creator. */
export const CREATOR_CANNOT_WRITE =
  'Wapsell suspendió tu perfil de creador: podés leer tus chats, pero no escribir.';

/** To the store's team, when it publishes a product Wapsell suspended. */
export const productSuspended = (reason: string | null | undefined) =>
  `Wapsell suspendió este producto y no se puede publicar.${reason ? ` Motivo: ${reason}` : ''}`;

/** Someone who is not a customer yet comes to the store: a suspended one takes nobody new. */
export async function assertTakesCustomers(
  db: Pick<PrismaClient, 'empresa'>,
  businessId: string,
): Promise<void> {
  const suspended = await db.empresa.count({
    where: { id: businessId, suspendidaAt: { not: null } },
  });
  if (suspended) throw new ConflictException(STORE_SUSPENDED_SIGN_UP);
  // OR-B4-074: paused for its unpaid plan, with words that never say why.
  const paused = await db.empresa.count({
    where: { id: businessId, pausadaPorPagoAt: { not: null } },
  });
  if (paused) throw new ConflictException(STORE_PAUSED_SIGN_UP);
}
