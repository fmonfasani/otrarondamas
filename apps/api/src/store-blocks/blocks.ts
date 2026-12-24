import type { Prisma, PrismaClient } from '@prisma/client';

/**
 * OR-B4-065 «Bloquear» — what the rest of the API asks about a block, all in one place.
 *
 * A person who blocked a store does not get its messages: each one is written with the ids of who
 * had it blocked then (`Message.retenidoPara`) and stays hidden from them for good. The store is
 * never told: to it, the message was sent and not read. Notices of an order always arrive.
 *
 * A block is the buyer's (in every account of theirs in that store, and as a creator) or, without
 * a Wapsell account, of the store's own customer.
 */
type Db = Prisma.TransactionClient | PrismaClient;

/** To whoever writes to a store they blocked. */
export const YOU_BLOCKED_THIS_STORE =
  'Bloqueaste a esta tienda. Desbloqueala si querés escribirle.';
/** In «Tu carrito», where the reason not to pay goes. */
export const CART_OF_BLOCKED = 'Bloqueaste a esta tienda.';

const blocking = (comercioId: string) => ({ TiendaBloqueada: { some: { comercioId } } });

/** The accounts of a store whose person blocked it. */
export const blockedByCustomer = (comercioId: string) =>
  ({
    OR: [blocking(comercioId), { Comprador: blocking(comercioId) }],
  }) satisfies Prisma.ClienteWhereInput;

/** The people (creators) who blocked a store. */
export const blockedByPerson = (comercioId: string) =>
  ({ Comprador: blocking(comercioId) }) satisfies Prisma.UserWhereInput;

/** The messages a reader may see: `readerId` is a Cliente or a creator's User; the team sees all. */
export const shownTo = (readerId: string | null | undefined): Prisma.MessageWhereInput =>
  readerId ? { NOT: { retenidoPara: { has: readerId } } } : {};

/** Who of a conversation blocked the store: what it writes now is not for them. */
export async function blockersIn(
  db: Db,
  { conversationId, businessId }: { conversationId: string; businessId: string },
): Promise<string[]> {
  const rows = await db.conversationParticipant.findMany({
    where: {
      conversationId,
      businessId,
      leftAt: null,
      removedAt: null,
      userId: null,
      OR: [
        { Cliente: blockedByCustomer(businessId) },
        { ExternalUser: blockedByPerson(businessId) },
      ],
    },
    select: { customerId: true, externalUserId: true },
  });
  return rows.flatMap((row) => row.customerId ?? row.externalUserId ?? []);
}

/** Which of these customers blocked the store. */
export async function customersBlocking(
  db: Db,
  businessId: string,
  customerIds: string[],
): Promise<Set<string>> {
  if (customerIds.length === 0) return new Set();
  const rows = await db.cliente.findMany({
    where: { id: { in: customerIds }, businessId, ...blockedByCustomer(businessId) },
    select: { id: true },
  });
  return new Set(rows.map((row) => row.id));
}

export async function customerBlocks(db: Db, businessId: string, customerId: string) {
  return (await customersBlocking(db, businessId, [customerId])).has(customerId);
}

export async function personBlocks(db: Db, businessId: string, userId: string) {
  return (await db.user.count({ where: { id: userId, ...blockedByPerson(businessId) } })) > 0;
}

/** The stores a buyer blocked, also with an account of a store they joined to theirs later. */
export const blocksOfBuyer = (compradorId: string) =>
  ({
    OR: [{ compradorId }, { Cliente: { compradorId } }],
  }) satisfies Prisma.TiendaBloqueadaWhereInput;
