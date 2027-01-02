import type { ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import bcrypt from 'bcryptjs';
import sharp from 'sharp';
import request from 'supertest';
import { PrismaService } from '../../src/prisma/prisma.service';
import { spawnApi } from './helpers/api-server.fixture';
import { signStaffToken } from './helpers/staff-token.fixture';
import { signCustomerToken } from './helpers/customer-token.fixture';
import { waitPort } from './helpers/store-catalog.fixture';

/**
 * Profile photos (Owner, 2026-12-11). Each person uploads or removes their own photo (staff from
 * Mi perfil, buyers from their account); the panel's chats show the photos of the people in a
 * conversation to the staff who can open it; a customer never gets a team member's photo (they
 * see the store's mark), and another business gets nothing. Removing a photo keeps it removed.
 */
describe('P40 — foto de perfil en los chats', () => {
  const PORT = '3491';
  const BASE = `http://127.0.0.1:${PORT}`;
  let JPG: Buffer;
  const storage = mkdtempSync(path.join(tmpdir(), 'p40-perfil-'));
  let prisma: PrismaService;
  let server: ChildProcess;
  let suffix: number;
  let company: string;
  let other: string;
  let staffAuth: string;
  let strangerAuth: string;
  let customerAuth: string;
  let buyerAuth: string;
  let staffUserId: string;
  let buyerId: string;
  let conversationId: string;
  // A throwaway password for this run only.
  const buyerPassword = randomUUID();
  const participant: Record<'staff' | 'customer', string> = { staff: '', customer: '' };

  async function staff(companyId: string, key: string) {
    const email = `p40-${key}-${suffix}@example.test`;
    const usuario = await prisma.usuario.create({
      data: { businessId: companyId, nombre: `P40 ${key}`, email, activo: true, rol: 'OWNER' },
      select: { id: true },
    });
    const user = await prisma.user.create({
      data: { email: `user-${email}`, nombre: `P40 ${key}`, usuarioId: usuario.id },
      select: { id: true },
    });
    await prisma.membership.create({
      data: { userId: user.id, businessId: companyId, role: 'OWNER', status: 'ACTIVE' },
    });
    const auth = `Bearer ${signStaffToken({ sub: usuario.id, email, nombre: key, businessId: companyId, permisos: [] })}`;
    return { auth, userId: user.id };
  }

  const photoOf = (auth: string, id: string) =>
    request(BASE)
      .get(`/messaging/conversations/participants/${id}/photo`)
      .set('Authorization', auth);

  beforeAll(async () => {
    JPG = await sharp({ create: { width: 20, height: 20, channels: 3, background: '#336699' } })
      .jpeg()
      .toBuffer();
    prisma = new PrismaService();
    await prisma.$connect();
    suffix = Date.now();
    const business = async (tag: string) =>
      (
        await prisma.empresa.create({
          data: { nombre: `P40 ${tag} ${suffix}`, slug: `p40-${tag}-${suffix}`, configuracion: {} },
        })
      ).id;
    company = await business('a');
    other = await business('b');
    const owner = await staff(company, 'owner');
    staffAuth = owner.auth;
    staffUserId = owner.userId;
    strangerAuth = (await staff(other, 'stranger')).auth;

    const email = `p40-buyer-${suffix}@example.test`;
    const buyer = await prisma.comprador.create({
      data: {
        email,
        nombre: 'P40 Compradora',
        passwordHash: await bcrypt.hash(buyerPassword, 4),
        emailVerificadoAt: new Date(),
      },
    });
    buyerId = buyer.id;
    const cliente = await prisma.cliente.create({
      data: { businessId: company, nombre: 'P40 Compradora', compradorId: buyer.id },
    });
    customerAuth = `Bearer ${signCustomerToken(cliente.id, company)}`;

    const conversation = await prisma.conversation.create({
      data: { businessId: company, type: 'DIRECT' },
    });
    conversationId = conversation.id;
    participant.staff = (
      await prisma.conversationParticipant.create({
        data: { conversationId, businessId: company, userId: staffUserId },
      })
    ).id;
    participant.customer = (
      await prisma.conversationParticipant.create({
        data: { conversationId, businessId: company, customerId: cliente.id },
      })
    ).id;

    server = spawnApi({ PORT, CATALOG_STORAGE_DIR: storage });
    await waitPort(Number(PORT));
    const login = await request(BASE)
      .post('/auth/comprador/login')
      .send({ email, password: buyerPassword })
      .expect(200);
    buyerAuth = `Bearer ${login.body.accessToken as string}`;
  }, 120000);

  afterAll(async () => {
    if (server && !server.killed) server.kill();
    const businesses = [company, other];
    const usuarioIds = (
      await prisma.usuario.findMany({
        where: { businessId: { in: businesses } },
        select: { id: true },
      })
    ).map((u) => u.id);
    await prisma.conversationParticipant.deleteMany({ where: { businessId: { in: businesses } } });
    await prisma.conversation.deleteMany({ where: { businessId: { in: businesses } } });
    await prisma.cliente.deleteMany({ where: { businessId: { in: businesses } } });
    await prisma.membership.deleteMany({ where: { businessId: { in: businesses } } });
    await prisma.user.deleteMany({ where: { usuarioId: { in: usuarioIds } } });
    await prisma.usuario.deleteMany({ where: { businessId: { in: businesses } } });
    await prisma.empresa.deleteMany({ where: { id: { in: businesses } } });
    await prisma.compradorToken.deleteMany({ where: { compradorId: buyerId } });
    await prisma.comprador.deleteMany({ where: { id: buyerId } });
    await prisma.$disconnect();
    rmSync(storage, { recursive: true, force: true });
  });

  it('staff upload their own photo, see it in Mi perfil, and Google will leave it alone', async () => {
    const res = await request(BASE)
      .put('/auth/me/foto')
      .set('Authorization', staffAuth)
      .attach('archivo', JPG, 'yo.jpg')
      .expect(200);
    expect(res.body.foto).toEqual(expect.any(String));
    const me = await request(BASE).get('/auth/me').set('Authorization', staffAuth).expect(200);
    expect(me.body.foto).toBe(res.body.foto);
    await request(BASE)
      .get('/auth/me/foto')
      .set('Authorization', staffAuth)
      .expect(200)
      .expect('Content-Type', 'image/jpeg');
    const row = await prisma.user.findUniqueOrThrow({ where: { id: staffUserId } });
    expect(row.fotoPropia).toBe(true);
    expect(existsSync(path.join(storage, row.fotoKey as string))).toBe(true);
    await request(BASE)
      .put('/auth/me/foto')
      .set('Authorization', staffAuth)
      .attach('archivo', Buffer.from('<svg/>'), 'x.svg')
      .expect(400);
  });

  it('buyers upload theirs from their account', async () => {
    const res = await request(BASE)
      .put('/auth/comprador/foto')
      .set('Authorization', buyerAuth)
      .attach('archivo', JPG, 'yo.jpg')
      .expect(200);
    const me = await request(BASE)
      .get('/auth/comprador/me')
      .set('Authorization', buyerAuth)
      .expect(200);
    expect(me.body.foto).toBe(res.body.foto);
    await request(BASE).get('/auth/comprador/foto').set('Authorization', buyerAuth).expect(200);
    await request(BASE).put('/auth/comprador/foto').attach('archivo', JPG, 'y.jpg').expect(401);
  });

  it('the panel shows both photos in the chat; the customer and other businesses get none', async () => {
    const list = await request(BASE)
      .get('/messaging/conversations')
      .set('Authorization', staffAuth)
      .expect(200);
    const rows = Array.isArray(list.body) ? list.body : (list.body.items ?? list.body.data);
    const conversation = rows.find((c: { id: string }) => c.id === conversationId);
    const photos = Object.fromEntries(
      conversation.participants.map((p: { id: string; photo: string | null }) => [p.id, p.photo]),
    );
    expect(photos[participant.staff]).toEqual(expect.any(String));
    expect(photos[participant.customer]).toEqual(expect.any(String));
    await photoOf(staffAuth, participant.customer).expect(200).expect('Content-Type', 'image/jpeg');
    await photoOf(staffAuth, participant.staff).expect(200);

    await photoOf(strangerAuth, participant.customer).expect(404);
    await photoOf(customerAuth, participant.staff).expect(403);
    // The customer's own chat carries no participants at all; the panel's list is staff-only.
    await request(BASE)
      .get(`/messaging/conversations/${conversationId}`)
      .set('Authorization', customerAuth)
      .expect(403);
  });

  it('removing a photo keeps it removed', async () => {
    await request(BASE).delete('/auth/me/foto').set('Authorization', staffAuth).expect(200);
    await request(BASE).get('/auth/me/foto').set('Authorization', staffAuth).expect(404);
    await photoOf(staffAuth, participant.staff).expect(404);
    const row = await prisma.user.findUniqueOrThrow({ where: { id: staffUserId } });
    expect([row.fotoKey, row.fotoPropia]).toEqual([null, true]);
  });
});
