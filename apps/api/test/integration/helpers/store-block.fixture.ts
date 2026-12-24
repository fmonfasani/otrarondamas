import type { PrismaService } from '../../../src/prisma/prisma.service';

/** The creator (a person) blocked this business, from the buyer account their session is. */
export async function blockStoreAsCreator(
  prisma: PrismaService,
  userId: string,
  comercioId: string,
) {
  const buyer = await prisma.comprador.upsert({
    where: { userId },
    update: {},
    create: { userId, email: `bloquea-${userId}@example.test`, nombre: 'Bloquea' },
    select: { id: true },
  });
  await prisma.tiendaBloqueada.create({ data: { compradorId: buyer.id, comercioId } });
}

/** The blocks of these people, and the buyer accounts they were made from. */
export const deleteBlockingCreators = (prisma: PrismaService, userIds: string[]) =>
  prisma.comprador.deleteMany({ where: { userId: { in: userIds } } });
