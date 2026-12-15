import type { AuthenticatedUser } from '../../src/auth/auth.types';
import { BusinessContextService } from '../../src/business-context/business-context.service';
import { MembershipService } from '../../src/membership/membership.service';
import { MessagingService } from '../../src/messaging/messaging.service';
import { PrismaService } from '../../src/prisma/prisma.service';
import { deleteMessagingOf } from './helpers/store-catalog.fixture';

/**
 * Composer stage 2 (Owner, 2026-12-10): the business posts a poll in a chat, everyone in it votes,
 * and each screen sees the counts and its own vote. Real context resolution, real database.
 */
describe('P32 — encuestas en el chat', () => {
  let prisma: PrismaService;
  let messaging: MessagingService;
  let company: string;
  let legacy: string;
  let user: string;
  let customer: string;
  let conversation: string;
  let customerAuth: AuthenticatedUser;
  let staffAuth: AuthenticatedUser;
  let suffix: number;

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    messaging = new MessagingService(
      prisma,
      new BusinessContextService(new MembershipService(prisma), prisma),
    );
    suffix = Date.now();
    company = (
      await prisma.empresa.create({
        data: { nombre: `P32 ${suffix}`, slug: `p32-${suffix}`, configuracion: {} },
      })
    ).id;
    legacy = (
      await prisma.usuario.create({
        data: { businessId: company, nombre: 'Equipo P32', email: `p32-${suffix}@example.test` },
      })
    ).id;
    user = (
      await prisma.user.create({
        data: { email: `p32-${suffix}@example.test`, nombre: 'Equipo P32', usuarioId: legacy },
      })
    ).id;
    await prisma.membership.create({
      data: { userId: user, businessId: company, role: 'OWNER', status: 'ACTIVE' },
    });
    customer = (
      await prisma.cliente.create({
        data: { businessId: company, nombre: 'Ana P32', email: `ana-p32-${suffix}@example.test` },
      })
    ).id;
    customerAuth = { id: customer, type: 'cliente', businessId: company } as AuthenticatedUser;
    staffAuth = { id: legacy, type: 'usuario', businessId: company } as AuthenticatedUser;
    // The customer's chat with the store, and the team in it.
    await messaging.scheduleMessage(
      customerAuth,
      null,
      'abre el chat',
      new Date(Date.now() + 120_000),
    );
    conversation = (
      await prisma.scheduledMessage.findFirstOrThrow({ where: { businessId: company } })
    ).conversationId;
    await prisma.conversationParticipant.create({
      data: { conversationId: conversation, businessId: company, userId: user },
    });
  });

  afterAll(async () => {
    await deleteMessagingOf(prisma, [company]);
    await prisma.membership.deleteMany({ where: { businessId: company } });
    await prisma.user.deleteMany({ where: { id: user } });
    await prisma.cliente.deleteMany({ where: { businessId: company } });
    await prisma.usuario.deleteMany({ where: { businessId: company } });
    await prisma.empresa.deleteMany({ where: { id: company } });
    await prisma.$disconnect();
  });

  it('only the team posts a poll, with 2 to 10 different options', async () => {
    const base = { clientMessageId: `p32-x-${suffix}`, question: '¿Qué sabor?' };
    await expect(
      messaging.createPoll(customerAuth, conversation, { ...base, options: ['A', 'B'] }),
    ).rejects.toThrow('Solo el negocio');
    await expect(
      messaging.createPoll(staffAuth, conversation, { ...base, options: ['Solo una'] }),
    ).rejects.toThrow('de 2 a 10');
    await expect(
      messaging.createPoll(staffAuth, conversation, { ...base, options: ['Menta', 'menta '] }),
    ).rejects.toThrow('repetidas');
  });

  it('everyone votes, a single-choice poll keeps one, and each sees counts and their own vote', async () => {
    const { message, pollId } = await messaging.createPoll(staffAuth, conversation, {
      clientMessageId: `p32-1-${suffix}`,
      question: '¿Qué sabor querés?',
      options: ['Menta', 'Limón', 'Naranja'],
    });
    expect(message.content).toBe('📊 ¿Qué sabor querés?');
    // A retry of the same post gives the same poll.
    const again = await messaging.createPoll(staffAuth, conversation, {
      clientMessageId: `p32-1-${suffix}`,
      question: '¿Qué sabor querés?',
      options: ['Menta', 'Limón', 'Naranja'],
    });
    expect(again.pollId).toBe(pollId);

    const [poll] = await messaging.listPolls(customerAuth, null);
    const [menta, limon] = poll.opciones.map((o) => o.id);
    await expect(messaging.votePoll(customerAuth, pollId, [menta, limon])).rejects.toThrow(
      'una sola opción',
    );
    await messaging.votePoll(customerAuth, pollId, [menta]);
    await messaging.votePoll(customerAuth, pollId, [limon]); // changes their mind
    await messaging.votePoll(staffAuth, pollId, [limon]);

    const seenByCustomer = (await messaging.listPolls(customerAuth, null))[0];
    expect(seenByCustomer).toMatchObject({
      pregunta: '¿Qué sabor querés?',
      multiple: false,
      votantes: 2,
    });
    expect(seenByCustomer.opciones.map((o) => [o.texto, o.votos])).toEqual([
      ['Menta', 0],
      ['Limón', 2],
      ['Naranja', 0],
    ]);
    expect(seenByCustomer.misVotos).toEqual([limon]);
    expect((await messaging.listPolls(staffAuth, conversation))[0].misVotos).toEqual([limon]);

    // An empty choice takes the vote back.
    await messaging.votePoll(customerAuth, pollId, []);
    expect((await messaging.listPolls(customerAuth, null))[0].misVotos).toEqual([]);
  });

  it('a multiple-choice poll takes several, and nobody votes options of another poll', async () => {
    const { pollId } = await messaging.createPoll(staffAuth, conversation, {
      clientMessageId: `p32-2-${suffix}`,
      question: '¿Qué días te sirven?',
      options: ['Lunes', 'Martes', 'Miércoles'],
      multiple: true,
    });
    const polls = await messaging.listPolls(customerAuth, null);
    const pick = (match: (p: (typeof polls)[number]) => boolean) => {
      const found = polls.find(match);
      if (!found) throw new Error('poll not listed');
      return found;
    };
    const multi = pick((p) => p.id === pollId);
    const other = pick((p) => p.id !== pollId);
    await messaging.votePoll(customerAuth, pollId, [multi.opciones[0].id, multi.opciones[2].id]);
    const after = await messaging.listPolls(customerAuth, null);
    expect(after.find((p) => p.id === pollId)?.misVotos).toHaveLength(2);
    await expect(messaging.votePoll(customerAuth, pollId, [other.opciones[0].id])).rejects.toThrow(
      'Opción inválida',
    );
  });
});
