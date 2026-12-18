import { forCompanyWithRls } from '../../src/prisma/business-context';
import { PrismaService } from '../../src/prisma/prisma.service';
import { TenantPrismaService } from '../../src/prisma/tenant-prisma.service';

/**
 * SSD-CRE-001 D-CRE-03 B — the third identity of the chat (a person of the Wapsell Red) at the
 * database: exactly one identity per participant / receipt / star / preference / vote /
 * scheduled message, at most one author per message, one chat per business and creator, and the
 * rows stay the business's (another business never sees them). Real DB, CI roles.
 */
describe('SSD-CRE-001 — la persona de la Red en el chat (base de datos)', () => {
  let system: PrismaService;
  let app: TenantPrismaService;
  let suffix: string;
  let cafe: string;
  let pizzeria: string;
  let creator: string;
  let staffUser: string;
  let conversation: string;
  let message: string;
  const users: string[] = [];

  const rejects = async (work: Promise<unknown>) => {
    await expect(work).rejects.toThrow();
  };

  beforeAll(async () => {
    system = new PrismaService();
    await system.$connect();
    app = new TenantPrismaService();
    suffix = Date.now().toString(36);
    const store = async (n: string) =>
      (
        await system.empresa.create({
          data: { nombre: `P55 ${n} ${suffix}`, slug: `p55-${n}-${suffix}`, configuracion: {} },
          select: { id: true },
        })
      ).id;
    cafe = await store('cafe');
    pizzeria = await store('pizzeria');
    const user = async (n: string) => {
      const id = (
        await system.user.create({
          data: { email: `p55-${n}-${suffix}@example.test`, nombre: n },
          select: { id: true },
        })
      ).id;
      users.push(id);
      return id;
    };
    creator = await user('juana');
    staffUser = await user('owner');
    await system.membership.create({
      data: { userId: staffUser, businessId: cafe, role: 'OWNER', status: 'ACTIVE' },
    });
    conversation = (
      await system.conversation.create({
        data: { businessId: cafe, type: 'DIRECT' },
        select: { id: true },
      })
    ).id;
    message = (
      await system.message.create({
        data: {
          conversationId: conversation,
          businessId: cafe,
          authorExternalUserId: creator,
          sequence: 1n,
          clientMessageId: `p55-${suffix}`,
          type: 'TEXT',
          content: 'Hola, soy Juana',
        },
        select: { id: true },
      })
    ).id;
  });

  afterAll(async () => {
    const where = { businessId: { in: [cafe, pizzeria] } };
    await system.scheduledMessage.deleteMany({ where });
    await system.messageStar.deleteMany({ where });
    await system.reaction.deleteMany({ where });
    await system.messageReadReceipt.deleteMany({ where });
    await system.conversationPreference.deleteMany({ where });
    await system.message.deleteMany({ where });
    await system.conversationParticipant.deleteMany({ where });
    await system.conversationAssociation.deleteMany({ where });
    await system.conversation.deleteMany({ where });
    await system.membership.deleteMany({ where });
    await system.user.deleteMany({ where: { id: { in: users } } });
    await system.empresa.deleteMany({ where: { id: { in: [cafe, pizzeria] } } });
    await app.$disconnect();
    await system.$disconnect();
  });

  it('a participant is exactly one of: team member, customer or person of the Red', async () => {
    await system.conversationParticipant.create({
      data: { conversationId: conversation, businessId: cafe, externalUserId: creator },
    });
    await system.conversationParticipant.create({
      data: { conversationId: conversation, businessId: cafe, userId: staffUser },
    });
    await rejects(
      system.conversationParticipant.create({
        data: {
          conversationId: conversation,
          businessId: cafe,
          userId: staffUser,
          externalUserId: creator,
        },
      }),
    );
    await rejects(
      system.conversationParticipant.create({
        data: { conversationId: conversation, businessId: cafe },
      }),
    );
  });

  it('a message has at most one author; the person of the Red cannot reuse a client id', async () => {
    await rejects(
      system.message.create({
        data: {
          conversationId: conversation,
          businessId: cafe,
          authorExternalUserId: creator,
          authorUserId: staffUser,
          sequence: 2n,
          clientMessageId: `p55-b-${suffix}`,
          type: 'TEXT',
          content: 'x',
        },
      }),
    );
    await rejects(
      system.message.create({
        data: {
          conversationId: conversation,
          businessId: cafe,
          authorExternalUserId: creator,
          sequence: 3n,
          clientMessageId: `p55-${suffix}`,
          type: 'TEXT',
          content: 'repetido',
        },
      }),
    );
  });

  it('receipts, stars and preferences take the person of the Red, one owner each', async () => {
    await system.messageReadReceipt.create({
      data: { messageId: message, businessId: cafe, externalUserId: creator },
    });
    await rejects(
      system.messageReadReceipt.create({
        data: { messageId: message, businessId: cafe, externalUserId: creator },
      }),
    );
    await system.messageStar.create({
      data: { messageId: message, businessId: cafe, externalUserId: creator },
    });
    await rejects(
      system.messageStar.create({
        data: { messageId: message, businessId: cafe, externalUserId: creator, userId: staffUser },
      }),
    );
    await system.conversationPreference.create({
      data: { conversationId: conversation, businessId: cafe, externalUserId: creator },
    });
    await rejects(
      system.conversationPreference.create({
        data: { conversationId: conversation, businessId: cafe },
      }),
    );
  });

  it('a reaction takes the person of the Red: one per message, exactly one owner', async () => {
    await system.reaction.create({
      data: { messageId: message, businessId: cafe, externalUserId: creator, emoji: '👍' },
    });
    await rejects(
      system.reaction.create({
        data: { messageId: message, businessId: cafe, externalUserId: creator, emoji: '❤️' },
      }),
    );
    await rejects(
      system.reaction.create({
        data: {
          messageId: message,
          businessId: cafe,
          externalUserId: creator,
          userId: staffUser,
          emoji: '🔥',
        },
      }),
    );
    await rejects(
      system.reaction.create({ data: { messageId: message, businessId: cafe, emoji: '😮' } }),
    );
  });

  it('a scheduled message needs exactly one author of three', async () => {
    const base = {
      businessId: cafe,
      conversationId: conversation,
      content: 'Mañana te escribo',
      sendAt: new Date(Date.now() + 86_400_000),
    };
    await system.scheduledMessage.create({ data: { ...base, authorExternalUserId: creator } });
    await rejects(system.scheduledMessage.create({ data: base }));
  });

  it('one chat per business and creator (the active CREATOR association is unique)', async () => {
    await system.conversationAssociation.create({
      data: {
        conversationId: conversation,
        businessId: cafe,
        entityType: 'CREATOR',
        entityId: creator,
      },
    });
    const other = await system.conversation.create({
      data: { businessId: cafe, type: 'DIRECT' },
      select: { id: true },
    });
    await rejects(
      system.conversationAssociation.create({
        data: {
          conversationId: other.id,
          businessId: cafe,
          entityType: 'CREATOR',
          entityId: creator,
        },
      }),
    );
  });

  it("the rows stay the business's: another business sees none of them", async () => {
    const asPizzeria = forCompanyWithRls(app, pizzeria);
    expect(await asPizzeria.message.count({ where: { authorExternalUserId: creator } })).toBe(0);
    expect(
      await asPizzeria.conversationParticipant.count({ where: { externalUserId: creator } }),
    ).toBe(0);
    const asCafe = forCompanyWithRls(app, cafe);
    expect(await asCafe.message.count({ where: { authorExternalUserId: creator } })).toBe(1);
  });
});
