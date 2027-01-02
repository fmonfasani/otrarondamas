import { Prisma } from '@prisma/client';

type Tx = { $queryRaw: (query: Prisma.Sql) => Prisma.PrismaPromise<unknown> };

/**
 * D-CAT-08 A — products and presentations share one barcode space per business, held by two
 * tables. Inside the writing transaction, two writers of the same code of the same business wait
 * for each other until commit, so the check of the other table sees what the first one wrote.
 */
export async function lockBarcode(tx: Tx, businessId: string, gtin: string | null | undefined) {
  if (!gtin) return;
  const key = `codigo-barras:${businessId}:${gtin}`;
  await tx.$queryRaw(
    Prisma.sql`SELECT 1 AS ok FROM pg_advisory_xact_lock(hashtextextended(${key}, 0))`,
  );
}
