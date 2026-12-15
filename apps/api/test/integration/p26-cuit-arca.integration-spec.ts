import { execFileSync, type ChildProcess } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { encryptSecret } from '../../src/payments/mercadopago/mercadopago-crypto';
import { PrismaService } from '../../src/prisma/prisma.service';
import { spawnApi } from './helpers/api-server.fixture';
import { signCustomerToken } from './helpers/customer-token.fixture';
import { signStaffToken } from './helpers/staff-token.fixture';
import {
  createStoreProduct,
  deleteStoreCompanies,
  waitPort,
} from './helpers/store-catalog.fixture';

/**
 * OR-B4-058 (Owner, 2026-11-30) — a Business's CUIT: the check digit, then ARCA (exists and is
 * active; warnings shown, not blocking), then the Mercado Pago account connected (same CUIT or
 * the DNI inside it). 90 days after the Business was created without a validated CUIT its store
 * takes no online orders; the Businesses that existed before the rule are exempt. ARCA and
 * Mercado Pago are local fakes; the CUITs are those of ARCA's test register.
 */
describe('P26 — CUIT validado con ARCA', () => {
  const PORT = '3440';
  const FAKE_ARCA_PORT = 3441;
  const FAKE_MP_PORT = 3442;
  const BASE = `http://127.0.0.1:${PORT}`;
  const tokenKey = randomBytes(32);
  /** Mercado Pago account holder of each fake access token. */
  const holders = new Map<string, { type: string; number: string }>();
  let arcaDown = false;
  const padronAsked: string[] = [];
  let wsaaCalls = 0;
  let fakeArca: Server;
  let fakeMp: Server;
  let prisma: PrismaService;
  let server: ChildProcess;
  let certDir: string;
  let suffix: number;
  const businesses: string[] = [];
  const users: string[] = [];
  const usuarios: string[] = [];

  const DAY = 24 * 60 * 60 * 1000;
  const persona = (inner: string) =>
    '<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body>' +
    '<ns2:getPersona_v2Response xmlns:ns2="http://a5.soap.ws.server.puc.sr/"><personaReturn>' +
    `${inner}</personaReturn></ns2:getPersona_v2Response></soap:Body></soap:Envelope>`;
  const fault = (text: string) =>
    '<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body><soap:Fault>' +
    `<faultcode>soap:Server</faultcode><faultstring>${text}</faultstring></soap:Fault></soap:Body></soap:Envelope>`;
  /** ARCA's test register, as it answered on 2026-11-30. */
  const REGISTER: Record<string, string> = {
    '30500010912': persona(
      '<datosGenerales><estadoClave>ACTIVO</estadoClave><idPersona>30500010912</idPersona>' +
        '<razonSocial>IGIKK OP EG IGKUKI GRSPITUIG</razonSocial><tipoPersona>JURIDICA</tipoPersona></datosGenerales>',
    ),
    '20201797064': persona(
      '<datosGenerales><apellido>VICTORIA CAROLINA</apellido><estadoClave>ACTIVO</estadoClave>' +
        '<idPersona>20201797064</idPersona><nombre>DARIO</nombre><tipoPersona>FISICA</tipoPersona></datosGenerales>' +
        '<errorMonotributo><error>La CUIT registra datos del monotributo incompletos. Debe declarar la categoría de Monotributo.</error>' +
        '<mensaje>No cumple con las condiciones para enviar datos monotributo</mensaje></errorMonotributo>',
    ),
    '20000000516': persona(
      '<errorConstancia><apellido>ERNESTO DANIEL</apellido>' +
        '<error>La CUIT fue cancelada de acuerdo a: DOMICILIO FISCAL ELECTRÓNICO NO CONSTITUIDO RG 4280.</error>' +
        '<idPersona>20000000516</idPersona></errorConstancia>',
    ),
  };

  async function business(tag: string, createdAt?: Date) {
    const empresa = await prisma.empresa.create({
      data: {
        nombre: `P26 ${tag} ${suffix}`,
        slug: `p26-${tag}-${suffix}`,
        configuracion: {},
        ...(createdAt ? { createdAt } : {}),
      },
      select: { id: true, slug: true },
    });
    businesses.push(empresa.id);
    return empresa;
  }

  async function staff(empresaId: string, role: 'OWNER' | 'ADMIN', tag: string) {
    const email = `p26-${tag}-${role.toLowerCase()}-${suffix}@example.test`;
    const usuario = await prisma.usuario.create({
      data: { businessId: empresaId, nombre: role, email, activo: true, rol: role },
      select: { id: true },
    });
    const user = await prisma.user.create({
      data: { email: `user-${email}`, nombre: role, usuarioId: usuario.id },
      select: { id: true },
    });
    await prisma.membership.create({
      data: { userId: user.id, businessId: empresaId, role, status: 'ACTIVE' },
    });
    usuarios.push(usuario.id);
    users.push(user.id);
    return `Bearer ${signStaffToken({ sub: usuario.id, email, nombre: role, businessId: empresaId, permisos: [] })}`;
  }

  /** The store's Mercado Pago account, as the OAuth callback stores it, held by `holder`. */
  async function connectMp(empresaId: string, holder: { type: string; number: string }) {
    const token = `APP_USR-${randomUUID()}`;
    holders.set(token, holder);
    await prisma.empresa.update({
      where: { id: empresaId },
      data: {
        configuracion: {
          mercadoPago: {
            userId: String(700000 + holders.size),
            accessToken: encryptSecret(token, tokenKey),
            refreshToken: null,
            publicKey: null,
            liveMode: false,
            expiresAt: new Date(Date.now() + 180 * DAY).toISOString(),
            connectedAt: new Date().toISOString(),
            connectedBy: 'test',
          },
        },
      },
    });
  }

  const setCuit = (auth: string, cuit: string) =>
    request(BASE).put('/negocio/cuit').set('Authorization', auth).send({ cuit });
  const verify = (auth: string) =>
    request(BASE).post('/negocio/cuit/verificar').set('Authorization', auth).expect(200);
  const status = (auth: string) =>
    request(BASE).get('/negocio/cuit').set('Authorization', auth).expect(200);

  beforeAll(async () => {
    // A throwaway certificate: the fake ARCA does not check the signature, but the API signs
    // with openssl exactly as in production.
    certDir = mkdtempSync(join(tmpdir(), 'p26-arca-'));
    execFileSync(
      'openssl',
      [
        'req',
        '-x509',
        '-newkey',
        'rsa:2048',
        '-nodes',
        '-days',
        '1',
        '-subj',
        '/CN=p26test',
        '-keyout',
        join(certDir, 'test.key'),
        '-out',
        join(certDir, 'test.crt'),
      ],
      { stdio: 'ignore' },
    );

    fakeArca = createServer((req, res) => {
      let body = '';
      req.on('data', (chunk) => (body += chunk));
      req.on('end', () => {
        const xml = (status: number, text: string) => {
          res.writeHead(status, { 'Content-Type': 'text/xml' });
          res.end(text);
        };
        if (req.url === '/wsaa') {
          wsaaCalls += 1;
          if (!/<wsaa:in0>[A-Za-z0-9+/=]{100,}<\/wsaa:in0>/.test(body)) {
            return xml(500, fault('cms.bad'));
          }
          const ta =
            '<loginTicketResponse><header><expirationTime>' +
            new Date(Date.now() + 12 * 3600 * 1000).toISOString() +
            '</expirationTime></header><credentials><token>TOKEN-P26</token><sign>SIGN-P26</sign></credentials></loginTicketResponse>';
          return xml(
            200,
            `<soapenv:Envelope><soapenv:Body><loginCmsResponse><loginCmsReturn>${ta
              .replace(/</g, '&lt;')
              .replace(
                />/g,
                '&gt;',
              )}</loginCmsReturn></loginCmsResponse></soapenv:Body></soapenv:Envelope>`,
          );
        }
        if (req.url === '/padron') {
          if (arcaDown) return xml(503, 'Service Unavailable');
          if (!body.includes('<token>TOKEN-P26</token>')) return xml(500, fault('token invalido'));
          const id = /<idPersona>(\d+)<\/idPersona>/.exec(body)?.[1] ?? '';
          padronAsked.push(id);
          return REGISTER[id]
            ? xml(200, REGISTER[id])
            : xml(500, fault('No existe persona con ese Id'));
        }
        xml(404, '');
      });
    });
    await new Promise<void>((resolve) => fakeArca.listen(FAKE_ARCA_PORT, '127.0.0.1', resolve));

    fakeMp = createServer((req, res) => {
      const token = (req.headers.authorization ?? '').replace(/^Bearer /, '');
      res.writeHead(req.url === '/users/me' && holders.has(token) ? 200 : 404, {
        'Content-Type': 'application/json',
      });
      res.end(
        JSON.stringify(
          req.url === '/users/me' && holders.has(token)
            ? { id: 1, identification: holders.get(token) }
            : {},
        ),
      );
    });
    await new Promise<void>((resolve) => fakeMp.listen(FAKE_MP_PORT, '127.0.0.1', resolve));

    prisma = new PrismaService();
    await prisma.$connect();
    suffix = Date.now();
    server = spawnApi({
      PORT,
      ARCA_CUIT: '20275708993',
      ARCA_CERT_PATH: join(certDir, 'test.crt'),
      ARCA_KEY_PATH: join(certDir, 'test.key'),
      ARCA_WSAA_URL: `http://127.0.0.1:${FAKE_ARCA_PORT}/wsaa`,
      ARCA_PADRON_URL: `http://127.0.0.1:${FAKE_ARCA_PORT}/padron`,
      ARCA_SWEEP: 'off',
      ...(process.env.ARCA_OPENSSL_PATH
        ? { ARCA_OPENSSL_PATH: process.env.ARCA_OPENSSL_PATH }
        : {}),
      MERCADOPAGO_CLIENT_ID: 'wapsell-app-id',
      MERCADOPAGO_CLIENT_SECRET: randomUUID(),
      MERCADOPAGO_OAUTH_REDIRECT_URI: `${BASE}/cobros/mercadopago/callback`,
      MERCADOPAGO_TOKEN_KEY: tokenKey.toString('base64'),
      MERCADOPAGO_API_URL: `http://127.0.0.1:${FAKE_MP_PORT}`,
      MERCADOPAGO_NOTIFICATION_URL: `${BASE}/cobros/mercadopago/webhook`,
      MERCADOPAGO_WEBHOOK_SECRET: randomUUID(),
      WEB_APP_URL: 'https://panel.test',
    });
    await waitPort(Number(PORT));
  }, 120000);

  afterAll(async () => {
    if (server && !server.killed) server.kill();
    await new Promise<void>((resolve) => fakeArca.close(() => resolve()));
    await new Promise<void>((resolve) => fakeMp.close(() => resolve()));
    await prisma.auditLog.deleteMany({ where: { businessId: { in: businesses } } });
    await prisma.membership.deleteMany({ where: { businessId: { in: businesses } } });
    await prisma.user.deleteMany({ where: { id: { in: users } } });
    await prisma.usuario.deleteMany({ where: { id: { in: usuarios } } });
    await deleteStoreCompanies(prisma, businesses);
    await prisma.$disconnect();
    rmSync(certDir, { recursive: true, force: true });
  });

  it('a new Business starts without CUIT, with 90 days to give it; only the Owner sees it', async () => {
    const shop = await business('nuevo');
    const owner = await staff(shop.id, 'OWNER', 'nuevo');
    const admin = await staff(shop.id, 'ADMIN', 'nuevo');
    const res = await status(owner);
    expect(res.body).toMatchObject({
      disponible: true,
      cuit: null,
      estado: null,
      exento: false,
      diasRestantes: 90,
      avisar: false,
      limitado: false,
    });
    await request(BASE).get('/negocio/cuit').set('Authorization', admin).expect(403);
    await setCuit(admin, '30500010912').expect(403);
    await request(BASE).get('/negocio/cuit').expect(401);
  });

  it('refuses a CUIT with a wrong check digit without asking ARCA', async () => {
    const shop = await business('digito');
    const owner = await staff(shop.id, 'OWNER', 'digito');
    const asked = padronAsked.length;
    const res = await setCuit(owner, '30-50001091-3').expect(400);
    expect(res.body.message).toContain('no es válido');
    expect(padronAsked).toHaveLength(asked);
  });

  it('an active company in ARCA waits for Mercado Pago, then validates when the account matches', async () => {
    const shop = await business('empresa');
    const owner = await staff(shop.id, 'OWNER', 'empresa');
    const waiting = await setCuit(owner, '30-50001091-2').expect(200);
    expect(waiting.body).toMatchObject({
      cuit: '30500010912',
      cuitFormateado: '30-50001091-2',
      estado: 'FALTA_MP',
      razonSocial: 'IGIKK OP EG IGKUKI GRSPITUIG',
      avisos: [],
    });
    expect(waiting.body.motivo).toContain('Conectá tu cuenta de Mercado Pago');
    expect(wsaaCalls).toBe(1);

    await connectMp(shop.id, { type: 'CUIT', number: '30500010912' });
    const done = (await verify(owner)).body;
    expect(done).toMatchObject({ estado: 'VALIDADO', motivo: null, limitado: false, vence: null });
    expect(done.validadoAt).toBeTruthy();
    // One access ticket serves every lookup for 12 hours.
    expect(wsaaCalls).toBe(1);
    const audit = await prisma.auditLog.findMany({
      where: { businessId: shop.id, entidadAfectada: 'Empresa' },
      orderBy: { createdAt: 'asc' },
      select: { accion: true },
    });
    expect(audit.map((row) => row.accion)).toEqual([
      'CUIT_CARGADO',
      'CUIT_VERIFICADO',
      'CUIT_VERIFICADO',
    ]);
  });

  it('one CUIT, one Business', async () => {
    const shop = await business('copia');
    const owner = await staff(shop.id, 'OWNER', 'copia');
    const res = await setCuit(owner, '30500010912').expect(409);
    expect(res.body.message).toContain('ya está en otro negocio');
  });

  it('a person matches by the DNI inside the CUIT; ARCA warnings are shown, not blocking', async () => {
    const shop = await business('persona');
    const owner = await staff(shop.id, 'OWNER', 'persona');
    await connectMp(shop.id, { type: 'DNI', number: '20179706' });
    const res = await setCuit(owner, '20201797064').expect(200);
    expect(res.body).toMatchObject({
      estado: 'VALIDADO',
      razonSocial: 'VICTORIA CAROLINA DARIO',
      avisos: [
        'La CUIT registra datos del monotributo incompletos. Debe declarar la categoría de Monotributo.',
      ],
    });
  });

  it('rejects when the Mercado Pago account belongs to someone else', async () => {
    const shop = await business('otro-titular');
    const owner = await staff(shop.id, 'OWNER', 'otro-titular');
    await connectMp(shop.id, { type: 'DNI', number: '11111111' });
    // Same CUIT as the Business before: freed first (one CUIT, one Business).
    await prisma.empresa.updateMany({
      where: { cuit: '20201797064' },
      data: { cuit: null, cuitEstado: null },
    });
    const res = await setCuit(owner, '20201797064').expect(200);
    expect(res.body.estado).toBe('RECHAZADO');
    expect(res.body.motivo).toContain('no coincide con el titular');
  });

  it('rejects a cancelled CUIT and one ARCA does not know, saying why', async () => {
    const shop = await business('rechazos');
    const owner = await staff(shop.id, 'OWNER', 'rechazos');
    const cancelled = await setCuit(owner, '20000000516').expect(200);
    expect(cancelled.body.estado).toBe('RECHAZADO');
    expect(cancelled.body.motivo).toContain('La CUIT fue cancelada');
    const unknown = await setCuit(owner, '20111111112').expect(200);
    expect(unknown.body).toMatchObject({
      estado: 'RECHAZADO',
      motivo: 'ARCA no tiene registrado ese CUIT.',
    });
  });

  it('if ARCA does not answer the CUIT stays pending, and validates once it answers', async () => {
    const shop = await business('caido');
    const owner = await staff(shop.id, 'OWNER', 'caido');
    await connectMp(shop.id, { type: 'CUIT', number: '30500010912' });
    await prisma.empresa.updateMany({
      where: { cuit: '30500010912' },
      data: { cuit: null, cuitEstado: null },
    });
    arcaDown = true;
    try {
      const pending = await setCuit(owner, '30500010912').expect(200);
      expect(pending.body).toMatchObject({ estado: 'PENDIENTE', motivo: 'ARCA no respondió' });
    } finally {
      arcaDown = false;
    }
    expect((await verify(owner)).body.estado).toBe('VALIDADO');
  });

  it('from day 60 the Owner is warned; after 90 days the store takes no online orders', async () => {
    const warned = await business('aviso', new Date(Date.now() - 65 * DAY));
    const warnedOwner = await staff(warned.id, 'OWNER', 'aviso');
    expect((await status(warnedOwner)).body).toMatchObject({
      avisar: true,
      diasRestantes: 25,
      limitado: false,
    });

    const late = await business('vencido', new Date(Date.now() - 91 * DAY));
    const lateOwner = await staff(late.id, 'OWNER', 'vencido');
    await connectMp(late.id, { type: 'CUIT', number: '20000000516' });
    expect((await status(lateOwner)).body).toMatchObject({ limitado: true, diasRestantes: 0 });
    const product = await createStoreProduct(prisma, late.id, 'P26', 'V', suffix);
    const customer = await prisma.cliente.create({
      data: { businessId: late.id, nombre: 'Cli', email: `p26-cli-${suffix}@example.test` },
      select: { id: true },
    });
    const refused = await request(BASE)
      .post(`/${late.slug}/tienda/mis-pedidos`)
      .set('Authorization', `Bearer ${signCustomerToken(customer.id, late.id)}`)
      .send({ items: [{ productoId: product.id, cantidad: 1 }] })
      .expect(409);
    expect(refused.body.message).toContain('no está tomando pedidos online');
    expect(await prisma.checkoutPedido.count({ where: { businessId: late.id } })).toBe(0);

    // Rule 6: a Business that existed before the rule is never limited.
    await prisma.empresa.update({ where: { id: late.id }, data: { cuitExento: true } });
    expect((await status(lateOwner)).body).toMatchObject({
      exento: true,
      limitado: false,
      diasRestantes: null,
    });
  });
});
