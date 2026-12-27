import type { ChildProcess } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { JwtService } from '@nestjs/jwt';
import request from 'supertest';
import { io, type Socket } from 'socket.io-client';
import { PrismaService } from '../../src/prisma/prisma.service';
import { spawnApi } from './helpers/api-server.fixture';
import { signCustomerToken } from './helpers/customer-token.fixture';
import { signStaffToken } from './helpers/staff-token.fixture';
import { deleteMessagingOf, deleteStoreCompanies, waitPort } from './helpers/store-catalog.fixture';

/**
 * Owner 2026-12-26 — store customers create chat groups: up to 3 each, apart from the plan's
 * groups; others join with the group's link (only customers of the same store); the store is
 * always in; their chat with the store stays the same.
 */
describe('P13-3 customer groups (integration)', () => {
  const PORT = '3531';
  const BASE = `http://127.0.0.1:${PORT}`;
  let prisma: PrismaService;
  let server: ChildProcess;
  let suffix: number;
  let store: { id: string; slug: string };
  let other: { id: string; slug: string };
  let ownerUserId: string;
  let ownerAuth: string;
  let usuarioId: string;
  let ana: string;
  let beto: string;
  let caro: string;
  let foreign: string;
  const storage = mkdtempSync(path.join(tmpdir(), 'p13-3-grupos-'));
  const png = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    randomBytes(64),
  ]);
  const binary = (r: NodeJS.ReadableStream, done: (e: Error | null, b: Buffer) => void) => {
    const chunks: Buffer[] = [];
    r.on('data', (c: Buffer) => chunks.push(c));
    r.on('end', () => done(null, Buffer.concat(chunks)));
  };

  const as = (customerId: string, businessId = store.id) =>
    `Bearer ${signCustomerToken(customerId, businessId)}`;
  const chat = (slug = store.slug) => `/${slug}/tienda/chat`;
  const compradores: string[] = [];

  // Owner 2026-12-27: the group's screen hears at once, through each member's own socket.
  const sockets: Socket[] = [];
  const connect = (customerId: string) =>
    new Promise<Socket>((resolve, reject) => {
      const socket = io(`${BASE}/messaging`, {
        auth: { token: signCustomerToken(customerId, store.id) },
        transports: ['websocket'],
        reconnection: false,
        timeout: 5000,
      });
      sockets.push(socket);
      socket.once('connect', () => resolve(socket));
      socket.once('connect_error', reject);
    });
  const nextEvent = (socket: Socket, name: string, timeoutMs = 4000) =>
    new Promise<Record<string, unknown>>((resolve, reject) => {
      const timer = setTimeout(() => {
        socket.off(name, handler);
        reject(new Error(`timeout esperando ${name}`));
      }, timeoutMs);
      const handler = (payload: Record<string, unknown>) => {
        clearTimeout(timer);
        resolve(payload);
      };
      socket.once(name, handler);
    });
  const countEvents = (socket: Socket, name: string) => {
    const received: Array<Record<string, unknown>> = [];
    socket.on(name, (payload: Record<string, unknown>) => received.push(payload));
    return received;
  };

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    suffix = Date.now();
    store = await prisma.empresa.create({
      // The smallest plan: 3 team groups; customers' groups do not count there.
      data: {
        nombre: `P13-3 ${suffix}`,
        slug: `p13-3-${suffix}`,
        configuracion: {},
        plan: 'NEGOCIO',
      },
      select: { id: true, slug: true },
    });
    other = await prisma.empresa.create({
      data: { nombre: `P13-3 otra ${suffix}`, slug: `p13-3-otra-${suffix}`, configuracion: {} },
      select: { id: true, slug: true },
    });
    const email = `p13-3-owner-${suffix}@example.test`;
    const usuario = await prisma.usuario.create({
      data: { businessId: store.id, nombre: 'Owner', email, activo: true, rol: 'OWNER' },
      select: { id: true },
    });
    usuarioId = usuario.id;
    const user = await prisma.user.create({
      data: { email: `user-${email}`, nombre: 'Owner', usuarioId: usuario.id },
      select: { id: true },
    });
    ownerUserId = user.id;
    await prisma.membership.create({
      data: { userId: user.id, businessId: store.id, role: 'OWNER', status: 'ACTIVE' },
    });
    ownerAuth = `Bearer ${signStaffToken({ sub: usuario.id, email, nombre: 'Owner', businessId: store.id, permisos: [] })}`;
    const customer = async (businessId: string, nombre: string) =>
      (
        await prisma.cliente.create({
          data: { businessId, nombre, email: `p13-3-${nombre}-${suffix}@example.test` },
          select: { id: true },
        })
      ).id;
    ana = await customer(store.id, 'Ana');
    beto = await customer(store.id, 'Beto');
    caro = await customer(store.id, 'Caro');
    foreign = await customer(other.id, 'Dani');
    server = spawnApi({ PORT, MESSAGING_STORAGE_DIR: storage });
    await waitPort(Number(PORT));
  }, 120000);

  afterAll(async () => {
    for (const socket of sockets) socket.disconnect();
    if (server && !server.killed) server.kill();
    rmSync(storage, { recursive: true, force: true });
    await deleteMessagingOf(prisma, [store.id, other.id]);
    await prisma.membership.deleteMany({ where: { businessId: store.id } });
    await prisma.user.deleteMany({ where: { id: ownerUserId } });
    await prisma.usuario.deleteMany({ where: { id: usuarioId } });
    await deleteStoreCompanies(prisma, [store.id, other.id]);
    await prisma.comprador.deleteMany({ where: { id: { in: compradores } } });
    await prisma.$disconnect();
  });

  let group: { id: string; codigo: string };

  it('a customer creates a group with the store in it, and gets its link', async () => {
    const created = await request(BASE)
      .post(`${chat()}/grupos`)
      .set('Authorization', as(ana))
      .send({ nombre: '  Compra   del barrio ' })
      .expect(201);
    expect(created.body).toEqual({
      id: expect.any(String),
      nombre: 'Compra del barrio',
      codigo: expect.stringMatching(/^[A-Za-z0-9_-]{22}$/),
    });
    group = created.body;
    const seen = await request(BASE)
      .get(`${chat()}/grupos/${group.id}`)
      .set('Authorization', as(ana))
      .expect(200);
    expect(seen.body).toMatchObject({
      nombre: 'Compra del barrio',
      mio: true,
      codigo: group.codigo,
      miembros: [
        { nombre: `P13-3 ${suffix}`, tienda: true, yo: false },
        { nombre: 'Ana', tienda: false, yo: true },
      ],
      messages: [],
    });
    // The store's Owner is in it (a team group of the panel).
    const owner = await prisma.conversationParticipant.findFirst({
      where: { conversationId: group.id, userId: ownerUserId },
    });
    expect(owner?.isAdmin).toBe(true);
  });

  it('another customer of the store joins with the link and they talk; the store sees and answers', async () => {
    await request(BASE)
      .post(`${chat()}/grupos/unirse`)
      .set('Authorization', as(beto))
      .send({ codigo: group.codigo })
      .expect(201)
      .expect({ id: group.id, nombre: 'Compra del barrio' });
    // Joining twice changes nothing.
    await request(BASE)
      .post(`${chat()}/grupos/unirse`)
      .set('Authorization', as(beto))
      .send({ codigo: group.codigo })
      .expect(201);
    expect(
      await prisma.conversationParticipant.count({
        where: { conversationId: group.id, customerId: beto },
      }),
    ).toBe(1);

    await request(BASE)
      .post(`${chat()}/grupos/${group.id}/mensajes`)
      .set('Authorization', as(beto))
      .send({ clientMessageId: 'g-1', content: '¿Pedimos 3 cajas?' })
      .expect(201);
    await request(BASE)
      .post(`/messaging/conversations/${group.id}/messages`)
      .set('Authorization', ownerAuth)
      .send({ clientMessageId: 'g-2', content: 'Les hago precio' })
      .expect(201);

    const forAna = await request(BASE)
      .get(`${chat()}/grupos/${group.id}`)
      .set('Authorization', as(ana))
      .expect(200);
    expect(
      forAna.body.messages.map((m: { content: string; autor: string; mine: boolean }) => [
        m.content,
        m.autor,
        m.mine,
      ]),
    ).toEqual([
      ['¿Pedimos 3 cajas?', 'Beto', false],
      ['Les hago precio', `P13-3 ${suffix}`, false],
    ]);
    // The store sees it in its inbox by its name, without the link code.
    const inbox = await request(BASE)
      .get('/messaging/conversations')
      .set('Authorization', ownerAuth)
      .expect(200);
    const inInbox = inbox.body.find((c: { id: string }) => c.id === group.id);
    expect(inInbox).toMatchObject({ nombre: 'Compra del barrio', type: 'GROUP' });
    expect(inInbox).not.toHaveProperty('inviteCode');
    const detail = await request(BASE)
      .get(`/messaging/conversations/${group.id}`)
      .set('Authorization', ownerAuth)
      .expect(200);
    expect(detail.body).not.toHaveProperty('inviteCode');
    // Only who created it sees the link.
    const forBeto = await request(BASE)
      .get(`${chat()}/grupos/${group.id}`)
      .set('Authorization', as(beto))
      .expect(200);
    expect(forBeto.body.mio).toBe(false);
    expect(forBeto.body.codigo).toBeUndefined();
    expect(JSON.stringify(forBeto.body)).not.toContain(ownerUserId);

    const list = await request(BASE)
      .get(`${chat()}/grupos`)
      .set('Authorization', as(beto))
      .expect(200);
    expect(list.body).toEqual({
      maximo: 3,
      creados: 0,
      grupos: [
        {
          id: group.id,
          nombre: 'Compra del barrio',
          mio: false,
          miembros: 3,
          ultimo: { texto: 'Les hago precio', createdAt: expect.any(String) },
        },
      ],
    });
  });

  it('the group is apart from the customer chat with the store', async () => {
    const own = await request(BASE).get(chat()).set('Authorization', as(beto)).expect(200);
    expect(own.body.conversationId).toBeNull();
    const sent = await request(BASE)
      .post(`${chat()}/mensajes`)
      .set('Authorization', as(beto))
      .send({ clientMessageId: 'own-1', content: 'Hola tienda' })
      .expect(201);
    expect(sent.body.conversationId).not.toBe(group.id);
  });

  it('members send photos to the group and see them; nobody else gets them', async () => {
    const sent = await request(BASE)
      .post(`${chat()}/grupos/${group.id}/adjuntos`)
      .set('Authorization', as(beto))
      .field('clientMessageId', 'g-foto')
      .attach('archivo', png, { filename: 'cajas.png', contentType: 'image/png' })
      .expect(201);
    expect(sent.body.conversationId).toBe(group.id);
    const forAna = await request(BASE)
      .get(`${chat()}/grupos/${group.id}`)
      .set('Authorization', as(ana))
      .expect(200);
    const last = forAna.body.messages.at(-1);
    expect(last.autor).toBe('Beto');
    expect(last.adjuntos).toEqual([
      expect.objectContaining({ tipo: 'imagen', id: expect.any(String) }),
    ]);
    const photo = await request(BASE)
      .get(`${chat()}/adjuntos/${last.adjuntos[0].id}`)
      .set('Authorization', as(ana))
      .buffer(true)
      .parse(binary)
      .expect(200);
    expect(Buffer.compare(photo.body as Buffer, png)).toBe(0);
    await request(BASE)
      .get(`${chat()}/adjuntos/${last.adjuntos[0].id}`)
      .set('Authorization', as(caro))
      .expect(404);
    await request(BASE)
      .post(`${chat()}/grupos/${group.id}/adjuntos`)
      .set('Authorization', as(caro))
      .field('clientMessageId', 'x-foto')
      .attach('archivo', png, { filename: 'x.png', contentType: 'image/png' })
      .expect(404);
  });

  it('members reply quoting a message and react; the group says whose and who', async () => {
    const before = await request(BASE)
      .get(`${chat()}/grupos/${group.id}`)
      .set('Authorization', as(ana))
      .expect(200);
    const asked = before.body.messages.find(
      (m: { content: string | null }) => m.content === '¿Pedimos 3 cajas?',
    );
    await request(BASE)
      .post(`${chat()}/grupos/${group.id}/mensajes`)
      .set('Authorization', as(ana))
      .send({
        clientMessageId: 'g-reply',
        content: 'Dale, yo pago una',
        replyToMessageId: asked.id,
      })
      .expect(201);
    for (const [who, emoji] of [
      [ana, '👍'],
      [beto, '👍'],
    ] as const) {
      await request(BASE)
        .put(`${chat()}/grupos/${group.id}/mensajes/${asked.id}/reaccion`)
        .set('Authorization', as(who))
        .send({ emoji })
        .expect(200);
    }
    // Another emoji replaces Beto's; text is not a reaction.
    await request(BASE)
      .put(`${chat()}/grupos/${group.id}/mensajes/${asked.id}/reaccion`)
      .set('Authorization', as(beto))
      .send({ emoji: '❤️' })
      .expect(200);
    await request(BASE)
      .put(`${chat()}/grupos/${group.id}/mensajes/${asked.id}/reaccion`)
      .set('Authorization', as(beto))
      .send({ emoji: 'hola' })
      .expect(400);

    const forBeto = await request(BASE)
      .get(`${chat()}/grupos/${group.id}`)
      .set('Authorization', as(beto))
      .expect(200);
    const reacted = forBeto.body.messages.find((m: { id: string }) => m.id === asked.id);
    expect(reacted.reacciones).toEqual(
      expect.arrayContaining([
        { emoji: '👍', cantidad: 1, mia: false, quienes: ['Ana'] },
        { emoji: '❤️', cantidad: 1, mia: true, quienes: ['Vos'] },
      ]),
    );
    const reply = forBeto.body.messages.find(
      (m: { content: string | null }) => m.content === 'Dale, yo pago una',
    );
    expect(reply.autor).toBe('Ana');
    expect(reply.respuesta).toMatchObject({
      id: asked.id,
      mia: true,
      autor: 'Beto',
      texto: '¿Pedimos 3 cajas?',
    });
    // Never a staff or customer id in what customers get.
    expect(JSON.stringify(forBeto.body)).not.toMatch(/autorCustomerId|autorUserId|autores/);

    // Taking it back; nobody outside reacts.
    await request(BASE)
      .delete(`${chat()}/grupos/${group.id}/mensajes/${asked.id}/reaccion`)
      .set('Authorization', as(beto))
      .expect(200);
    expect(await prisma.reaction.count({ where: { messageId: asked.id } })).toBe(1);
    await request(BASE)
      .put(`${chat()}/grupos/${group.id}/mensajes/${asked.id}/reaccion`)
      .set('Authorization', as(caro))
      .send({ emoji: '👍' })
      .expect(404);
    // A message of another conversation cannot be reacted to through the group.
    const own = await prisma.message.findFirst({
      where: { conversationId: { not: group.id }, businessId: store.id },
      select: { id: true },
    });
    if (own) {
      await request(BASE)
        .put(`${chat()}/grupos/${group.id}/mensajes/${own.id}/reaccion`)
        .set('Authorization', as(ana))
        .send({ emoji: '👍' })
        .expect(404);
    }
  });

  it('any member posts a poll; everyone votes and sees counts, never who voted', async () => {
    // Too few options, repeated options: refused.
    await request(BASE)
      .post(`${chat()}/grupos/${group.id}/encuestas`)
      .set('Authorization', as(beto))
      .send({ clientMessageId: 'p-bad', question: '¿Qué día?', options: ['Sábado'] })
      .expect(400);
    await request(BASE)
      .post(`${chat()}/grupos/${group.id}/encuestas`)
      .set('Authorization', as(beto))
      .send({ clientMessageId: 'p-dup', question: '¿Qué día?', options: ['Sábado', 'sábado'] })
      .expect(400);
    const created = await request(BASE)
      .post(`${chat()}/grupos/${group.id}/encuestas`)
      .set('Authorization', as(beto))
      .send({
        clientMessageId: 'p-1',
        question: '¿Qué día retiramos?',
        options: ['Viernes', 'Sábado'],
      })
      .expect(201);
    const pollId: string = created.body.pollId;
    const stored = await prisma.poll.findUniqueOrThrow({ where: { id: pollId } });
    expect(stored).toMatchObject({ createdByCustomerId: beto, createdByUserId: null });

    const forAna = await request(BASE)
      .get(`${chat()}/grupos/${group.id}`)
      .set('Authorization', as(ana))
      .expect(200);
    const poll = forAna.body.encuestas.find((p: { id: string }) => p.id === pollId);
    expect(poll).toMatchObject({ pregunta: '¿Qué día retiramos?', multiple: false, votantes: 0 });
    const [viernes, sabado] = poll.opciones.map((o: { id: string }) => o.id);
    const asked = forAna.body.messages.find((m: { id: string }) => m.id === poll.messageId);
    expect(asked).toMatchObject({ content: '📊 ¿Qué día retiramos?', autor: 'Beto', mine: false });

    await request(BASE)
      .put(`${chat()}/grupos/${group.id}/encuestas/${pollId}/voto`)
      .set('Authorization', as(ana))
      .send({ optionIds: [sabado] })
      .expect(200);
    await request(BASE)
      .put(`${chat()}/grupos/${group.id}/encuestas/${pollId}/voto`)
      .set('Authorization', as(beto))
      .send({ optionIds: [viernes, sabado] })
      .expect(400);
    await request(BASE)
      .put(`${chat()}/grupos/${group.id}/encuestas/${pollId}/voto`)
      .set('Authorization', as(beto))
      .send({ optionIds: [sabado] })
      .expect(200);
    // The store sees and votes it from its inbox, like its own polls.
    const forStore = await request(BASE)
      .get(`/messaging/conversations/${group.id}/polls`)
      .set('Authorization', ownerAuth)
      .expect(200);
    expect(forStore.body.find((p: { id: string }) => p.id === pollId)).toMatchObject({
      votantes: 2,
    });

    const forBeto = await request(BASE)
      .get(`${chat()}/grupos/${group.id}`)
      .set('Authorization', as(beto))
      .expect(200);
    const counted = forBeto.body.encuestas.find((p: { id: string }) => p.id === pollId);
    expect(counted.votantes).toBe(2);
    expect(counted.misVotos).toEqual([sabado]);
    expect(
      counted.opciones.map((o: { texto: string; votos: number }) => [o.texto, o.votos]),
    ).toEqual([
      ['Viernes', 0],
      ['Sábado', 2],
    ]);
    // Counts only: no voter, no creator.
    expect(JSON.stringify(forBeto.body.encuestas)).not.toMatch(/voter|createdBy|Votes/);

    // Taking the vote back.
    await request(BASE)
      .put(`${chat()}/grupos/${group.id}/encuestas/${pollId}/voto`)
      .set('Authorization', as(ana))
      .send({ optionIds: [] })
      .expect(200);
    expect(await prisma.pollVote.count({ where: { pollId } })).toBe(1);

    // Nobody outside posts or votes; the group's route only takes the group's polls.
    await request(BASE)
      .post(`${chat()}/grupos/${group.id}/encuestas`)
      .set('Authorization', as(caro))
      .send({ clientMessageId: 'p-out', question: '¿Y yo?', options: ['Sí', 'No'] })
      .expect(404);
    await request(BASE)
      .put(`${chat()}/grupos/${group.id}/encuestas/${pollId}/voto`)
      .set('Authorization', as(caro))
      .send({ optionIds: [sabado] })
      .expect(404);
    await request(BASE)
      .put(`${chat()}/grupos/${group.id}/encuestas/${randomUUID()}/voto`)
      .set('Authorization', as(ana))
      .send({ optionIds: [] })
      .expect(404);
  });

  // The buyer's «Chat» list shows each store's chat; a group joined later never takes its place.
  it("the buyer's chat list shows the chat with the store, not a group joined after it", async () => {
    const compradorId = (
      await prisma.comprador.create({
        data: {
          email: `p13-3-dani-${suffix}@example.test`,
          nombre: 'Dani',
          emailVerificadoAt: new Date(),
        },
        select: { id: true },
      })
    ).id;
    compradores.push(compradorId);
    const dani = (
      await prisma.cliente.create({
        data: {
          businessId: store.id,
          nombre: 'Dani',
          email: `p13-3-dani-${suffix}@example.test`,
          compradorId,
        },
        select: { id: true },
      })
    ).id;
    const buyer = `Bearer ${await new JwtService({ secret: process.env.JWT_SECRET }).signAsync({ sub: compradorId, typ: 'comprador' })}`;

    await request(BASE)
      .post(`${chat()}/mensajes`)
      .set('Authorization', as(dani))
      .send({ clientMessageId: 'dani-own-1', content: 'Hola tienda, soy Dani' })
      .expect(201);
    await request(BASE)
      .post(`${chat()}/grupos/unirse`)
      .set('Authorization', as(dani))
      .send({ codigo: group.codigo })
      .expect(201);
    await request(BASE)
      .post(`${chat()}/grupos/${group.id}/mensajes`)
      .set('Authorization', as(ana))
      .send({ clientMessageId: 'grp-after-dani', content: 'Esto es del grupo' })
      .expect(201);

    const { body } = await request(BASE)
      .get('/auth/comprador/chats')
      .set('Authorization', buyer)
      .expect(200);
    const row = (
      body.chats as Array<{ tienda: { slug: string }; ultimo: { texto: string } | null }>
    ).find((r) => r.tienda.slug === store.slug);
    expect(row?.ultimo?.texto).toBe('Hola tienda, soy Dani');
  });

  it('nobody outside reads or writes it; a customer of another store cannot use the link', async () => {
    await request(BASE)
      .get(`${chat()}/grupos/${group.id}`)
      .set('Authorization', as(caro))
      .expect(404);
    await request(BASE)
      .post(`${chat()}/grupos/${group.id}/mensajes`)
      .set('Authorization', as(caro))
      .send({ clientMessageId: 'x', content: 'hola' })
      .expect(404);
    await request(BASE)
      .post(`${chat(other.slug)}/grupos/unirse`)
      .set('Authorization', as(foreign, other.id))
      .send({ codigo: group.codigo })
      .expect(404);
    await request(BASE)
      .post(`${chat()}/grupos/unirse`)
      .set('Authorization', as(caro))
      .send({ codigo: 'A'.repeat(22) })
      .expect(404);
  });

  it('a new link replaces the old one; a member leaves, the creator deletes', async () => {
    await request(BASE)
      .post(`${chat()}/grupos/${group.id}/link`)
      .set('Authorization', as(beto))
      .expect(403);
    const renewed = await request(BASE)
      .post(`${chat()}/grupos/${group.id}/link`)
      .set('Authorization', as(ana))
      .expect(201);
    expect(renewed.body.codigo).not.toBe(group.codigo);
    await request(BASE)
      .post(`${chat()}/grupos/unirse`)
      .set('Authorization', as(caro))
      .send({ codigo: group.codigo })
      .expect(404);
    // Caro joins later: she reads only from then on.
    await request(BASE)
      .post(`${chat()}/grupos/unirse`)
      .set('Authorization', as(caro))
      .send({ codigo: renewed.body.codigo })
      .expect(201);
    const forCaro = await request(BASE)
      .get(`${chat()}/grupos/${group.id}`)
      .set('Authorization', as(caro))
      .expect(200);
    expect(forCaro.body.messages).toEqual([]);

    await request(BASE)
      .post(`${chat()}/grupos/${group.id}/salir`)
      .set('Authorization', as(ana))
      .expect(409);
    await request(BASE)
      .post(`${chat()}/grupos/${group.id}/salir`)
      .set('Authorization', as(beto))
      .expect(201);
    await request(BASE)
      .get(`${chat()}/grupos/${group.id}`)
      .set('Authorization', as(beto))
      .expect(404);
    await request(BASE)
      .delete(`${chat()}/grupos/${group.id}`)
      .set('Authorization', as(caro))
      .expect(403);
    await request(BASE)
      .delete(`${chat()}/grupos/${group.id}`)
      .set('Authorization', as(ana))
      .expect(200);
    await request(BASE)
      .get(`${chat()}/grupos/${group.id}`)
      .set('Authorization', as(caro))
      .expect(404);
    await request(BASE)
      .post(`${chat()}/grupos/unirse`)
      .set('Authorization', as(beto))
      .send({ codigo: renewed.body.codigo })
      .expect(404);
  });

  it('up to 3 groups per customer, apart from the plan (deleting one frees a place)', async () => {
    // The plan (Negocio: 3 team groups) is full; customers still create theirs.
    for (let i = 0; i < 3; i++) {
      await prisma.conversation.create({ data: { businessId: store.id, type: 'GROUP' } });
    }
    const made: string[] = [];
    for (const nombre of ['Uno', 'Dos', 'Tres']) {
      const r = await request(BASE)
        .post(`${chat()}/grupos`)
        .set('Authorization', as(caro))
        .send({ nombre })
        .expect(201);
      made.push(r.body.id);
    }
    const fourth = await request(BASE)
      .post(`${chat()}/grupos`)
      .set('Authorization', as(caro))
      .send({ nombre: 'Cuatro' })
      .expect(409);
    expect(fourth.body.message).toBe(
      'Podés tener hasta 3 grupos en esta tienda. Borrá uno para crear otro.',
    );
    await request(BASE)
      .delete(`${chat()}/grupos/${made[0]}`)
      .set('Authorization', as(caro))
      .expect(200);
    await request(BASE)
      .post(`${chat()}/grupos`)
      .set('Authorization', as(caro))
      .send({ nombre: 'Cuatro' })
      .expect(201);
    // And the team's own limit counts only the team's groups.
    expect(
      await prisma.conversation.count({
        where: { businessId: store.id, type: 'GROUP', deletedAt: null, createdByCustomerId: null },
      }),
    ).toBe(3);
  });
});
