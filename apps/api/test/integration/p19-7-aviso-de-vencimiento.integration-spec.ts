import type { ChildProcess } from 'node:child_process';
import request from 'supertest';
import { CompanyScopedPrismaService } from '../../src/prisma/company-scoped-prisma.service';
import { InventoryService } from '../../src/inventory/inventory.service';
import { PrismaService } from '../../src/prisma/prisma.service';
import { spawnApi } from './helpers/api-server.fixture';
import { signStaffToken } from './helpers/staff-token.fixture';
import { waitPort } from './helpers/store-catalog.fixture';

/**
 * SSD-INV-001 D-INV-06 A (Owner, 2026-12-21). How many days ahead the expiry alert looks is a
 * setting of each business (Empresa.configuracion.inventario), 7 by default. Changing it asks the
 * same as adjusting stock, keeps the business's other settings and is in the audit trail.
 */
describe('P19-7 — días de aviso de vencimiento por negocio', () => {
  const PORT = '3515';
  const BASE = `http://127.0.0.1:${PORT}`;
  const DAY = 24 * 60 * 60 * 1000;
  let prisma: PrismaService;
  let inventory: InventoryService;
  let server: ChildProcess;
  let suffix: number;
  let company: string;
  const people: Record<string, { usuarioId: string; auth: string }> = {};

  async function person(role: 'OWNER' | 'VENDEDOR', key: string, legacy: string[]) {
    const email = `p19-7-${key}-${suffix}@example.test`;
    const usuario = await prisma.usuario.create({
      data: { businessId: company, nombre: `P19-7 ${key}`, email, activo: true, rol: role },
      select: { id: true },
    });
    const user = await prisma.user.create({
      data: { email: `user-${email}`, nombre: `P19-7 ${key}`, usuarioId: usuario.id },
      select: { id: true },
    });
    await prisma.membership.create({
      data: { userId: user.id, businessId: company, role, status: 'ACTIVE' },
    });
    // In `shadow` the legacy assignment decides the route guards.
    for (const nombre of legacy) {
      const permiso = await prisma.permiso.upsert({
        where: { nombre },
        update: {},
        create: { nombre },
        select: { id: true },
      });
      await prisma.usuarioPermiso.create({
        data: { businessId: company, usuarioId: usuario.id, permisoId: permiso.id },
      });
    }
    people[key] = {
      usuarioId: usuario.id,
      auth: `Bearer ${signStaffToken({ sub: usuario.id, email, nombre: key, businessId: company, permisos: [] })}`,
    };
  }

  const setDays = (who: string, diasAvisoVencimiento: unknown) =>
    request(BASE)
      .put('/inventario/configuracion')
      .set('Authorization', people[who].auth)
      .send({ diasAvisoVencimiento });

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    inventory = new InventoryService(new CompanyScopedPrismaService(prisma));
    suffix = Date.now();
    company = (
      await prisma.empresa.create({
        data: {
          nombre: `P19-7 ${suffix}`,
          slug: `p19-7-${suffix}`,
          configuracion: { ventas: { topeDescuentoManual: 10 } },
        },
      })
    ).id;
    await person('OWNER', 'owner', ['inventario.ajustes']);
    await person('VENDEDOR', 'seller', []);
    const familia = await prisma.familia.create({
      data: { businessId: company, nombre: `P19-7 F ${suffix}`, prefijo: 'LE' },
    });
    const subfamilia = await prisma.subfamilia.create({
      data: { businessId: company, familiaId: familia.id, nombre: 'General', prefijo: 'GEN' },
    });
    const tipo = await prisma.tipo.create({
      data: { businessId: company, subfamiliaId: subfamilia.id, nombre: 'General', prefijo: 'GEN' },
    });
    const subtipo = await prisma.subtipo.create({
      data: { businessId: company, tipoId: tipo.id, nombre: 'General', prefijo: 'GEN' },
    });
    const product = await prisma.producto.create({
      data: {
        businessId: company,
        nombre: `P19-7 Leche ${suffix}`,
        codigoInterno: `P197-${suffix}`,
        familiaId: familia.id,
        subfamiliaId: subfamilia.id,
        tipoId: tipo.id,
        subtipoId: subtipo.id,
        unidadBase: 'UNIDAD',
        costo: 10,
        precioMinorista: 20,
        controlaVencimiento: true,
      },
    });
    // Expires in 10 days: outside the default 7, inside 15.
    await prisma.lote.create({
      data: {
        businessId: company,
        productoId: product.id,
        numeroLote: 'L-10',
        cantidad: 4,
        vencimiento: new Date(Date.now() + 10 * DAY),
      },
    });
    server = spawnApi({ PORT });
    await waitPort(Number(PORT));
  }, 120000);

  afterAll(async () => {
    if (server && !server.killed) server.kill();
    const usuarioIds = Object.values(people).map((p) => p.usuarioId);
    await prisma.auditLog.deleteMany({ where: { businessId: company } });
    await prisma.lote.deleteMany({ where: { businessId: company } });
    await prisma.producto.deleteMany({ where: { businessId: company } });
    await prisma.subtipo.deleteMany({ where: { businessId: company } });
    await prisma.tipo.deleteMany({ where: { businessId: company } });
    await prisma.subfamilia.deleteMany({ where: { businessId: company } });
    await prisma.familia.deleteMany({ where: { businessId: company } });
    await prisma.usuarioPermiso.deleteMany({ where: { usuarioId: { in: usuarioIds } } });
    await prisma.membership.deleteMany({ where: { businessId: company } });
    await prisma.user.deleteMany({ where: { usuarioId: { in: usuarioIds } } });
    await prisma.usuario.deleteMany({ where: { businessId: company } });
    await prisma.empresa.deleteMany({ where: { id: company } });
    await prisma.$disconnect();
  });

  it('a business that has not chosen gets the default', async () => {
    const days = (await inventory.settingsOf(company)).diasAvisoVencimiento;
    const alerts = await inventory.alerts(company);
    expect(alerts.diasAnticipacion).toBe(days);
    // The lot expiring in 10 days only shows when the default reaches it.
    expect(alerts.lotesPorVencer.length).toBe(days >= 10 ? 1 : 0);
  });

  it('only who adjusts stock changes the days, within 1 to 90', async () => {
    await setDays('seller', 15).expect(403);
    await setDays('owner', 0).expect(400);
    await setDays('owner', 91).expect(400);
    await setDays('owner', 2.5).expect(400);
  });

  it('the chosen days drive the alert, keep the other settings and are audited', async () => {
    const res = await setDays('owner', 15).expect(200);
    expect(res.body).toEqual({ diasAvisoVencimiento: 15 });
    const alerts = await inventory.alerts(company);
    expect(alerts.diasAnticipacion).toBe(15);
    expect(alerts.lotesPorVencer.map((l) => l.numeroLote)).toEqual(['L-10']);
    const business = await prisma.empresa.findUniqueOrThrow({ where: { id: company } });
    expect(business.configuracion).toMatchObject({
      ventas: { topeDescuentoManual: 10 },
      inventario: { diasAvisoVencimiento: 15 },
    });
    const [entry] = await prisma.auditLog.findMany({
      where: { businessId: company, accion: 'INVENTARIO_AVISO_VENCIMIENTO' },
    });
    expect(entry.valoresPosteriores).toEqual({ diasAvisoVencimiento: 15 });
    const read = await request(BASE)
      .get('/inventario/configuracion')
      .set('Authorization', people.seller.auth)
      .expect(200);
    expect(read.body).toEqual({ diasAvisoVencimiento: 15 });
  });
});
