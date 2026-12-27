import { BuyerChatsService } from './buyer-chats.service';

type Where = Record<string, unknown>;

/** A fake database with two stores; every query records its filter so isolation can be checked. */
function fakePrisma() {
  const seen: Array<{ model: string; where: Where }> = [];
  const at = (iso: string) => new Date(iso);
  const prisma = {
    cliente: {
      findMany: (args: { where: Where }) => {
        seen.push({ model: 'cliente', where: args.where });
        return Promise.resolve([
          {
            id: 'c-a',
            businessId: 'b-a',
            Empresa: {
              nombre: 'Panadería',
              slug: 'panaderia',
              configuracion: {},
              TiendaBloqueada: [],
            },
          },
          {
            id: 'c-b',
            businessId: 'b-b',
            Empresa: { nombre: 'Kiosco', slug: 'kiosco', configuracion: {}, TiendaBloqueada: [] },
          },
          {
            id: 'c-c',
            businessId: 'b-c',
            Empresa: {
              nombre: 'Sin chat',
              slug: 'sin-chat',
              configuracion: {},
              TiendaBloqueada: [],
            },
          },
        ]);
      },
    },
    conversationParticipant: {
      findFirst: (args: { where: Where }) => {
        seen.push({ model: 'participant', where: args.where });
        if (args.where.customerId === 'c-a')
          return Promise.resolve({
            conversationId: 'v-a',
            ConversationReadState: { lastReadAt: at('2026-12-10T10:00:00Z') },
          });
        if (args.where.customerId === 'c-b')
          return Promise.resolve({ conversationId: 'v-b', ConversationReadState: null });
        return Promise.resolve(null);
      },
    },
    pedido: {
      findFirst: (args: { where: Where }) => {
        seen.push({ model: 'pedido', where: args.where });
        return Promise.resolve(
          args.where.clienteId === 'c-a'
            ? {
                id: 'p1',
                numero: 4587,
                estado: 'EN_PREPARACION',
                updatedAt: at('2026-12-10T09:00:00Z'),
              }
            : null,
        );
      },
    },
    message: {
      findFirst: (args: { where: Where }) => {
        seen.push({ model: 'message', where: args.where });
        return Promise.resolve(
          args.where.conversationId === 'v-a'
            ? {
                content: '¡Listo!   Tu pedido\nya está',
                type: 'TEXT',
                authorCustomerId: null,
                createdAt: at('2026-12-10T10:24:00Z'),
              }
            : {
                content: 'Gracias',
                type: 'TEXT',
                authorCustomerId: 'c-b',
                createdAt: at('2026-12-09T18:00:00Z'),
              },
        );
      },
      count: (args: { where: Where }) => {
        seen.push({ model: 'count', where: args.where });
        return Promise.resolve(args.where.conversationId === 'v-a' ? 2 : 0);
      },
    },
  };
  return { prisma, seen };
}

describe('BuyerChatsService — the buyer inbox (P04-V02)', () => {
  it('lists the stores with a chat or an open order, newest first, with preview and unread', async () => {
    const { prisma } = fakePrisma();
    const rows = await new BuyerChatsService(prisma as never).inbox('buyer-1');
    expect(rows.map((r) => r.tienda.slug)).toEqual(['panaderia', 'kiosco']);
    expect(rows[0]).toMatchObject({
      ultimo: { texto: '¡Listo! Tu pedido ya está', mio: false },
      noLeidos: 2,
      pedido: { id: 'p1', numero: 4587, estado: 'EN_PREPARACION' },
    });
    expect(rows[1]).toMatchObject({ ultimo: { mio: true }, noLeidos: 0, pedido: null });
  });

  it('only reads the buyer accounts, and pins every read to that account business and customer', async () => {
    const { prisma, seen } = fakePrisma();
    await new BuyerChatsService(prisma as never).inbox('buyer-1');
    expect(seen.find((s) => s.model === 'cliente')?.where).toMatchObject({
      compradorId: 'buyer-1',
      activo: true,
    });
    const pairs: Record<string, string> = { 'c-a': 'b-a', 'c-b': 'b-b', 'c-c': 'b-c' };
    for (const s of seen.filter((x) => x.model === 'participant'))
      expect(s.where.businessId).toBe(pairs[s.where.customerId as string]);
    for (const s of seen.filter((x) => x.model === 'pedido'))
      expect(s.where.businessId).toBe(pairs[s.where.clienteId as string]);
    for (const s of seen.filter((x) => x.model === 'message' || x.model === 'count')) {
      expect(s.where.businessId).toBe(s.where.conversationId === 'v-a' ? 'b-a' : 'b-b');
    }
  });

  it("reads only the chat with the store, never one of the customer's groups", async () => {
    const { prisma, seen } = fakePrisma();
    await new BuyerChatsService(prisma as never).inbox('buyer-1');
    for (const s of seen.filter((x) => x.model === 'participant'))
      expect(s.where.Conversation).toEqual({ deletedAt: null, createdByCustomerId: null });
  });

  it('counts as unread only the store messages after the last read', async () => {
    const { prisma, seen } = fakePrisma();
    await new BuyerChatsService(prisma as never).inbox('buyer-1');
    const a =
      seen.find((s) => s.model === 'count' && s.where.conversationId === 'v-a')?.where ?? {};
    expect(a.createdAt).toEqual({ gt: new Date('2026-12-10T10:00:00Z') });
    expect(a.OR).toEqual([{ authorCustomerId: null }, { authorCustomerId: { not: 'c-a' } }]);
  });
});
