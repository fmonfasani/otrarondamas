import type { ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import request from 'supertest';
import { PrismaService } from '../../src/prisma/prisma.service';
import { spawnApi } from './helpers/api-server.fixture';
import { signStaffToken } from './helpers/staff-token.fixture';
import { deleteMessagingOf, deleteStoreCompanies, waitPort } from './helpers/store-catalog.fixture';

/**
 * D-PAY-21 / BR-PAY-034 (SPEC-PAY-001 §37.5) — the account a store's customers transfer to. Only
 * the Owner sees or changes it; the CBU/CVU check digits and the alias format are checked; the
 * audit keeps only whether it is on and the last digits; each store keeps its own.
 */
describe('Cobro por transferencia: cuenta del negocio', () => {
  const PORT = '3547';
  const BASE = `http://127.0.0.1:${PORT}`;
  // A CBU published as an example, with valid check digits.
  const CBU = '2850590940090418135201';
  let prisma: PrismaService;
  let server: ChildProcess;
  let suffix: number;
  const companies: Record<string, { id: string; slug: string }> = {};
  const people: Record<string, { usuarioId: string; auth: string }> = {};
  const password = randomUUID();

  async function person(company: string, role: 'OWNER' | 'VENDEDOR', key: string) {
    const empresaId = companies[company].id;
    const email = `transf-${key}-${suffix}@example.test`;
    const usuario = await prisma.usuario.create({
      data: {
        businessId: empresaId,
        nombre: key,
        email,
        activo: true,
        rol: role,
        passwordHash: await bcrypt.hash(password, 4),
        estadoLegajo: 'APROBADO',
      },
      select: { id: true },
    });
    const user = await prisma.user.create({
      data: { email: `user-${email}`, nombre: key, usuarioId: usuario.id },
      select: { id: true },
    });
    await prisma.membership.create({
      data: { userId: user.id, businessId: empresaId, role, status: 'ACTIVE' },
    });
    people[key] = {
      usuarioId: usuario.id,
      auth: `Bearer ${signStaffToken({ sub: usuario.id, email, nombre: key, businessId: empresaId, permisos: [] })}`,
    };
  }

  const put = (who: string, body: Record<string, unknown>) =>
    request(BASE).put('/negocio/transferencia').set('Authorization', people[who].auth).send(body);

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    suffix = Date.now();
    for (const key of ['main', 'other']) {
      companies[key] = await prisma.empresa.create({
        data: {
          nombre: `Transf ${key} ${suffix}`,
          slug: `transf-${key}-${suffix}`,
          configuracion: {},
        },
        select: { id: true, slug: true },
      });
    }
    await person('main', 'OWNER', 'owner');
    await person('main', 'VENDEDOR', 'vendedor');
    await person('other', 'OWNER', 'otherOwner');
    server = spawnApi({ PORT });
    await waitPort(Number(PORT));
  }, 120000);

  afterAll(async () => {
    if (server && !server.killed) server.kill();
    const ids = Object.values(companies).map((c) => c.id);
    const usuarioIds = Object.values(people).map((p) => p.usuarioId);
    await deleteMessagingOf(prisma, ids);
    await prisma.auditLog.deleteMany({ where: { businessId: { in: ids } } });
    await prisma.membership.deleteMany({ where: { businessId: { in: ids } } });
    await prisma.user.deleteMany({ where: { usuarioId: { in: usuarioIds } } });
    await prisma.usuario.deleteMany({ where: { id: { in: usuarioIds } } });
    await deleteStoreCompanies(prisma, ids);
    await prisma.$disconnect();
  });

  it('starts off; only the Owner sees or changes it', async () => {
    const seen = await request(BASE)
      .get('/negocio/transferencia')
      .set('Authorization', people.owner.auth)
      .expect(200);
    expect(seen.body).toEqual({
      transferencia: { activo: false, alias: null, cbu: null, titular: null },
    });
    await request(BASE)
      .get('/negocio/transferencia')
      .set('Authorization', people.vendedor.auth)
      .expect(403);
    await put('vendedor', { activo: false, alias: 'tienda.ana' }).expect(403);
    await request(BASE).get('/negocio/transferencia').expect(401);
  });

  it('checks the alias and the CBU/CVU, and needs where and to whom to turn it on', async () => {
    const badCbu = await put('owner', { activo: false, cbu: '2850590940090418135202' }).expect(400);
    expect(badCbu.body.message).toContain('no coincide');
    const badAlias = await put('owner', { activo: false, alias: 'mal' }).expect(400);
    expect(badAlias.body.message).toContain('de 6 a 20 caracteres');
    const noHolder = await put('owner', { activo: true, alias: 'tienda.ana' }).expect(400);
    expect(noHolder.body.message).toContain('el titular de la cuenta');
  });

  it('saves the account and audits only whether it is on and the last digits', async () => {
    const saved = await put('owner', {
      activo: true,
      alias: ' tienda.ana ',
      cbu: '2850590-9 40090418135201',
      titular: 'Ana Gómez',
    }).expect(200);
    expect(saved.body.transferencia).toEqual({
      activo: true,
      alias: 'tienda.ana',
      cbu: CBU,
      titular: 'Ana Gómez',
    });
    const audits = await prisma.auditLog.findMany({
      where: { businessId: companies.main.id, accion: 'NEGOCIO_TRANSFERENCIA' },
    });
    expect(audits).toHaveLength(1);
    expect(JSON.stringify(audits[0])).not.toContain(CBU);
    expect(JSON.stringify(audits[0])).not.toContain('Ana Gómez');
  });

  it('keeps each store’s account to itself', async () => {
    await put('otherOwner', { activo: false, alias: 'otra.tienda' }).expect(200);
    const main = await request(BASE)
      .get('/negocio/transferencia')
      .set('Authorization', people.owner.auth)
      .expect(200);
    expect(main.body.transferencia.alias).toBe('tienda.ana');
    const other = await request(BASE)
      .get('/negocio/transferencia')
      .set('Authorization', people.otherOwner.auth)
      .expect(200);
    expect(other.body.transferencia).toEqual({
      activo: false,
      alias: 'otra.tienda',
      cbu: null,
      titular: null,
    });
  });
});
