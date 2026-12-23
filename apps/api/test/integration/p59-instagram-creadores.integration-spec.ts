import type { ChildProcess } from 'node:child_process';
import { createHmac } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { JwtService } from '@nestjs/jwt';
import request from 'supertest';
import { CreatorDirectoryReader } from '../../src/network-profiles/creator-directory.reader';
import { CreatorInstagramService } from '../../src/network-profiles/creator-instagram.service';
import { CreatorsService } from '../../src/network-profiles/creators.service';
import { InstagramClient } from '../../src/network-profiles/instagram.client';
import { PublicProfileReader } from '../../src/network-profiles/public-profile.reader';
import { PersonScopedPrismaService } from '../../src/prisma/person-scoped-prisma.service';
import { PrismaService } from '../../src/prisma/prisma.service';
import { TenantPrismaService } from '../../src/prisma/tenant-prisma.service';
import { ProfilePhotoService } from '../../src/profile-photo/profile-photo.service';
import { spawnApi } from './helpers/api-server.fixture';
import { deleteMessagingOf, waitPort } from './helpers/store-catalog.fixture';

/**
 * OR-B4-061 / SSD-CRE-001 D-CRE-05 B — «Conectar mi Instagram» with the real API and database;
 * Instagram is a small server of this test. The showcase gets what Instagram says, read again
 * every day; disconnecting, Meta's notice and deleting the account take all of it away.
 */
describe('P59 — conectar el Instagram del creador', () => {
  const PORT = '3522';
  const OUTSIDE = 3523;
  const BASE = `http://127.0.0.1:${PORT}`;
  const DAY = 86_400_000;
  const suffix = Date.now().toString(36);
  const storage = mkdtempSync(path.join(tmpdir(), 'p59-'));
  const people: Record<string, { userId: string; buyerId: string; auth: string }> = {};
  /** What Instagram says of Lucía's account; `ended` once it no longer lets Wapsell read it. */
  const account = {
    id: `9${Date.now()}`,
    user_id: `17841${Date.now()}`,
    username: 'lucia.cocina',
    name: 'Lucía Cocina',
    account_type: 'MEDIA_CREATOR',
    biography: 'Recetas fáciles',
    website: 'https://luciacocina.com.ar',
    followers_count: 15200,
    follows_count: 310,
    media_count: 87,
  };
  let ended = false;
  const asked: string[] = [];
  let prisma: PrismaService;
  let app: TenantPrismaService;
  let daily: CreatorInstagramService;
  let api: ChildProcess;
  let outside: Server;
  let comercio: string;

  /** A creator straight in the DB, with a published showcase and two declared networks. */
  async function creator(key: string) {
    const email = `p59-${key}-${suffix}@example.test`;
    const { id: userId } = await prisma.user.create({ data: { email, nombre: key } });
    const { id: buyerId } = await prisma.comprador.create({
      data: { email, nombre: key, emailVerificadoAt: new Date(), userId },
    });
    const token = await new JwtService({ secret: process.env.JWT_SECRET }).signAsync({
      sub: buyerId,
      typ: 'comprador',
    });
    people[key] = { userId, buyerId, auth: `Bearer ${token}` };
    await prisma.networkProfile.create({
      data: {
        userId,
        alias: `${key}_${suffix}`,
        nombreVisible: key,
        visibilidad: 'PUBLICO',
        fechaNacimiento: new Date('1990-05-01'),
      },
    });
    await prisma.userCapability.create({ data: { userId, tipo: 'CREADOR' } });
    await prisma.creatorProfile.create({
      data: { userId, titular: `Titular ${key}`, estado: 'PUBLICADO', publicadoAt: new Date() },
    });
    await prisma.creatorRubro.create({ data: { userId, rubroId: 'gastronomia' } });
    await prisma.creatorService.create({ data: { userId, titulo: 'Reel', formato: 'REEL' } });
    await prisma.creatorSocialLink.createMany({
      data: [
        { userId, red: 'INSTAGRAM', url: 'https://instagram.com/x', seguidoresDeclarados: 90000 },
        { userId, red: 'TIKTOK', url: 'https://tiktok.com/@x', seguidoresDeclarados: 500 },
      ],
    });
  }

  const as = (key: string) => {
    const auth = people[key].auth;
    return {
      get: (url: string) => request(BASE).get(url).set('Authorization', auth),
      put: (url: string) => request(BASE).put(url).set('Authorization', auth),
      post: (url: string) => request(BASE).post(url).set('Authorization', auth),
      del: (url: string) => request(BASE).delete(url).set('Authorization', auth),
    };
  };
  const connect = (key: string) => as(key).post('/red/creador/instagram').send({ code: 'yes#_' });
  const refresh = (key: string) => as(key).post('/red/creador/instagram/actualizar');
  const publicPage = () => request(BASE).get(`/red/@/lucia_${suffix}`).expect(200);
  const stored = () =>
    prisma.creatorInstagram.findUnique({ where: { userId: people.lucia.userId } });
  const links = async () =>
    (
      await prisma.creatorSocialLink.findMany({
        where: { userId: people.lucia.userId },
        orderBy: { red: 'asc' },
      })
    ).map((l) => l.red);
  /** A photo already copied: Instagram's own links are not reachable from here. */
  async function withPhoto() {
    const key = `perfiles/instagram/${people.lucia.userId}/0123456789abcdef.jpg`;
    const file = path.join(storage, key);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]));
    await prisma.creatorInstagram.update({
      where: { userId: people.lucia.userId },
      data: { fotoKey: key },
    });
    return file;
  }

  beforeAll(async () => {
    prisma = new PrismaService();
    app = new TenantPrismaService();
    await Promise.all([prisma.$connect(), app.$connect()]);
    await creator('lucia');
    await creator('otra');
    comercio = (
      await prisma.empresa.create({
        data: { nombre: `P59 ${suffix}`, slug: `p59-${suffix}`, configuracion: {} },
      })
    ).id;
    outside = createServer((req, res) => {
      const { pathname } = new URL(req.url ?? '/', BASE);
      asked.push(pathname);
      const answer = (status: number, body: unknown) =>
        res.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(body));
      if (pathname.endsWith('/me')) {
        return ended ? answer(400, { error: { code: 190 } }) : answer(200, account);
      }
      return answer(200, { access_token: `permission-${asked.length}`, expires_in: 5_184_000 });
    }).listen(OUTSIDE);
    const env = {
      INSTAGRAM_APP_ID: 'ig-app',
      INSTAGRAM_APP_SECRET: 'ig-secret',
      INSTAGRAM_CALLBACK_URL: 'https://app.test/cuenta/red/instagram',
      INSTAGRAM_BASE_URL: `http://127.0.0.1:${OUTSIDE}`,
      FRONTEND_URL: 'https://app.test',
      CATALOG_STORAGE_DIR: storage,
    };
    api = spawnApi({ PORT, ...env });
    // The daily reading runs every hour in the API; here it is called by hand.
    process.env.INSTAGRAM_BASE_URL = env.INSTAGRAM_BASE_URL;
    const scoped = new PersonScopedPrismaService(app);
    daily = new CreatorInstagramService(
      new CreatorsService(scoped),
      scoped,
      new PublicProfileReader(prisma),
      new InstagramClient(),
      new ProfilePhotoService(),
    );
    await waitPort(Number(PORT));
  }, 120000);

  afterAll(async () => {
    if (api && !api.killed) api.kill();
    outside?.close();
    delete process.env.INSTAGRAM_BASE_URL;
    rmSync(storage, { recursive: true, force: true });
    const users = Object.values(people).map((p) => p.userId);
    const mine = { where: { userId: { in: users } } };
    await deleteMessagingOf(prisma, [comercio]);
    await prisma.creatorInstagram.deleteMany(mine);
    await prisma.creatorRubro.deleteMany(mine);
    await prisma.creatorSocialLink.deleteMany(mine);
    await prisma.creatorService.deleteMany(mine);
    await prisma.creatorProfile.deleteMany(mine);
    await prisma.aliasHistorial.deleteMany(mine);
    await prisma.userCapability.deleteMany(mine);
    await prisma.networkProfile.deleteMany(mine);
    await prisma.comprador.deleteMany({
      where: { id: { in: Object.values(people).map((p) => p.buyerId) } },
    });
    await prisma.user.deleteMany({ where: { id: { in: users } } });
    await prisma.empresa.deleteMany({ where: { id: comercio } });
    await Promise.all([prisma.$disconnect(), app.$disconnect()]);
  });

  it('gives the way to Instagram only to a creator, with a real state', async () => {
    const state = 'a'.repeat(32);
    const way = `/red/creador/instagram/enlace?state=${state}`;
    await request(BASE).get(way).expect(401);
    await as('lucia').get('/red/creador/instagram/enlace?state=short').expect(400);
    const creatorMode = (estado: string) =>
      prisma.userCapability.updateMany({
        where: { userId: people.otra.userId },
        data: { estado },
      });
    await creatorMode('PAUSADA');
    expect((await as('otra').get(way).expect(403)).body.code).toBe('CAPACIDAD_INACTIVA');
    await creatorMode('ACTIVA');
    const { body } = await as('lucia').get(way).expect(200);
    const url = new URL(body.url);
    expect(url.host).toBe('www.instagram.com');
    expect(url.searchParams.get('state')).toBe(state);
  });

  it('connecting shows what Instagram says and keeps the other networks', async () => {
    const { body } = await connect('lucia').expect(200);
    const card = {
      usuario: 'lucia.cocina',
      nombre: 'Lucía Cocina',
      biografia: 'Recetas fáciles',
      web: 'https://luciacocina.com.ar',
      tipo: 'MEDIA_CREATOR',
      seguidores: 15200,
      seguidos: 310,
      publicaciones: 87,
      foto: null,
    };
    expect(body.instagram).toMatchObject({ ...card, vencido: false });
    const networks = [
      expect.objectContaining({
        red: 'INSTAGRAM',
        url: 'https://www.instagram.com/lucia.cocina/',
        seguidoresDeclarados: 15200,
        verificadoAt: expect.any(String),
      }),
      expect.objectContaining({ red: 'TIKTOK', seguidoresDeclarados: 500, verificadoAt: null }),
    ];
    expect(body.redes).toEqual(networks);

    const { creador } = (await publicPage()).body;
    expect(creador.instagram).toMatchObject(card);
    expect(creador.redes).toEqual(networks);
    const row = await stored();
    for (const secret of [account.id, account.user_id, 'permission-', row?.tokenCifrado ?? '']) {
      expect(JSON.stringify([body, creador])).not.toContain(secret);
    }
    expect(row?.tokenCifrado).toMatch(/^v1\./);
    // What a business finds: Instagram's number is marked, the other one is only declared.
    const found = await new CreatorDirectoryReader(prisma).search(comercio, {
      page: 1,
      soloUserIds: [people.lucia.userId],
    });
    expect(found.rows[0].redes).toEqual([
      { red: 'INSTAGRAM', seguidoresDeclarados: 15200, verificadoAt: expect.any(Date) },
      { red: 'TIKTOK', seguidoresDeclarados: 500, verificadoAt: null },
    ]);
  });

  it('a typed Instagram does not touch the connected one', async () => {
    const { body } = await as('lucia')
      .put('/red/creador/redes')
      .send({
        redes: [
          { red: 'INSTAGRAM', url: 'https://instagram.com/otra', seguidoresDeclarados: 999999 },
          { red: 'YOUTUBE', url: 'https://youtube.com/@lucia' },
        ],
      })
      .expect(200);
    expect(body.redes.map((r: { red: string }) => r.red)).toEqual(['INSTAGRAM', 'YOUTUBE']);
    expect(body.redes[0].seguidoresDeclarados).toBe(15200);
  });

  it('one Instagram belongs to one person, and nobody else sees its row', async () => {
    const taken = await connect('otra').expect(409);
    expect(taken.body.code).toBe('INSTAGRAM_EN_USO');
    const asOtra = new PersonScopedPrismaService(app).forPerson(people.otra.userId);
    expect(await asOtra.creatorInstagram.findMany()).toEqual([]);
    expect(await app.creatorInstagram.findMany()).toEqual([]);
    expect((await refresh('otra').expect(404)).body.code).toBe('INSTAGRAM_SIN_CONECTAR');
    // Ten tries an hour, connecting or updating.
    for (let i = 0; i < 8; i++) await refresh('otra').expect(404);
    await refresh('otra').expect(429);
  });

  it('«Actualizar» brings the numbers and the user name of now', async () => {
    Object.assign(account, { username: 'lucia.recetas', followers_count: 15300 });
    const { body } = await refresh('lucia').expect(200);
    expect(body.instagram).toMatchObject({ usuario: 'lucia.recetas', seguidores: 15300 });
    expect(body.redes[0]).toMatchObject({
      url: 'https://www.instagram.com/lucia.recetas/',
      seguidoresDeclarados: 15300,
    });
  });

  it('is read again after a day, and halfway its permission is renewed', async () => {
    account.followers_count = 15400;
    asked.length = 0;
    await daily.readDue();
    expect(asked).toEqual([]);
    await daily.readDue(new Date(Date.now() + 1.1 * DAY));
    expect(await stored()).toMatchObject({ seguidores: 15400 });
    expect(asked).toEqual(['/v27.0/me']);
    const { tokenCifrado } = (await stored()) ?? {};
    await daily.readDue(new Date(Date.now() + 31 * DAY));
    expect(asked).toEqual(['/v27.0/me', '/refresh_access_token', '/v27.0/me']);
    expect((await stored())?.tokenCifrado).not.toBe(tokenCifrado);
  });

  it('when Instagram ends the permission, it asks to connect again and keeps the last reading', async () => {
    ended = true;
    expect((await refresh('lucia').expect(409)).body.code).toBe('INSTAGRAM_VENCIDO');
    const { body } = await as('lucia').get('/red/creador/vidriera').expect(200);
    expect(body.instagram).toMatchObject({ vencido: true, seguidores: 15400 });
    asked.length = 0;
    await daily.readDue(new Date(Date.now() + 2 * DAY));
    expect(asked).toEqual([]);
    ended = false;
    expect((await connect('lucia').expect(200)).body.instagram.vencido).toBe(false);
  });

  it('disconnecting deletes what Instagram gave, the photo too', async () => {
    const file = await withPhoto();
    const version = (await publicPage()).body.creador.instagram.foto;
    expect(version).toBe('0123456789ab');
    const publicPhoto = `/red/@/lucia_${suffix}/instagram/foto?v=${version}`;
    const photo = await request(BASE).get(publicPhoto).expect(200);
    expect(photo.headers['content-type']).toBe('image/jpeg');
    expect(photo.headers['cache-control']).toContain('private');
    await as('lucia').get('/red/creador/instagram/foto').expect(200);

    await as('lucia').del('/red/creador/instagram').expect(200, { conectado: false });
    expect(await stored()).toBeNull();
    expect(await links()).toEqual(['YOUTUBE']);
    expect(existsSync(file)).toBe(false);
    await request(BASE).get(publicPhoto).expect(404);
    expect((await publicPage()).body.creador.instagram).toBeNull();
  });

  it("Meta's notice deletes it too, only when Meta signed it", async () => {
    await connect('lucia').expect(200);
    const notice = (userId: string, secret: string) => {
      const payload = Buffer.from(`{"user_id":"${userId}"}`).toString('base64url');
      const signature = createHmac('sha256', secret).update(payload).digest('base64url');
      return request(BASE)
        .post('/red/instagram/baja')
        .type('form')
        .send({ signed_request: `${signature}.${payload}` });
    };
    await notice(account.id, 'someone-else').expect(400);
    expect(await stored()).not.toBeNull();
    const { body } = await notice(account.id, 'ig-secret').expect(200);
    expect(await stored()).toBeNull();
    expect(await links()).toEqual(['YOUTUBE']);
    const page = new URL(body.url);
    expect(page.origin + page.pathname).toBe('https://app.test/instagram/borrado');
    expect(page.searchParams.get('codigo')).toBe(body.confirmation_code);
    // Nothing left of that account: Meta gets the same answer.
    await notice(account.user_id, 'ig-secret').expect(200);
  });

  it('deleting the account deletes the whole showcase and what was written as a creator', async () => {
    await connect('lucia').expect(200);
    const file = await withPhoto();
    const { userId } = people.lucia;
    const chat = await prisma.conversation.create({
      data: { businessId: comercio, type: 'DIRECT' },
    });
    const message = await prisma.message.create({
      data: {
        conversationId: chat.id,
        businessId: comercio,
        authorExternalUserId: userId,
        sequence: 1,
        clientMessageId: `p59-${suffix}`,
        type: 'TEXT',
        content: 'Mi número es 341 555-0101',
      },
    });
    await as('lucia')
      .post('/auth/comprador/eliminar-cuenta')
      .send({ confirmacion: 'ELIMINAR' })
      .expect(200);
    expect(await stored()).toBeNull();
    expect(existsSync(file)).toBe(false);
    expect(await links()).toEqual([]);
    expect(await prisma.creatorService.count({ where: { userId } })).toBe(0);
    expect(await prisma.creatorRubro.count({ where: { userId } })).toBe(0);
    expect(await prisma.creatorProfile.findUniqueOrThrow({ where: { userId } })).toMatchObject({
      titular: '',
      estado: 'BORRADOR',
      aceptaPropuestas: false,
    });
    const after = await prisma.message.findUniqueOrThrow({ where: { id: message.id } });
    expect(after.content).toBeNull();
  });
});
