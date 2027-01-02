import type { ChildProcess } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { PrismaService } from '../../src/prisma/prisma.service';
import { spawnApi } from './helpers/api-server.fixture';
import { signStaffToken } from './helpers/staff-token.fixture';
import { deleteStoreCompanies, waitPort } from './helpers/store-catalog.fixture';

/**
 * OR-B4-086 (Owner, 2027-01-02): Wapsell uploads the invoice of a Business's plan and its Owner, and
 * nobody else, downloads it.
 */
describe('OR-B4-086 — Wapsell invoices', () => {
  const PORT = '3486';
  const BASE = `http://127.0.0.1:${PORT}`;
  const PDF = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF\n');
  const invoice = { numero: 'c 00001-00000012', fecha: '2026-12-30', monto: '39000.50' };
  const storage = mkdtempSync(join(tmpdir(), 'facturas-'));
  const companies: string[] = [];
  const auth: Record<string, string> = {};
  let prisma: PrismaService;
  let server: ChildProcess;
  let suffix: number;
  let shop: string;
  let id: string;

  async function person(businessId: string, key: string, rol: 'OWNER' | 'ADMIN' = 'OWNER') {
    const email = `or-b4-086-${key}-${suffix}@example.test`;
    const usuario = await prisma.usuario.create({
      data: { businessId, nombre: key, email, activo: true, rol },
      select: { id: true },
    });
    const user = await prisma.user.create({
      data: { email: `user-${email}`, nombre: key, usuarioId: usuario.id },
      select: { id: true },
    });
    await prisma.membership.create({
      data: { userId: user.id, businessId, role: rol, status: 'ACTIVE' },
    });
    auth[key] =
      `Bearer ${signStaffToken({ sub: usuario.id, email, nombre: key, businessId, permisos: [] })}`;
    return email;
  }

  const upload = (fields: Partial<typeof invoice> = {}, who = auth.platform, file = PDF) => {
    const data = { ...invoice, ...fields };
    return request(BASE)
      .post(`/platform-admin/businesses/${shop}/facturas`)
      .set('Authorization', who)
      .field('numero', data.numero)
      .field('fecha', data.fecha)
      .field('monto', data.monto)
      .attach('archivo', file, 'factura.pdf');
  };
  const get = (path: string, who: string) => request(BASE).get(path).set('Authorization', who);

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    suffix = Date.now();
    for (const tag of ['hq', 'almacen', 'otro']) {
      const row = await prisma.empresa.create({
        data: {
          nombre: `OR-B4-086 ${tag} ${suffix}`,
          slug: `or-b4-086-${tag}-${suffix}`,
          configuracion: {},
        },
        select: { id: true },
      });
      companies.push(row.id);
    }
    shop = companies[1];
    const platformEmail = await person(companies[0], 'platform');
    await person(shop, 'owner');
    await person(shop, 'admin', 'ADMIN');
    await person(companies[2], 'stranger');
    server = spawnApi({
      PORT,
      PLATFORM_ADMIN_EMAILS: platformEmail,
      CATALOG_STORAGE_DIR: storage,
    });
    await waitPort(Number(PORT));
  }, 120000);

  afterAll(async () => {
    if (server && !server.killed) server.kill();
    const scope = { where: { businessId: { in: companies } } };
    const staff = await prisma.usuario.findMany({ ...scope, select: { id: true } });
    const people = { in: staff.map((row) => row.id) };
    await prisma.auditLog.deleteMany(scope);
    await prisma.membership.deleteMany(scope);
    await prisma.user.deleteMany({ where: { usuarioId: people } });
    await prisma.usuario.deleteMany({ where: { id: people } });
    await deleteStoreCompanies(prisma, companies);
    await prisma.$disconnect();
    rmSync(storage, { recursive: true, force: true });
  });

  it('only Wapsell uploads, and only a PDF with its number, day and amount', async () => {
    await upload({}, auth.owner).expect(403);
    await upload({}, auth.platform, Buffer.from('not a pdf')).expect(400);
    await upload({ fecha: '2999-01-01' }).expect(400);
    await upload({ monto: '0' }).expect(400);
    await upload({ numero: '../x' }).expect(400);
    const res = await upload().expect(201);
    expect(res.body).toMatchObject({
      numero: 'C 00001-00000012',
      fecha: '2026-12-30',
      monto: 39000.5,
    });
    id = res.body.id;
  });

  it('the same number is refused, and leaves no file behind', async () => {
    await upload({ numero: 'C  00001-00000012' }).expect(409);
    expect(readdirSync(join(storage, shop, 'facturas-wapsell'))).toHaveLength(1);
  });

  it('its Owner sees and downloads it; an admin and another business do not', async () => {
    const plan = await get('/suscripcion', auth.owner).expect(200);
    expect(plan.body.facturas).toEqual([expect.objectContaining({ id, monto: 39000.5 })]);
    const file = await get(`/suscripcion/facturas/${id}`, auth.owner).expect(200);
    expect(file.headers['content-type']).toContain('application/pdf');
    expect(file.headers['content-disposition']).toContain('factura-wapsell-C-00001-00000012.pdf');
    expect(Buffer.from(file.body).equals(PDF)).toBe(true);
    await get(`/suscripcion/facturas/${id}`, auth.admin).expect(403);
    await get(`/suscripcion/facturas/${id}`, auth.stranger).expect(404);
    expect((await get('/suscripcion', auth.stranger).expect(200)).body.facturas).toEqual([]);
  });

  it('one taken back disappears for the business, and its number can be uploaded again', async () => {
    const path = `/platform-admin/businesses/${shop}/facturas/${id}`;
    await get(path, auth.platform).expect(200);
    await request(BASE).post(`${path}/quitar`).set('Authorization', auth.owner).expect(403);
    await request(BASE).post(`${path}/quitar`).set('Authorization', auth.platform).expect(200);
    await request(BASE).post(`${path}/quitar`).set('Authorization', auth.platform).expect(404);
    await get(`/suscripcion/facturas/${id}`, auth.owner).expect(404);
    await upload().expect(201);
    const actions = await prisma.auditLog.findMany({
      where: { businessId: shop, entidadAfectada: 'FacturaWapsell' },
      select: { accion: true },
    });
    expect(actions.map((a) => a.accion).sort()).toEqual([
      'PLATFORM_FACTURA_QUITADA',
      'PLATFORM_FACTURA_SUBIDA',
      'PLATFORM_FACTURA_SUBIDA',
    ]);
  });
});
