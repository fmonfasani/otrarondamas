import type { StoreCustomer } from './customer-session.server';
import { personCall, type Buyer } from './buyer-session.server';

/** OR-B4-065 «Bloquear» — the API calls, through the door of whoever is asking. */
export type BlockStatus = {
  tienda: { nombre: string; slug: string };
  bloqueada: boolean;
  /** Orders on their way: their notices still arrive. */
  pedidosEnCurso: number;
};

export type Blocker = { jwt: string; door: string };

export const asBuyer = (buyer: Buyer, slug: string): Blocker => ({
  jwt: buyer.jwt,
  door: `/auth/comprador/bloqueos/${encodeURIComponent(slug)}`,
});

export const asCustomer = (customer: StoreCustomer, slug: string): Blocker => ({
  jwt: customer.jwt,
  door: `/${encodeURIComponent(slug)}/tienda/bloqueo`,
});

export const blockCall = ({ jwt, door }: Blocker, method: 'GET' | 'PUT' | 'DELETE' = 'GET') => personCall<BlockStatus>(door, { method, jwt });

/** Whether who is looking at a store blocked it. Without an answer the store opens as always. */
export async function hasBlocked(who: { customer: StoreCustomer | null; buyer: Buyer | null }, slug: string): Promise<boolean> {
  const blocker = (who.customer && asCustomer(who.customer, slug)) ?? (who.buyer && asBuyer(who.buyer, slug));
  if (!blocker) return false;
  const status = await blockCall(blocker);
  return status.ok && status.data.bloqueada === true;
}
