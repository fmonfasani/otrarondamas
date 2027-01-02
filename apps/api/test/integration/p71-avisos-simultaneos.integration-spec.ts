import { randomUUID } from 'node:crypto';
import { CustomerNoticeService } from '../../src/customer-notices/customer-notice.service';
import { createBusinessWithOwner } from '../../src/platform-admin/create-business';
import { PrismaService } from '../../src/prisma/prisma.service';
import { deleteMessagingOf } from './helpers/store-catalog.fixture';

/**
 * Notices of one customer that leave at the same moment (order rejected + money returned) all reach
 * their conversation: the one that loses its place in it is tried again.
 */
describe('P71 — avisos simultáneos al cliente', () => {
  const suffix = randomUUID().slice(0, 8);
  let prisma: PrismaService;
  let shop = '';
  let customer = '';

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    const made = await prisma.$transaction((tx) =>
      createBusinessWithOwner(tx, {
        nombre: `P71 ${suffix}`,
        slug: `p71-${suffix}`,
        ownerNombre: 'Owner',
        ownerEmail: `p71-owner-${suffix}@example.test`,
      }),
    );
    shop = made.businessId;
    customer = (
      await prisma.cliente.create({
        data: { businessId: shop, nombre: 'Ana', email: `p71-ana-${suffix}@example.test` },
        select: { id: true },
      })
    ).id;
  }, 60000);

  afterAll(async () => {
    const mine = { where: { businessId: shop } };
    const users = await prisma.usuario.findMany({ ...mine, select: { id: true } });
    await deleteMessagingOf(prisma, [shop]);
    await prisma.auditLog.deleteMany(mine);
    await prisma.cliente.deleteMany(mine);
    await prisma.membership.deleteMany(mine);
    await prisma.userEmpresa.deleteMany(mine);
    await prisma.user.deleteMany({ where: { usuarioId: { in: users.map((u) => u.id) } } });
    await prisma.usuario.deleteMany(mine);
    await prisma.rolNegocioPermiso.deleteMany(mine);
    await prisma.rolNegocio.deleteMany(mine);
    await prisma.caja.deleteMany(mine);
    await prisma.empresa.deleteMany({ where: { id: shop } });
    await prisma.$disconnect();
  });

  it('none is lost and none is repeated, with one conversation for all', async () => {
    const notices = new CustomerNoticeService(prisma);
    // Pairs, like rejected + refunded: several rounds, since each pair may or may not overlap.
    const pairs = Array.from({ length: 15 }, (_, i) => [`${i}-rechazo`, `${i}-reembolso`]);
    for (const pair of pairs) {
      await Promise.all(pair.map((key) => notices.notify(shop, customer, key, `Aviso ${key}`)));
    }
    // The same notice again never repeats the message.
    await Promise.all(pairs[0].map((key) => notices.notify(shop, customer, key, 'Otra vez')));
    const messages = await prisma.message.findMany({
      where: { businessId: shop },
      select: { clientMessageId: true, conversationId: true },
    });
    const byName = (x: string, y: string) => x.localeCompare(y);
    expect(messages.map((m) => m.clientMessageId).sort(byName)).toEqual(pairs.flat().sort(byName));
    expect(new Set(messages.map((m) => m.conversationId)).size).toBe(1);
  }, 60000);
});
