import type { ChildProcess } from 'node:child_process';
import { JwtService } from '@nestjs/jwt';
import request from 'supertest';
import { AttributionRecorderService } from '../../src/attribution/attribution-recorder.service';
import { AttributionUpkeepService } from '../../src/attribution/attribution-upkeep.service';
import { CompanyScopedPrismaService } from '../../src/prisma/company-scoped-prisma.service';
import { AttributionProcessService } from '../../src/process-intelligence/attribution-process.service';
import { attributionReport } from '../../src/process-intelligence/process-report';
import { PrismaService } from '../../src/prisma/prisma.service';
import { TenantPrismaService } from '../../src/prisma/tenant-prisma.service';
import { spawnApi } from './helpers/api-server.fixture';
import { signStaffToken } from './helpers/staff-token.fixture';
import {
  createStoreProduct,
  deleteMessagingOf,
  deleteStoreCompanies,
  waitPort,
} from './helpers/store-catalog.fixture';

/**
 * SSD-ATR-001, stage C: from the proposal to the money. The creator accepts before anything counts;
 * a sale counts once; voids and returns take it back; the creator never sees who bought.
 * Real API and DB; the recorder runs as `wapsell_app` inside each business.
 */
describe('SSD-ATR-001 — códigos, atribuciones y tableros', () => {
  const PORT = '3563';
  const BASE = `http://127.0.0.1:${PORT}`;
  let prisma: PrismaService;
  let app: TenantPrismaService;
  let recorder: AttributionRecorderService;
  let server: ChildProcess;
  let output = '';
  let suffix: string;
  let shop: string;
  let other: string;
  let product: string;
  const staff: Record<string, { auth: string; usuarioId: string; userId: string }> = {};
  const people: Record<string, { auth: string; userId: string; compradorId: string }> = {};

  const business = async (tag: string) =>
    (
      await prisma.empresa.create({
        data: { nombre: `ATRC ${tag} ${suffix}`, slug: `atrc-${tag}-${suffix}`, configuracion: {} },
        select: { id: true },
      })
    ).id;

  async function member(key: string, businessId: string, role: 'OWNER' | 'VENDEDOR') {
    const email = `atrc-${key}-${suffix}@example.test`;
    const usuario = await prisma.usuario.create({
      data: { businessId, nombre: key, email, activo: true, rol: role },
      select: { id: true },
    });
    const user = await prisma.user.create({
      data: { email: `u-${email}`, nombre: key, usuarioId: usuario.id },
    });
    await prisma.membership.create({
      data: { userId: user.id, businessId, role, status: 'ACTIVE' },
    });
    const token = signStaffToken({
      sub: usuario.id,
      email,
      nombre: key,
      businessId,
      permisos: [],
    });
    staff[key] = { auth: `Bearer ${token}`, usuarioId: usuario.id, userId: user.id };
  }

  async function creator(key: string, estado = 'PUBLICADO') {
    const { id: userId } = await prisma.user.create({
      data: { email: `atrc-${key}-${suffix}@example.test`, nombre: key },
    });
    const { id: compradorId } = await prisma.comprador.create({
      data: {
        userId,
        email: `atrc-c-${key}-${suffix}@example.test`,
        nombre: key,
        emailVerificadoAt: new Date(),
      },
    });
    await prisma.networkProfile.create({
      data: { userId, alias: `${key}_${suffix}`, nombreVisible: key, visibilidad: 'PUBLICO' },
    });
    await prisma.userCapability.create({ data: { userId, tipo: 'CREADOR' } });
    await prisma.creatorProfile.create({ data: { userId, titular: key, estado } });
    const token = await new JwtService({ secret: process.env.JWT_SECRET }).signAsync({
      sub: compradorId,
      typ: 'comprador',
    });
    people[key] = { auth: `Bearer ${token}`, userId, compradorId };
  }

  const as = (who: string, method: 'get' | 'post' | 'put', path: string) =>
    request(BASE)
      [method](path)
      .set('Authorization', (staff[who] ?? people[who]).auth);
  const propose = (who: string, key: string, codigo: string) =>
    as(who, 'post', '/red/atribucion/codigos').send({ creadorAlias: `@${key}_${suffix}`, codigo });
  const accepted = async (key: string, codigo: string) => {
    const { body } = await propose('owner', key, codigo).expect(201);
    await as(key, 'post', `/red/creador/codigos/${shop}/${body.id}/aceptar`).expect(200);
    return body.id as string;
  };
  const sell = async (codigoAtribucion: string, cantidad = 1, over: object = {}) => {
    const res = await as('owner', 'post', '/ventas')
      .send({
        canal: 'presencial',
        items: [{ productoId: product, cantidad }],
        pagos: [{ medio: 'transferencia', monto: 10 * cantidad }],
        codigoAtribucion,
        ...over,
      })
      .expect(201);
    expect(res.body.atribucion.estado).toBe('CAPTURADA');
    return res.body.id as string;
  };
  const recordOf = (ventaId: string) =>
    prisma.attributionRecord.findFirst({
      where: { ventaId },
      include: { AttributionAdjustment: true },
    });
  /** A return straight in the DB, in its last state (the recorder only reads it). */
  async function returned(ventaId: string, cantidad: number, refund: 'EXITO' | 'RECHAZADO') {
    const venta = await prisma.venta.findUniqueOrThrow({
      where: { id: ventaId },
      include: { VentaItem: true },
    });
    const monto = 10 * cantidad;
    const { id } = await prisma.devolucionCliente.create({
      data: {
        businessId: shop,
        clienteId: venta.clienteId as string,
        ventaId,
        creadoPorId: staff.owner.usuarioId,
        estado: 'PROCESADA',
        fechaProcesada: new Date(),
        ventaFecha: venta.createdAt,
        montoTotal: monto,
        montoReembolsable: monto,
        motivo: 'prueba',
        DevolucionClienteItem: {
          create: [
            {
              ventaItemId: venta.VentaItem[0].id,
              productoId: product,
              cantidad,
              precioUnitarioOriginal: 10,
              precioDevuelto: 10,
              montoLineaDevuelto: monto,
            },
          ],
        },
      },
    });
    await prisma.reembolso.create({
      data: {
        devolucionClienteId: id,
        businessId: shop,
        estado: refund,
        montoReembolsable: monto,
        montoActual: refund === 'EXITO' ? monto : 0,
      },
    });
  }
  const customer = async (tag: string, compradorId?: string) =>
    (
      await prisma.cliente.create({
        data: {
          businessId: shop,
          nombre: tag,
          email: `atrc-cl-${tag}-${suffix}@example.test`,
          compradorId,
        },
      })
    ).id;

  beforeAll(async () => {
    prisma = new PrismaService();
    app = new TenantPrismaService();
    await Promise.all([prisma.$connect(), app.$connect()]);
    const scoped = new CompanyScopedPrismaService(app);
    recorder = new AttributionRecorderService(
      prisma,
      scoped,
      new AttributionUpkeepService(prisma, scoped),
    );
    suffix = Date.now().toString(36);
    shop = await business('shop');
    other = await business('other');
    await member('owner', shop, 'OWNER');
    await member('seller', shop, 'VENDEDOR');
    await member('rival', other, 'OWNER');
    for (const key of ['juana', 'pedro', 'lola', 'mora', 'rita']) await creator(key);
    await creator('oculta', 'OCULTO');
    product = (await createStoreProduct(prisma, shop, 'ATRC', 'A', Date.now())).id;
    await prisma.lote.updateMany({ where: { productoId: product }, data: { cantidad: 500 } });
    server = spawnApi({ PORT }, 'pipe');
    for (const out of [server.stdout, server.stderr]) out?.on('data', (d) => (output += d));
    await waitPort(Number(PORT));
  }, 120000);

  afterAll(async () => {
    if (server && !server.killed) server.kill();
    const companies = [shop, other];
    const scope = { where: { businessId: { in: companies } } };
    const persons = Object.values(people).map((p) => p.userId);
    const mine = { where: { userId: { in: persons } } };
    await deleteMessagingOf(prisma, companies);
    await prisma.attributionAdjustment.deleteMany(scope);
    await prisma.attributionRecord.deleteMany(scope);
    await prisma.attributionCapture.deleteMany(scope);
    await prisma.attributionCode.deleteMany(scope);
    await prisma.auditLog.deleteMany(scope);
    await prisma.devolucionCliente.deleteMany(scope);
    await prisma.pago.deleteMany(scope);
    await prisma.ventaItem.deleteMany(scope);
    await prisma.venta.deleteMany(scope);
    await prisma.pedido.deleteMany(scope);
    await prisma.movimientoStock.deleteMany(scope);
    await prisma.membership.deleteMany(scope);
    await prisma.legajo.deleteMany(scope);
    await prisma.cliente.deleteMany(scope);
    await prisma.comprador.deleteMany(mine);
    await prisma.creatorProfile.deleteMany(mine);
    await prisma.userCapability.deleteMany(mine);
    await prisma.networkProfile.deleteMany(mine);
    const team = Object.values(staff);
    await prisma.user.deleteMany({
      where: { id: { in: [...persons, ...team.map((s) => s.userId)] } },
    });
    await prisma.ventaContadorDiario.deleteMany(scope);
    await prisma.usuario.deleteMany({ where: { id: { in: team.map((s) => s.usuarioId) } } });
    await deleteStoreCompanies(prisma, companies);
    await Promise.all([prisma.$disconnect(), app.$disconnect()]);
  }, 60000);

  it('BR-ATR-002: a proposal counts nothing until its creator accepts it', async () => {
    const { body } = await propose('owner', 'juana', ' juana10 ').expect(201);
    expect(body).toMatchObject({ codigo: 'JUANA10', estado: 'PROPUESTO' });
    const early = await as('owner', 'post', '/ventas').send({
      canal: 'presencial',
      items: [{ productoId: product, cantidad: 1 }],
      pagos: [{ medio: 'transferencia', monto: 10 }],
      codigoAtribucion: 'JUANA10',
    });
    expect(early.body.atribucion.estado).toBe('NO_VALIDA');

    const mine = await as('juana', 'get', '/red/creador/codigos').expect(200);
    expect(mine.body).toEqual([
      expect.objectContaining({
        id: body.id,
        businessId: shop,
        estado: 'PROPUESTO',
        comercio: { nombre: `ATRC shop ${suffix}`, slug: `atrc-shop-${suffix}` },
      }),
    ]);
    // Someone else's proposal does not exist (R-RED-008).
    await as('pedro', 'post', `/red/creador/codigos/${shop}/${body.id}/aceptar`).expect(404);
    await as('juana', 'post', `/red/creador/codigos/${shop}/${body.id}/aceptar`).expect(200);
    const twice = await as('juana', 'post', `/red/creador/codigos/${shop}/${body.id}/rechazar`);
    expect(twice.status).toBe(409);
    expect(twice.body.code).toBe('CODIGO_ESTADO_INVALIDO');
    const ventaId = await sell('JUANA10');
    await recorder.tick();
    expect(await recordOf(ventaId)).toMatchObject({ estado: 'VIGENTE' });
  });

  it('PR D: the creator is told of a proposal, once a day at most from the same business', async () => {
    // No mail provider here: the API says to whom it could not write.
    const tried = () => output.split(`exhausted for atrc-c-juana-${suffix}@`).length - 1;
    for (let i = 0; i < 50 && tried() === 0; i += 1) await new Promise((r) => setTimeout(r, 100));
    expect(tried()).toBe(1);
  });

  it('refuses what the rules refuse, each with its reason', async () => {
    const code = async (res: request.Test, status: number) => {
      const { body } = await res.expect(status);
      return body.code;
    };
    expect(await code(propose('owner', 'juana', 'JUANA20'), 409)).toBe('CREADOR_YA_TIENE_CODIGO');
    expect(await code(propose('owner', 'pedro', 'JUANA10'), 409)).toBe('CODIGO_EN_USO');
    expect(await code(propose('owner', 'pedro', 'a-b'), 400)).toBe('CODIGO_INVALIDO');
    expect(await code(propose('owner', 'oculta', 'OCULTA1'), 404)).toBe('CREADOR_NO_ENCONTRADO');
    expect(await code(propose('owner', 'nadie', 'NADIE1'), 404)).toBe('CREADOR_NO_ENCONTRADO');
  });

  it('two proposals at once to the same creator leave one code', async () => {
    const answers = await Promise.all([
      propose('owner', 'lola', 'LOLA1'),
      propose('owner', 'lola', 'LOLA2'),
    ]);
    expect(answers.map((r) => r.status).sort((a, b) => a - b)).toEqual([201, 409]);
  });

  it('only Owner and Admin see it, and never another business', async () => {
    await as('seller', 'get', '/red/atribucion/resumen').expect(403);
    await propose('seller', 'pedro', 'PEDRO1').expect(403);
    const rival = await as('rival', 'get', '/red/atribucion/codigos').expect(200);
    expect(rival.body).toEqual([]);
    const [code] = await prisma.attributionCode.findMany({ where: { codigo: 'JUANA10' } });
    await as('rival', 'post', `/red/atribucion/codigos/${code.id}/pausar`).expect(404);
    await as('rival', 'get', `/red/atribucion/codigos/${code.id}/historial`).expect(404);
    await as('owner', 'post', `/red/atribucion/codigos/${code.id}/borrar`).expect(404);
    await request(BASE).get('/red/creador/codigos').expect(401);
  });

  it('D-ADS-01: the seller sees whose code it is, and only a live one of this business', async () => {
    const ask = async (who: string, codigo: string) =>
      (await as(who, 'get', `/red/atribucion/consulta?codigo=${codigo}`).expect(200)).body;
    expect(await ask('seller', 'juana10')).toEqual({
      codigo: 'JUANA10',
      valido: true,
      alias: `juana_${suffix}`,
    });
    const no = { valido: false, alias: null };
    expect(await ask('seller', 'NADIE')).toMatchObject(no);
    expect(await ask('rival', 'JUANA10')).toMatchObject(no);
  });

  it('a sale is attributed once; voiding it reverts it', async () => {
    const ventaId = await sell('JUANA10', 3);
    await recorder.tick();
    await recorder.tick();
    const record = await recordOf(ventaId);
    expect(record?.montoAtribuido.toFixed(2)).toBe('30.00');
    const venta = await prisma.venta.findUniqueOrThrow({ where: { id: ventaId } });
    expect(record?.createdAt).toEqual(venta.createdAt);

    await prisma.venta.update({
      where: { id: ventaId },
      data: { estado: 'ANULADA', anuladaAt: new Date() },
    });
    await recorder.tick();
    await recorder.tick();
    const reverted = await recordOf(ventaId);
    expect(reverted?.estado).toBe('REVERTIDA');
    expect(reverted?.AttributionAdjustment.map((a) => [a.motivo, a.monto.toFixed(2)])).toEqual([
      ['ANULACION', '-30.00'],
    ]);
  });

  it('BR-ATR-007/009: a delivered order counts by its capture, without the delivery fee', async () => {
    const code = await prisma.attributionCode.findFirstOrThrow({ where: { codigo: 'JUANA10' } });
    const clienteId = await customer('pedido');
    const order = await prisma.pedido.create({
      data: {
        businessId: shop,
        clienteId,
        canalOrigen: 'online',
        estado: 'ENTREGADO',
        total: 20,
        costoEnvio: 5,
      },
    });
    await prisma.attributionCapture.create({
      data: {
        businessId: shop,
        origenTipo: 'PEDIDO',
        origenId: order.id,
        codeId: code.id,
        via: 'CODIGO_CHECKOUT',
      },
    });
    await recorder.tick();
    expect(
      await prisma.attributionRecord.count({ where: { codeId: code.id, montoAtribuido: 20 } }),
    ).toBe(0);
    const venta = await prisma.venta.create({
      data: {
        businessId: shop,
        usuarioId: staff.owner.usuarioId,
        clienteId,
        pedidoId: order.id,
        canal: 'online',
        total: 20,
        costoEnvio: 5,
      },
    });
    await recorder.tick();
    expect((await recordOf(venta.id))?.montoAtribuido.toFixed(2)).toBe('20.00');
    // Voided here, so that the dashboards below count only the counter sales.
    await prisma.venta.update({ where: { id: venta.id }, data: { estado: 'ANULADA' } });
    await recorder.tick();
  });

  it('returns take their part, a refused one nothing, and the last one reverts it', async () => {
    const clienteId = await customer('comun');
    const ventaId = await sell('JUANA10', 4, { clienteId });
    await recorder.tick();
    await returned(ventaId, 2, 'RECHAZADO');
    await recorder.tick();
    expect((await recordOf(ventaId))?.AttributionAdjustment).toEqual([]);
    await returned(ventaId, 1, 'EXITO');
    await recorder.tick();
    await recorder.tick();
    const partial = await recordOf(ventaId);
    expect(partial?.estado).toBe('VIGENTE');
    expect(partial?.AttributionAdjustment.map((a) => a.monto.toFixed(2))).toEqual(['-10.00']);
    await returned(ventaId, 3, 'EXITO');
    await recorder.tick();
    const whole = await recordOf(ventaId);
    expect(whole?.estado).toBe('REVERTIDA');
    const taken = whole?.AttributionAdjustment.reduce((sum, a) => sum + Number(a.monto), 0);
    expect(taken).toBe(-40);
  });

  it('BR-ATR-008: what the creator buys with their own code does not count', async () => {
    const clienteId = await customer('ella', people.juana.compradorId);
    const ventaId = await sell('JUANA10', 1, { clienteId });
    await recorder.tick();
    expect(await recordOf(ventaId)).toBeNull();
  });

  it('the dashboards add up, and the creator never sees who bought', async () => {
    const clienteId = await customer('secreta');
    await sell('JUANA10', 5, { clienteId });
    await recorder.tick();
    const { body } = await as('owner', 'get', '/red/atribucion/resumen').expect(200);
    // 10 (first sale) + 50; the two voided and the fully returned are the 3 reversals.
    expect(body).toMatchObject({ ventas: 2, montoNeto: '60.00', reversiones: 3 });
    expect(body.creadoresActivos).toBe(1);
    expect(body.porcentajeConCodigo).toBe(Math.round((2 / body.ventasDelNegocio) * 1000) / 10);
    const row = body.codigos.find((c: { codigo: string }) => c.codigo === 'JUANA10');
    expect(row).toMatchObject({ alias: `juana_${suffix}`, ventas: 2, montoNeto: '60.00' });
    expect(JSON.stringify(body)).not.toContain(people.juana.userId);

    const sales = await as('owner', 'get', '/red/atribucion/ventas?codigo=juana10').expect(200);
    expect(sales.body.total).toBe(5);
    expect(sales.body.ventas[0]).toMatchObject({ montoNeto: '50.00', estado: 'VIGENTE' });
    const bad = await as('owner', 'get', '/red/atribucion/resumen?desde=2020-01-01');
    expect(bad.status).toBe(400);

    const mine = await as('juana', 'get', '/red/creador/atribuciones').expect(200);
    expect(mine.body.comercios).toHaveLength(1);
    const [result] = mine.body.comercios;
    expect(result).toMatchObject({ ventas: 2, montoNeto: '60.00', reversiones: 3 });
    for (const sale of result.detalle) {
      expect(new Set(Object.keys(sale))).toEqual(new Set(['estado', 'fecha', 'monto']));
    }
    expect(JSON.stringify(mine.body)).not.toContain('secreta');
    const nobody = await as('pedro', 'get', '/red/creador/atribuciones').expect(200);
    expect(nobody.body.comercios).toEqual([]);
  });

  it('§28: the process logs tell the same story, inside the business and with nobody named', async () => {
    const process = new AttributionProcessService(new CompanyScopedPrismaService(app));
    const { report, log } = await attributionReport(process, shop);
    expect(report.atribucion).toMatchObject({ codigos: expect.any(Number), atribuidas: 5 });
    const juana = await prisma.attributionCode.findFirstOrThrow({
      where: { businessId: shop, codigo: 'JUANA10' },
    });
    expect(log.filter((e) => e.caseId === juana.id).map((e) => e.activity)).toEqual([
      'CodeProposed',
      'CodeAccepted',
    ]);
    expect(report.atribucion.reversionPorCodigo).toEqual([
      { codeId: juana.id, atribuidas: 5, revertidas: 3, porcentaje: 60 },
    ]);
    // Her own purchase: a capture that never counted, once the recorder had its time.
    const later = await process.eventLog(shop, new Date(Date.now() + 3_600_000));
    expect(later.filter((e) => e.activity === 'AttributionRejected')).toHaveLength(1);
    const text = JSON.stringify([report, log]);
    expect(text).not.toContain(people.juana.userId);
    expect(text).not.toContain('secreta');
    expect((await attributionReport(process, other)).log).toEqual([]);
  });

  it('§28.D: warns of a live code from 10 sales and 30% taken back, to who can act', async () => {
    const alerts = async (who: string) =>
      (await as(who, 'get', '/red/atribucion/alertas').expect(200)).body;
    // 3 of 5 went back: a high share, but still too few sales.
    expect(await alerts('owner')).toEqual([]);
    for (let i = 0; i < 5; i++) await sell('JUANA10');
    await recorder.tick();
    const { id } = await prisma.attributionCode.findFirstOrThrow({
      where: { businessId: shop, codigo: 'JUANA10' },
    });
    expect(await alerts('owner')).toEqual([
      { id, codigo: 'JUANA10', ventas: 10, revertidas: 3, porcentaje: 30 },
    ]);
    await as('seller', 'get', '/red/atribucion/alertas').expect(403);
    expect(await alerts('rival')).toEqual([]);
    // Paused, there is nothing left to decide.
    await as('owner', 'post', `/red/atribucion/codigos/${id}/pausar`).expect(200);
    expect(await alerts('owner')).toEqual([]);
    await as('owner', 'post', `/red/atribucion/codigos/${id}/activar`).expect(200);
  });

  it('the business pauses and resumes; the trail tells who did it', async () => {
    const id = await accepted('mora', 'MORA1');
    await as('owner', 'post', `/red/atribucion/codigos/${id}/pausar`).expect(200);
    await as('owner', 'post', `/red/atribucion/codigos/${id}/pausar`).expect(409);
    await as('owner', 'post', `/red/atribucion/codigos/${id}/activar`).expect(200);
    const { body } = await as('owner', 'get', `/red/atribucion/codigos/${id}/historial`);
    expect(body.map((h: { quien: string | null }) => h.quien)).toEqual([
      'owner',
      'owner',
      null,
      'owner',
    ]);
  });

  it('BR-ATR-014: a creator who pauses themself pauses their codes, and only they come back', async () => {
    const id = (await prisma.attributionCode.findFirstOrThrow({ where: { codigo: 'MORA1' } })).id;
    await as('mora', 'post', '/red/capacidades/creador/pausar').expect((r) => {
      if (r.status >= 300) throw new Error(JSON.stringify(r.body));
    });
    expect((await prisma.attributionCode.findUnique({ where: { id } }))?.estado).toBe('PAUSADO');
    const refused = await as('owner', 'post', `/red/atribucion/codigos/${id}/activar`).expect(409);
    expect(refused.body.code).toBe('CREADOR_NO_DISPONIBLE');
    await prisma.userCapability.updateMany({
      where: { userId: people.mora.userId },
      data: { estado: 'ACTIVA' },
    });
    await as('owner', 'post', `/red/atribucion/codigos/${id}/activar`).expect(200);
  });

  it('BR-ATR-017: blocking the store ends the code, and the store is not told why', async () => {
    const id = await accepted('rita', 'RITA1');
    await as('rita', 'put', `/auth/comprador/bloqueos/atrc-shop-${suffix}`).expect(200);
    expect((await prisma.attributionCode.findUnique({ where: { id } }))?.estado).toBe('BAJA');
    const res = await propose('owner', 'rita', 'RITA2').expect(404);
    expect(res.body.code).toBe('CREADOR_NO_ENCONTRADO');
    const { body } = await as('owner', 'get', `/red/atribucion/codigos/${id}/historial`);
    expect(JSON.stringify(body)).not.toMatch(/bloque/i);
  });

  it('a creator who deleted their account loses the code and gets nothing new', async () => {
    const ventaId = await sell('MORA1');
    await prisma.networkProfile.update({
      where: { userId: people.mora.userId },
      data: { estado: 'ANONIMIZADO', visibilidad: 'PRIVADO' },
    });
    await recorder.tick();
    const code = await prisma.attributionCode.findFirstOrThrow({ where: { codigo: 'MORA1' } });
    expect(code.estado).toBe('BAJA');
    const list = await as('owner', 'get', '/red/atribucion/codigos').expect(200);
    expect(list.body.find((c: { codigo: string }) => c.codigo === 'MORA1').alias).toBeNull();
    // Recorded only if the API's own sweep got there before the account was gone.
    expect((await recordOf(ventaId))?.estado ?? 'VIGENTE').toBe('VIGENTE');
  });
});
