import { Prisma, type PrismaClient } from '@prisma/client';

/**
 * SSD-IAM-002 (D-RED-03, Owner 2026-12-17) — one person, one `User`.
 *
 * A buyer gets a `User` once their email is proven. Such a «person-only» User has no staff
 * account (`usuarioId` null) and no Membership: it opens nothing in the panel (staff sign in
 * through `Usuario`). When that person later registers a Business or accepts an invitation, those
 * flows take this same User instead of creating a second one (D-IAM2 option A, 2026-12-17).
 */

type Db = Prisma.TransactionClient;

/** A concurrent request joined the buyer first. */
class BuyerAlreadyJoined extends Error {}

/** The person-only User with this email, if any: no staff account and no Membership. */
export function findPersonOnlyUser(db: Db, email: string) {
  return db.user.findFirst({
    where: {
      email: { equals: email.trim(), mode: 'insensitive' },
      usuarioId: null,
      Membership: { none: {} },
    },
    select: { id: true },
  });
}

/** Whether this email already belongs to someone's staff account (not a person-only User). */
export async function emailHasStaffUser(db: Db, email: string): Promise<boolean> {
  const user = await db.user.findFirst({
    where: {
      email: { equals: email.trim(), mode: 'insensitive' },
      OR: [{ usuarioId: { not: null } }, { Membership: { some: {} } }],
    },
    select: { id: true },
  });
  return Boolean(user);
}

/**
 * The staff User for a new staff account: the person-only User with this email becomes it, or a
 * new User is created (what every staff flow did before).
 */
export async function claimStaffUser(
  db: Db,
  input: { email: string; nombre: string; usuarioId: string },
) {
  const person = await findPersonOnlyUser(db, input.email);
  if (person) {
    return db.user.update({ where: { id: person.id }, data: { usuarioId: input.usuarioId } });
  }
  return db.user.create({
    data: { email: input.email, nombre: input.nombre, usuarioId: input.usuarioId },
  });
}

/**
 * After the buyer's email is proven: joins them to a new User when nobody has that email yet.
 * If a User already has it (someone's staff account), nothing is joined: that person confirms
 * through «Login por rol» (BR-IAM2-003, never joined without proof). Returns the buyer's userId.
 */
export async function ensureBuyerPerson(
  prisma: Pick<PrismaClient, '$transaction'>,
  buyer: { id: string; email: string; nombre: string; userId: string | null },
): Promise<string | null> {
  if (buyer.userId) return buyer.userId;
  try {
    return await prisma.$transaction(async (tx) => {
      const taken = await tx.user.findFirst({
        where: { email: { equals: buyer.email, mode: 'insensitive' } },
        select: { id: true },
      });
      if (taken) return null;
      const user = await tx.user.create({
        data: { email: buyer.email, nombre: buyer.nombre },
        select: { id: true },
      });
      const joined = await tx.comprador.updateMany({
        where: { id: buyer.id, userId: null },
        data: { userId: user.id },
      });
      // Joined meanwhile by another request: undo this User with the rest of the transaction.
      if (joined.count !== 1) throw new BuyerAlreadyJoined();
      return user.id;
    });
  } catch (error) {
    // Someone took the email, or joined the buyer, at the same moment: leave it as it was.
    if (error instanceof BuyerAlreadyJoined) return null;
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      return null;
    }
    throw error;
  }
}
