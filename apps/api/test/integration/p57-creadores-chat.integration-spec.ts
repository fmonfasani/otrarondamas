import type { ChildProcess } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { JwtService } from '@nestjs/jwt';
import request from 'supertest';
import { PrismaService } from '../../src/prisma/prisma.service';
import { blockStoreAsCreator, deleteBlockingCreators } from './helpers/store-block.fixture';
import { spawnApi } from './helpers/api-server.fixture';
import { signStaffToken } from './helpers/staff-token.fixture';
import { deleteMessagingOf, waitPort } from './helpers/store-catalog.fixture';

/**
 * SSD-CRE-001 §7 (D-CRE-03 B) — the creator's side of the chat: after «Contactar», the creator
 * lists their chats, reads and answers from the App (buyer session joined to the person); the
 * business sees the answer as the creator's; unread and «leído» move; another creator or a
 * stranger gets 404; a retried send is the same message; the team's member ids never reach the
 * creator. Then (PR 3b) stars, pin/archive/mute, poll votes and files, each only in the
 * creator's own chat. Real API and DB.
 */
describe('SSD-CRE-001 — contactar a un creador desde el panel', () => {
  const PORT = '3492';
  const BASE = `http://127.0.0.1:${PORT}`;
  const enforce = process.env.AUTHZ_ENGINE_MODE === 'enforce';
  let prisma: PrismaService;
  let server: ChildProcess;
  let suffix: string;
  const businesses: string[] = [];
  const staff: { legacyId: string; userId: string; auth: string }[] = [];
  const creators: Record<string, string> = {};
  const personAuth: Record<string, string> = {};
  const buyers: string[] = [];
  let chatId: string;
  let cafe: string;
  let pizzeria: string;
  let auth: Record<'owner' | 'vendedor' | 'stock' | 'pizza' | 'lleno', string>;
  let lleno: string;
  const storage = mkdtempSync(path.join(tmpdir(), 'p57-chat-'));
  const JPEG = Buffer.concat([
    Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]),
    Buffer.from('JFIF fake image body'),
  ]);

  async function business(name: string) {
    const id = (
      await prisma.empresa.create({
        data: { nombre: `P57 ${name} ${suffix}`, slug: `p57-${name}-${suffix}`, configuracion: {} },
        select: { id: true },
      })
    ).id;
    businesses.push(id);
    return id;
  }

  async function member(businessId: string, role: 'OWNER' | 'VENDEDOR' | 'GESTOR_DE_STOCK') {
    const email = `p57-${role.toLowerCase()}-${staff.length}-${suffix}@example.test`;
    const legacy = await prisma.usuario.create({
      data: { businessId, nombre: role, email, activo: true, rol: role },
      select: { id: true },
    });
    const user = await prisma.user.create({
      data: { email: `c-${email}`, nombre: role, usuarioId: legacy.id },
      select: { id: true },
    });
    await prisma.membership.create({
      data: { userId: user.id, businessId, role, status: 'ACTIVE' },
    });
    const token = signStaffToken({ sub: legacy.id, email, nombre: role, businessId, permisos: [] });
    staff.push({ legacyId: legacy.id, userId: user.id, auth: `Bearer ${token}` });
    return `Bearer ${token}`;
  }

  /** A creator straight in the DB: public profile, capability and showcase in the given state. */
  async function creator(
    key: string,
    opts: {
      estado?: string;
      visibilidad?: string;
      capacidad?: string;
      rubro?: string;
      acepta?: boolean;
      provincia?: string;
      red?: string;
    } = {},
  ) {
    const user = await prisma.user.create({
      data: { email: `p57-${key}-${suffix}@example.test`, nombre: key },
      select: { id: true },
    });
    const userId = user.id;
    creators[key] = userId;
    const buyer = await prisma.comprador.create({
      data: {
        email: `p57-${key}-${suffix}@example.test`,
        nombre: key,
        emailVerificadoAt: new Date(),
        userId,
      },
      select: { id: true },
    });
    buyers.push(buyer.id);
    const token = await new JwtService({ secret: process.env.JWT_SECRET }).signAsync({
      sub: buyer.id,
      typ: 'comprador',
    });
    personAuth[key] = `Bearer ${token}`;
    await prisma.networkProfile.create({
      data: {
        userId,
        alias: `${key}_${suffix}`,
        nombreVisible: `Creador ${key}`,
        visibilidad: opts.visibilidad ?? 'PUBLICO',
        zonaProvincia: opts.provincia ?? 'Santa Fe',
        zonaLocalidad: 'Rosario',
        fechaNacimiento: new Date('1990-05-01'),
      },
    });
    await prisma.userCapability.create({
      data: { userId, tipo: 'CREADOR', estado: opts.capacidad ?? 'ACTIVA' },
    });
    await prisma.creatorProfile.create({
      data: {
        userId,
        titular: `Titular ${key}`,
        estado: opts.estado ?? 'PUBLICADO',
        aceptaPropuestas: opts.acepta ?? true,
      },
    });
    await prisma.creatorRubro.create({
      data: { userId, rubroId: opts.rubro ?? 'gastronomia' },
    });
    const red = opts.red ?? 'INSTAGRAM';
    await prisma.creatorSocialLink.create({
      data: {
        userId,
        red,
        url: `https://${red === 'TIKTOK' ? 'tiktok' : 'instagram'}.com/${key}`,
        seguidoresDeclarados: 5000,
      },
    });
    await prisma.creatorService.createMany({
      data: [
        { userId, titulo: 'Reel', formato: 'REEL', precioDesde: 30000 },
        { userId, titulo: 'Posteo', formato: 'POST', precioDesde: 10000 },
      ],
    });
    return userId;
  }

  const list = (who: string, query = '') =>
    request(BASE).get(`/red/creadores${query}`).set('Authorization', who);
  const aliasesIn = (body: { creadores: { alias: string }[] }) =>
    body.creadores.map((c) => c.alias.replace(`_${suffix}`, '')).sort((a, b) => a.localeCompare(b));

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    suffix = Date.now().toString(36);
    cafe = await business('cafe');
    pizzeria = await business('pizzeria');
    lleno = await business('lleno');
    auth = {
      owner: await member(cafe, 'OWNER'),
      vendedor: await member(cafe, 'VENDEDOR'),
      stock: await member(cafe, 'GESTOR_DE_STOCK'),
      pizza: await member(pizzeria, 'OWNER'),
      lleno: await member(lleno, 'OWNER'),
    };
    await creator('juana');
    await creator('ocupada', { acepta: false });
    const bloquea = await creator('bloquea');
    await blockStoreAsCreator(prisma, bloquea, cafe);
    // «lleno» already contacted 20 creators today (D-CRE-04 A).
    const conversation = await prisma.conversation.create({
      data: { businessId: lleno, type: 'DIRECT' },
      select: { id: true },
    });
    await prisma.conversationAssociation.createMany({
      data: Array.from({ length: 20 }, (_, i) => ({
        conversationId: conversation.id,
        businessId: lleno,
        entityType: 'CREATOR' as const,
        entityId: `p57-lleno-${i}-${suffix}`,
      })),
    });
    server = spawnApi({ PORT, MESSAGING_STORAGE_DIR: storage });
    await waitPort(Number(PORT));
  }, 120000);

  afterAll(async () => {
    if (server && !server.killed) server.kill();
    const users = Object.values(creators);
    const mine = { where: { userId: { in: users } } };
    await deleteMessagingOf(prisma, businesses);
    rmSync(storage, { recursive: true, force: true });
    await deleteBlockingCreators(prisma, users);
    await prisma.creatorRubro.deleteMany(mine);
    await prisma.creatorSocialLink.deleteMany(mine);
    await prisma.creatorService.deleteMany(mine);
    await prisma.creatorProfile.deleteMany(mine);
    await prisma.userCapability.deleteMany(mine);
    await prisma.networkProfile.deleteMany(mine);
    await prisma.membership.deleteMany({ where: { businessId: { in: businesses } } });
    await prisma.comprador.deleteMany({ where: { id: { in: buyers } } });
    await prisma.user.deleteMany({
      where: { id: { in: [...users, ...staff.map((s) => s.userId)] } },
    });
    await prisma.usuario.deleteMany({ where: { id: { in: staff.map((s) => s.legacyId) } } });
    await prisma.rolNegocioPermiso.deleteMany({ where: { businessId: { in: businesses } } });
    await prisma.rolNegocio.deleteMany({ where: { businessId: { in: businesses } } });
    await prisma.empresa.deleteMany({ where: { id: { in: businesses } } });
    await prisma.$disconnect();
  });

  const contact = (who: string, key: string) =>
    request(BASE).post(`/red/creadores/${key}_${suffix}/contactar`).set('Authorization', who);
  const asPerson = (key: string) => ({
    get: (path: string) => request(BASE).get(path).set('Authorization', personAuth[key]),
    post: (path: string) => request(BASE).post(path).set('Authorization', personAuth[key]),
    put: (path: string) => request(BASE).put(path).set('Authorization', personAuth[key]),
    del: (path: string) => request(BASE).delete(path).set('Authorization', personAuth[key]),
  });

  it('the creator sees the chat the business opened, with the business name', async () => {
    chatId = (await contact(auth.owner, 'juana').expect(200)).body.conversationId;
    await request(BASE)
      .post(`/messaging/conversations/${chatId}/messages`)
      .set('Authorization', auth.owner)
      .send({ clientMessageId: `p57-hola-${suffix}`, content: 'Hola Juana, ¿hacés reels?' })
      .expect(201);
    const chats = (await asPerson('juana').get('/red/chats').expect(200)).body;
    expect(chats).toHaveLength(1);
    expect(chats[0]).toMatchObject({
      id: chatId,
      negocio: { nombre: `P57 cafe ${suffix}` },
      sinLeer: 1,
      ultimoMensaje: { texto: 'Hola Juana, ¿hacés reels?', mio: false },
    });
  });

  it('reads the messages without the team member ids, and answers', async () => {
    const page = (await asPerson('juana').get(`/red/chats/${chatId}/mensajes`).expect(200)).body;
    expect(page.mensajes).toHaveLength(1);
    expect(page.mensajes[0]).toMatchObject({ autor: 'NEGOCIO', mio: false, authorUserId: null });
    expect(JSON.stringify(page)).not.toContain(staff[0].userId);
    const body = { clientMessageId: `p57-resp-${suffix}`, content: 'Sí, desde $30.000' };
    const sent = await asPerson('juana')
      .post(`/red/chats/${chatId}/mensajes`)
      .send(body)
      .expect(201);
    const retry = await asPerson('juana')
      .post(`/red/chats/${chatId}/mensajes`)
      .send(body)
      .expect(201);
    expect(retry.body.id).toBe(sent.body.id);
    await asPerson('juana')
      .post(`/red/chats/${chatId}/mensajes`)
      .send({ ...body, content: 'Otro texto' })
      .expect(409);
  });

  it("the business sees the creator's answer as the creator's", async () => {
    const res = await request(BASE)
      .get(`/messaging/conversations/${chatId}/messages`)
      .set('Authorization', auth.owner)
      .expect(200);
    const list = Array.isArray(res.body) ? res.body : res.body.messages;
    const answer = list.find((m: { content: string }) => m.content === 'Sí, desde $30.000');
    expect(answer).toMatchObject({ authorExternalUserId: creators.juana, authorUserId: null });
  });

  it('«leído» clears the unread count', async () => {
    const read = await asPerson('juana').post(`/red/chats/${chatId}/leido`).expect(200);
    expect(read.body.leido).toBe(true);
    const chats = (await asPerson('juana').get('/red/chats').expect(200)).body;
    expect(chats[0].sinLeer).toBe(0);
  });

  it("another creator or a stranger cannot open someone else's chat (404); no session is 401", async () => {
    await asPerson('ocupada').get(`/red/chats/${chatId}/mensajes`).expect(404);
    await asPerson('ocupada')
      .post(`/red/chats/${chatId}/mensajes`)
      .send({ clientMessageId: `p57-x-${suffix}`, content: 'hola' })
      .expect(404);
    expect((await asPerson('ocupada').get('/red/chats').expect(200)).body).toEqual([]);
    await request(BASE).get('/red/chats').expect(401);
  });

  it('stars a message: only the creator sees it, in the chat and in «destacados»', async () => {
    const page = (await asPerson('juana').get(`/red/chats/${chatId}/mensajes`).expect(200)).body;
    const first = page.mensajes[0].id;
    await asPerson('juana').put(`/red/chats/${chatId}/mensajes/${first}/destacado`).expect(200);
    const again = (await asPerson('juana').get(`/red/chats/${chatId}/mensajes`).expect(200)).body;
    expect(again.mensajes[0].destacado).toBe(true);
    const starred = (await asPerson('juana').get('/red/chats/destacados').expect(200)).body;
    expect(starred.map((m: { id: string }) => m.id)).toEqual([first]);
    expect((await asPerson('ocupada').get('/red/chats/destacados').expect(200)).body).toEqual([]);
    await asPerson('ocupada').put(`/red/chats/${chatId}/mensajes/${first}/destacado`).expect(404);
    await asPerson('juana').del(`/red/chats/${chatId}/mensajes/${first}/destacado`).expect(200);
    expect((await asPerson('juana').get('/red/chats/destacados').expect(200)).body).toEqual([]);
  });

  it('pins, archives and mutes the chat for the creator only', async () => {
    const until = new Date(Date.now() + 3600_000).toISOString();
    const saved = await asPerson('juana')
      .put(`/red/chats/${chatId}/preferencias`)
      .send({ fijado: true, archivado: true, silenciadoHasta: until })
      .expect(200);
    expect(saved.body).toEqual({ fijado: true, archivado: true, silenciadoHasta: until });
    const chats = (await asPerson('juana').get('/red/chats').expect(200)).body;
    expect(chats[0]).toMatchObject({ fijado: true, archivado: true, silenciadoHasta: until });
    await asPerson('juana')
      .put(`/red/chats/${chatId}/preferencias`)
      .send({ silenciadoHasta: '2000-01-01T00:00:00.000Z' })
      .expect(400);
    const back = await asPerson('juana')
      .put(`/red/chats/${chatId}/preferencias`)
      .send({ archivado: false, silenciadoHasta: null })
      .expect(200);
    expect(back.body).toEqual({ fijado: true, archivado: false, silenciadoHasta: null });
    await asPerson('ocupada')
      .put(`/red/chats/${chatId}/preferencias`)
      .send({ fijado: true })
      .expect(404);
  });

  it('votes a poll of the business; the business counts the creator as a voter', async () => {
    const created = await request(BASE)
      .post(`/messaging/conversations/${chatId}/polls`)
      .set('Authorization', auth.owner)
      .send({
        clientMessageId: `p57-poll-${suffix}`,
        question: '¿Qué formato?',
        options: ['Reel', 'Historia'],
      })
      .expect(201);
    expect(created.status).toBe(201);
    const polls = (await asPerson('juana').get(`/red/chats/${chatId}/encuestas`).expect(200)).body;
    expect(polls).toHaveLength(1);
    const [reel, historia] = polls[0].opciones;
    await asPerson('juana')
      .put(`/red/chats/${chatId}/encuestas/${polls[0].id}/voto`)
      .send({ optionIds: [reel.id, historia.id] })
      .expect(400);
    await asPerson('juana')
      .put(`/red/chats/${chatId}/encuestas/${polls[0].id}/voto`)
      .send({ optionIds: [reel.id] })
      .expect(200);
    const mine = (await asPerson('juana').get(`/red/chats/${chatId}/encuestas`).expect(200)).body;
    expect(mine[0]).toMatchObject({ votantes: 1, misVotos: [reel.id] });
    const seen = await request(BASE)
      .get(`/messaging/conversations/${chatId}/polls`)
      .set('Authorization', auth.owner)
      .expect(200);
    expect(seen.body[0]).toMatchObject({ votantes: 1, misVotos: [] });
    await asPerson('ocupada')
      .put(`/red/chats/${chatId}/encuestas/${polls[0].id}/voto`)
      .send({ optionIds: [reel.id] })
      .expect(404);
  });

  it('sends a photo the business can open; another creator cannot download it', async () => {
    const sent = await request(BASE)
      .post(`/red/chats/${chatId}/adjuntos`)
      .set('Authorization', personAuth.juana)
      .field('clientMessageId', `p57-foto-${suffix}`)
      .attach('archivo', JPEG, 'portfolio.jpg')
      .expect(201);
    expect(sent.body).toMatchObject({ type: 'IMAGE', mio: true, authorUserId: null });
    const fileId = sent.body.adjuntos[0].id;
    const mine = await asPerson('juana').get(`/red/chats/${chatId}/adjuntos/${fileId}`).expect(200);
    expect(mine.headers['x-content-type-options']).toBe('nosniff');
    await asPerson('ocupada').get(`/red/chats/${chatId}/adjuntos/${fileId}`).expect(404);
    await request(BASE)
      .get(`/messaging/conversations/attachments/${fileId}`)
      .set('Authorization', auth.owner)
      .expect(200);
    await request(BASE)
      .post(`/red/chats/${chatId}/adjuntos`)
      .set('Authorization', personAuth.juana)
      .field('clientMessageId', `p57-mal-${suffix}`)
      .attach('archivo', Buffer.from('MZ not a photo'), 'virus.exe')
      .expect(400);
  });

  it('reacts to a message; the business sees the creator among the reactions', async () => {
    const page = (await asPerson('juana').get(`/red/chats/${chatId}/mensajes`).expect(200)).body;
    const first = page.mensajes[0].id;
    await asPerson('juana')
      .put(`/red/chats/${chatId}/mensajes/${first}/reaccion`)
      .send({ emoji: '👍' })
      .expect(200);
    await asPerson('juana')
      .put(`/red/chats/${chatId}/mensajes/${first}/reaccion`)
      .send({ emoji: '❤️' })
      .expect(200);
    const mine = (await asPerson('juana').get(`/red/chats/${chatId}/mensajes`).expect(200)).body;
    expect(mine.mensajes[0].reacciones).toEqual([{ emoji: '❤️', cantidad: 1, mia: true }]);
    const res = await request(BASE)
      .get(`/messaging/conversations/${chatId}/messages`)
      .set('Authorization', auth.owner)
      .expect(200);
    const list = Array.isArray(res.body) ? res.body : res.body.messages;
    const seen = list.find((m: { id: string }) => m.id === first);
    expect(seen.reacciones).toEqual([
      expect.objectContaining({
        emoji: '❤️',
        cantidad: 1,
        mia: false,
        autores: [expect.objectContaining({ externalUserId: creators.juana, userId: null })],
      }),
    ]);
    await asPerson('juana')
      .put(`/red/chats/${chatId}/mensajes/${first}/reaccion`)
      .send({ emoji: 'hola' })
      .expect(400);
    await asPerson('ocupada')
      .put(`/red/chats/${chatId}/mensajes/${first}/reaccion`)
      .send({ emoji: '👍' })
      .expect(404);
    await asPerson('juana').del(`/red/chats/${chatId}/mensajes/${first}/reaccion`).expect(200);
    const gone = (await asPerson('juana').get(`/red/chats/${chatId}/mensajes`).expect(200)).body;
    expect(gone.mensajes[0].reacciones).toEqual([]);
  });
});
