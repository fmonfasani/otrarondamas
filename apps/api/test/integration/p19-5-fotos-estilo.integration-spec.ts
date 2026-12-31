import type { ChildProcess } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import sharp from 'sharp';
import request from 'supertest';
import { PrismaService } from '../../src/prisma/prisma.service';
import { spawnApi } from './helpers/api-server.fixture';
import { signStaffToken } from './helpers/staff-token.fixture';
import {
  createStoreProduct,
  deleteStoreCompanies,
  waitPort,
} from './helpers/store-catalog.fixture';

/**
 * SSD-CAT-FOTO-001 PR-FOTO-05 (D-FOTO-05) — the styled file of a photo for outside the store:
 * drawn on the server the first time it is asked for, kept with its fingerprint, drawn again only
 * when the photo's adjustment or the brand's style changed (BR-FOTO-008), and removed with the
 * photo. The original is never touched, and another Business's photo is never found.
 */
describe('P19-5 — foto con estilo', () => {
  const PORT = '3504';
  const BASE = `http://127.0.0.1:${PORT}`;
  const storage = mkdtempSync(path.join(tmpdir(), 'p19-5-estilo-'));
  const suffix = Date.now();
  const STYLE = { foto: 'FUNDIDA', fondo: 'LISO', intensidad: 60, sombra: 'MARCADA' };
  let prisma: PrismaService;
  let server: ChildProcess;
  let shop: { id: string };
  let other: { id: string };
  let product: string;
  let photo: string;
  let broken: string;
  const people: Record<string, string> = {};

  async function person(companyId: string, role: 'OWNER' | 'VENDEDOR', key: string) {
    const email = `p19-5-${key}-${suffix}@example.test`;
    const usuario = await prisma.usuario.create({
      data: { businessId: companyId, nombre: key, email, activo: true, rol: role },
      select: { id: true },
    });
    const user = await prisma.user.create({
      data: { email: `user-${email}`, nombre: key, usuarioId: usuario.id },
      select: { id: true },
    });
    await prisma.membership.create({
      data: { userId: user.id, businessId: companyId, role, status: 'ACTIVE' },
    });
    people[key] =
      `Bearer ${signStaffToken({ sub: usuario.id, email, nombre: key, businessId: companyId, permisos: [] })}`;
  }

  const panel = (who: string, method: 'get' | 'patch' | 'delete', url: string) =>
    request(BASE)[method](url).set('Authorization', people[who]);
  /** A real JPEG: a dark product on white. */
  const realJpeg = () =>
    sharp({ create: { width: 300, height: 200, channels: 3, background: '#ffffff' } })
      .composite([
        {
          input: { create: { width: 100, height: 100, channels: 3, background: '#802020' } },
          left: 100,
          top: 50,
        },
      ])
      .jpeg()
      .toBuffer();
  const upload = async (bytes: Buffer) =>
    (
      await request(BASE)
        .post(`/catalogo/productos/${product}/fotos`)
        .set('Authorization', people.owner)
        .attach('archivo', bytes, 'foto.jpg')
        .expect(201)
    ).body.id as string;
  const binary = (res: request.Response, done: (e: Error | null, b: Buffer) => void) => {
    const parts: Buffer[] = [];
    res.on('data', (c: Buffer) => parts.push(c));
    res.on('end', () => done(null, Buffer.concat(parts)));
  };
  const styled = (who: string, id = photo) =>
    panel(who, 'get', `/catalogo/productos/${product}/fotos/${id}/estilo`)
      .buffer(true)
      .parse(binary);
  const row = () =>
    prisma.productoFoto.findUniqueOrThrow({
      where: { id: photo },
      select: { storageKey: true, estiloKey: true, estiloHash: true },
    });

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    const company = (tag: string) =>
      prisma.empresa.create({
        data: {
          nombre: `P19-5 ${tag} ${suffix}`,
          slug: `p19-5-${tag}-${suffix}`,
          configuracion: { marca: { paleta: 'naranja', publicacion: STYLE } },
          plan: 'NEGOCIO',
        },
        select: { id: true },
      });
    shop = await company('shop');
    other = await company('other');
    await person(shop.id, 'OWNER', 'owner');
    await person(shop.id, 'VENDEDOR', 'seller');
    await person(other.id, 'OWNER', 'otherOwner');
    product = (await createStoreProduct(prisma, shop.id, 'P19-5', 'A', suffix)).id;
    await prisma.productoFoto.deleteMany({ where: { productoId: product } });
    server = spawnApi({ PORT, CATALOG_STORAGE_DIR: storage });
    await waitPort(Number(PORT));
    photo = await upload(await realJpeg());
  }, 120000);

  afterAll(async () => {
    if (server && !server.killed) server.kill();
    const companies = [shop.id, other.id];
    const where = { businessId: { in: companies } };
    const usuarioIds = (await prisma.usuario.findMany({ where, select: { id: true } })).map(
      (u) => u.id,
    );
    await prisma.productoFoto.deleteMany({ where });
    await prisma.auditLog.deleteMany({ where });
    await prisma.membership.deleteMany({ where });
    await prisma.user.deleteMany({ where: { usuarioId: { in: usuarioIds } } });
    await prisma.usuario.deleteMany({ where });
    await deleteStoreCompanies(prisma, companies);
    await prisma.$disconnect();
    rmSync(storage, { recursive: true, force: true });
  });

  it('draws the styled file the first time, keeps it, and the gallery says it is up to date', async () => {
    let gallery = await panel('owner', 'get', '/catalogo/fotos?estado=todos').expect(200);
    expect(gallery.body.fotos).toEqual([expect.objectContaining({ id: photo, estilo: 'NO' })]);

    const first = await styled('owner').expect(200);
    expect(first.headers['content-type']).toContain('image/jpeg');
    expect(first.headers['cache-control']).toBe('private, no-cache');
    expect(await sharp(first.body as Buffer).metadata()).toMatchObject({
      format: 'jpeg',
      width: 1080,
      height: 1080,
    });
    const drawn = await row();
    expect(drawn.estiloKey).toMatch(new RegExp(String.raw`^${shop.id}/.+-estilo\.jpg$`));
    expect(drawn.estiloHash).toMatch(/^[0-9a-f]{24}$/);
    // The internal file names never reach the panel.
    expect(JSON.stringify(gallery.body)).not.toContain(drawn.storageKey);

    // Asked again with nothing changed: the same file, not drawn again.
    await styled('owner').expect(200);
    expect((await row()).estiloKey).toBe(drawn.estiloKey);
    gallery = await panel('owner', 'get', '/catalogo/fotos?estado=todos').expect(200);
    expect(gallery.body.fotos[0].estilo).toBe('AL_DIA');
    // Anyone who sees the catalog can see it (CATALOG_VIEW).
    await styled('seller').expect(200);
  });

  it('draws it again after the adjustment or the brand style changes, removing the old file', async () => {
    const before = await row();
    await panel('owner', 'patch', `/catalogo/productos/${product}/fotos/${photo}`)
      .send({ ajuste: { brillo: 10, contraste: 0, saturacion: 0, calidez: 8 } })
      .expect(200);
    let gallery = await panel('owner', 'get', '/catalogo/fotos?estado=todos').expect(200);
    expect(gallery.body.fotos[0].estilo).toBe('DESACTUALIZADA');
    await styled('owner').expect(200);
    const adjusted = await row();
    expect(adjusted.estiloKey).not.toBe(before.estiloKey);
    expect(adjusted.estiloHash).not.toBe(before.estiloHash);
    expect(existsSync(path.join(storage, String(before.estiloKey)))).toBe(false);
    expect(existsSync(path.join(storage, String(adjusted.estiloKey)))).toBe(true);
    // The original is still the file that was uploaded.
    expect(adjusted.storageKey).toBe(before.storageKey);
    expect(existsSync(path.join(storage, adjusted.storageKey))).toBe(true);

    await prisma.empresa.update({
      where: { id: shop.id },
      data: {
        configuracion: { marca: { paleta: 'naranja', publicacion: { ...STYLE, foto: 'MARCO' } } },
      },
    });
    gallery = await panel('owner', 'get', '/catalogo/fotos?estado=todos').expect(200);
    expect(gallery.body.fotos[0].estilo).toBe('DESACTUALIZADA');
    await styled('owner').expect(200);
    expect((await row()).estiloHash).not.toBe(adjusted.estiloHash);
  });

  it('another Business never finds the photo, and a file that cannot be read says so', async () => {
    await styled('otherOwner').expect(404);
    await panel('owner', 'get', `/catalogo/productos/${product}/fotos/no-existe/estilo`).expect(
      404,
    );
    broken = await upload(Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), randomBytes(64)]));
    await styled('owner', broken).expect(422);
  });

  it('removing the photo removes its styled file too (BR-FOTO-001)', async () => {
    const { estiloKey } = await row();
    expect(estiloKey).toBeTruthy();
    await panel('owner', 'delete', `/catalogo/productos/${product}/fotos/${photo}`).expect(200);
    expect(existsSync(path.join(storage, String(estiloKey)))).toBe(false);
  });
});
