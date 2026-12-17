/* eslint-disable @typescript-eslint/no-explicit-any -- Prisma's extension types do not compose
   across $extends calls on a generated client; the shapes are checked by the p50 RLS suite. */
import { Prisma, type PrismaClient } from '@prisma/client';

/**
 * SSD-PRF-001 / D-RED-05 — the person's lock, like `app.business_id` is the business's
 * (business-context.ts). Row-level security on the person tables (owner type P: NetworkProfile,
 * UserCapability, AliasHistorial) reads `app.user_id`. set_config(..., true) scopes it to the
 * current transaction, so a pooled connection never carries one person into the next request.
 */
export function setPerson(client: any, userId: string): Prisma.PrismaPromise<number> {
  return client.$executeRaw`SELECT set_config('app.user_id', ${userId}, true)`;
}

/** Outside a transaction, each operation runs in a short batch: set_config first, then the query. */
function personPerOperation(userId: string) {
  return Prisma.defineExtension((client) =>
    client.$extends({
      name: 'person-per-operation',
      query: {
        async $allOperations({ args, query }) {
          const [, result] = await client.$transaction([setPerson(client, userId), query(args)]);
          return result;
        },
      },
    }),
  );
}

/**
 * Interactive transactions fix the person once, when they begin, on a client without
 * personPerOperation (an inner short transaction would leave the interactive one).
 */
function personOnceInTransactions(userId: string, base: PrismaClient) {
  return Prisma.defineExtension((client) =>
    client.$extends({
      name: 'person-once-in-transactions',
      client: {
        $transaction(fn: unknown, options?: unknown) {
          if (typeof fn !== 'function') {
            throw new TypeError(
              'El cliente con filtro de persona no admite transacciones por lote: usá una transacción interactiva.',
            );
          }
          return (base as any).$transaction(async (tx: any) => {
            await setPerson(tx, userId);
            return (fn as (tx: unknown) => unknown)(tx);
          }, options);
        },
      },
    }),
  );
}

/** The client limited to one person by row-level security (connected as `wapsell_app`). */
export function forPersonWithRls(base: PrismaClient, userId: string): PrismaClient {
  if (!userId) throw new TypeError('Falta la persona.');
  return base
    .$extends(personPerOperation(userId))
    .$extends(personOnceInTransactions(userId, base)) as unknown as PrismaClient;
}
