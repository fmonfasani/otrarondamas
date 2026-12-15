import type { AuthenticatedUser } from '../../src/auth/auth.types';
import { BusinessContextService } from '../../src/business-context/business-context.service';
import { MembershipService } from '../../src/membership/membership.service';
import type { MessagingGateway } from '../../src/messaging/messaging.gateway';
import { MessagingService } from '../../src/messaging/messaging.service';
import { ScheduledMessagesSender } from '../../src/messaging/scheduled-messages.sender';
import { PrismaService } from '../../src/prisma/prisma.service';
import { deleteMessagingOf } from './helpers/store-catalog.fixture';

/**
 * Composer stage 2 (Owner, 2026-12-10): the customer and the team write a message now and the
 * chat sends it later. Real context resolution (membership, customer), real database.
 */
describe('P31 — mensajes programados', () => {
  let prisma: PrismaService;
  let messaging: MessagingService;
  let sender: ScheduledMessagesSender;
  const published: unknown[] = [];
  let company: string;
  let legacy: string;
  let user: string;
  let customer: string;
  let customerAuth: AuthenticatedUser;
  let staffAuth: AuthenticatedUser;
  const minutes = (n: number) => new Date(Date.now() + n * 60_000);

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    messaging = new MessagingService(
      prisma,
      new BusinessContextService(new MembershipService(prisma), prisma),
    );
    sender = new ScheduledMessagesSender(messaging, {
      publishMessageCreated: (m: unknown) => published.push(m),
    } as unknown as MessagingGateway);
    const suffix = Date.now();
    company = (
      await prisma.empresa.create({
        data: { nombre: `P31 ${suffix}`, slug: `p31-${suffix}`, configuracion: {} },
      })
    ).id;
    legacy = (
      await prisma.usuario.create({
        data: { businessId: company, nombre: 'Equipo P31', email: `p31-${suffix}@example.test` },
      })
    ).id;
    user = (
      await prisma.user.create({
        data: { email: `p31-${suffix}@example.test`, nombre: 'Equipo P31', usuarioId: legacy },
      })
    ).id;
    await prisma.membership.create({
      data: { userId: user, businessId: company, role: 'OWNER', status: 'ACTIVE' },
    });
    customer = (
      await prisma.cliente.create({
        data: { businessId: company, nombre: 'Ana P31', email: `ana-p31-${suffix}@example.test` },
      })
    ).id;
    customerAuth = { id: customer, type: 'cliente', businessId: company } as AuthenticatedUser;
    staffAuth = { id: legacy, type: 'usuario', businessId: company } as AuthenticatedUser;
  });

  afterAll(async () => {
    await prisma.scheduledMessage.deleteMany({ where: { businessId: company } });
    await deleteMessagingOf(prisma, [company]);
    await prisma.membership.deleteMany({ where: { businessId: company } });
    await prisma.user.deleteMany({ where: { id: user } });
    await prisma.cliente.deleteMany({ where: { businessId: company } });
    await prisma.usuario.deleteMany({ where: { businessId: company } });
    await prisma.empresa.deleteMany({ where: { id: company } });
    await prisma.$disconnect();
  });

  it('checks the time and keeps each author to their own messages', async () => {
    await expect(
      messaging.scheduleMessage(customerAuth, null, 'hola', minutes(0.5)),
    ).rejects.toThrow('1 minuto');
    await expect(
      messaging.scheduleMessage(customerAuth, null, 'hola', minutes(91 * 24 * 60)),
    ).rejects.toThrow('90 días');

    const mine = await messaging.scheduleMessage(
      customerAuth,
      null,
      ' *Hola*, paso a las 18 ',
      minutes(2),
    );
    expect(mine).toMatchObject({ content: '*Hola*, paso a las 18', estado: 'PENDIENTE' });
    // The team answers in the same conversation, once it is a participant of it.
    await prisma.conversationParticipant.create({
      data: { conversationId: mine.conversationId, businessId: company, userId: user },
    });
    const theirs = await messaging.scheduleMessage(
      staffAuth,
      mine.conversationId,
      'Te esperamos',
      minutes(3),
    );

    expect((await messaging.listScheduled(customerAuth, null)).map((s) => s.id)).toEqual([mine.id]);
    expect(
      (await messaging.listScheduled(staffAuth, mine.conversationId)).map((s) => s.id),
    ).toEqual([theirs.id]);
    // Nobody cancels someone else's.
    await expect(messaging.cancelScheduled(customerAuth, theirs.id)).rejects.toThrow('ya salió');
  });

  it('sends what is due once, as its author, in real time', async () => {
    const due = minutes(5);
    const sent = await sender.sendDue(due);
    expect(sent).toBe(2);
    const rows = await prisma.scheduledMessage.findMany({
      where: { businessId: company },
      orderBy: { sendAt: 'asc' },
    });
    expect(rows.map((r) => r.estado)).toEqual(['ENVIADO', 'ENVIADO']);
    const messages = await prisma.message.findMany({
      where: { id: { in: rows.map((r) => r.messageId ?? '') } },
      orderBy: { sequence: 'asc' },
    });
    expect(messages.map((m) => [m.content, m.authorCustomerId, m.authorUserId])).toEqual([
      ['*Hola*, paso a las 18', customer, null],
      ['Te esperamos', null, user],
    ]);
    expect(published).toHaveLength(2);

    // A second sweep finds nothing, and sending one again does not duplicate it.
    expect(await sender.sendDue(due)).toBe(0);
    await messaging.sendScheduled(rows[0].id);
    expect(
      await prisma.message.count({ where: { clientMessageId: `programado-${rows[0].id}` } }),
    ).toBe(1);
  });

  it('cancels, and sends nothing for a customer who is no longer active', async () => {
    const cancelled = await messaging.scheduleMessage(customerAuth, null, 'no va', minutes(2));
    await expect(messaging.cancelScheduled(customerAuth, cancelled.id)).resolves.toEqual({
      cancelado: true,
    });
    const blocked = await messaging.scheduleMessage(customerAuth, null, 'tampoco', minutes(2));
    await prisma.cliente.update({ where: { id: customer }, data: { activo: false } });

    expect(await sender.sendDue(minutes(5))).toBe(0);
    const states = await prisma.scheduledMessage.findMany({
      where: { id: { in: [cancelled.id, blocked.id] } },
      select: { id: true, estado: true },
    });
    expect(Object.fromEntries(states.map((s) => [s.id, s.estado]))).toEqual({
      [cancelled.id]: 'CANCELADO',
      [blocked.id]: 'FALLIDO',
    });
    expect(await prisma.message.count({ where: { content: 'tampoco' } })).toBe(0);
  });
});
