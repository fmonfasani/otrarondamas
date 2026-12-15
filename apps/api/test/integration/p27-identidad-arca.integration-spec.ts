import { execFileSync, type ChildProcess } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { PrismaService } from '../../src/prisma/prisma.service';
import { spawnApi } from './helpers/api-server.fixture';
import { signStaffToken } from './helpers/staff-token.fixture';
import { deleteStoreCompanies, waitPort } from './helpers/store-catalog.fixture';

/**
 * OR-B4-059 (Owner, 2026-12-01) — the team's identity checked with ARCA's padrón A13 from the
 * DNI of the dossier: VERIFICADA / NO_COINCIDE / NO_ENCONTRADA / PENDIENTE. It warns and never
 * blocks the approval (D2); saving the DNI is the consent (D4); a new DNI starts over and sends an
 * approved dossier back to the Owner (D5); dossiers that already had a DNI are checked once by the
 * sweep, keeping their approval (D6). ARCA is a local fake shaped as its manual v1.4; the people
 * and DNIs are invented.
 */
describe('P27 — identidad del equipo verificada con ARCA (A13)', () => {
  const PORT = '3450';
  const FAKE_ARCA_PORT = 3451;
  const BASE = `http://127.0.0.1:${PORT}`;
  let arcaDown = false;
  let fakeArca: Server;
  let prisma: PrismaService;
  let server: ChildProcess;
  let certDir: string;
  let suffix: number;
  const businesses: string[] = [];
  const users: string[] = [];
  const usuarios: string[] = [];

  const soap = (inner: string) =>
    `<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body>${inner}</soap:Body></soap:Envelope>`;
  const fault = (text: string) =>
    soap(
      `<soap:Fault><faultcode>soap:Server</faultcode><faultstring>${text}</faultstring></soap:Fault>`,
    );
  /** DNI → keys, and key → person, as invented test data. */
  const IDS: Record<string, string[]> = {
    '40987654': ['20409876543'],
    '31456789': ['20314567893'],
    '22333444': ['20223334449'],
  };
  const PEOPLE: Record<string, string> = {
    '20409876543':
      '<apellido>FERREYRA</apellido><domicilio><direccion>ALBERTI 3380</direccion></domicilio>' +
      '<estadoClave>ACTIVO</estadoClave><idPersona>20409876543</idPersona><nombre>LUCAS MARTIN</nombre>',
    '20314567893':
      '<apellido>RIOS</apellido><estadoClave>ACTIVO</estadoClave><idPersona>20314567893</idPersona><nombre>MARTIN</nombre>',
    '20223334449':
      '<apellido>PAZ</apellido><estadoClave>INACTIVO</estadoClave><fechaFallecimiento>2024-05-01T00:00:00-03:00</fechaFallecimiento>' +
      '<idPersona>20223334449</idPersona><nombre>SOFIA</nombre>',
  };

  async function business(tag: string) {
    const empresa = await prisma.empresa.create({
      data: { nombre: `P27 ${tag} ${suffix}`, slug: `p27-${tag}-${suffix}`, configuracion: {} },
      select: { id: true },
    });
    businesses.push(empresa.id);
    return empresa.id;
  }

  async function staff(
    empresaId: string,
    role: 'OWNER' | 'ADMIN' | 'VENDEDOR' | 'REPARTIDOR',
    nombre: string,
  ) {
    const email = `p27-${role.toLowerCase()}-${users.length}-${suffix}@example.test`;
    const usuario = await prisma.usuario.create({
      data: { businessId: empresaId, nombre, email, activo: true, rol: role },
      select: { id: true },
    });
    const user = await prisma.user.create({
      data: { email: `user-${email}`, nombre, usuarioId: usuario.id },
      select: { id: true },
    });
    await prisma.membership.create({
      data: { userId: user.id, businessId: empresaId, role, status: 'ACTIVE' },
    });
    usuarios.push(usuario.id);
    users.push(user.id);
    return {
      usuarioId: usuario.id,
      auth: `Bearer ${signStaffToken({ sub: usuario.id, email, nombre, businessId: empresaId, permisos: [] })}`,
    };
  }

  const saveDni = (auth: string, dni: string) =>
    request(BASE).patch('/legajo/mi-legajo').set('Authorization', auth).send({ dni }).expect(200);
  const dossierOf = (usuarioId: string) =>
    prisma.legajo.findUniqueOrThrow({ where: { usuarioId } });
  /** The check runs in the background after saving: wait until it leaves PENDIENTE. */
  async function settled(usuarioId: string, timeoutMs = 15000) {
    const until = Date.now() + timeoutMs;
    for (;;) {
      const d = await dossierOf(usuarioId);
      if (d.identidadEstado !== 'PENDIENTE' || Date.now() > until) return d;
      await new Promise((r) => setTimeout(r, 250));
    }
  }

  /** WSAA's loginCms answer: a 12-hour ticket. */
  function wsaaAnswer(body: string): [number, string] {
    if (!/<wsaa:in0>[A-Za-z0-9+/=]{100,}</.test(body)) return [500, fault('cms.bad')];
    const ta =
      '<loginTicketResponse><header><expirationTime>' +
      new Date(Date.now() + 12 * 3600 * 1000).toISOString() +
      '</expirationTime></header><credentials><token>TOKEN-P27</token><sign>SIGN-P27</sign></credentials></loginTicketResponse>';
    const escaped = ta.replaceAll('<', '&lt;').replaceAll('>', '&gt;');
    return [
      200,
      `<soapenv:Envelope><soapenv:Body><loginCmsResponse><loginCmsReturn>${escaped}</loginCmsReturn></loginCmsResponse></soapenv:Body></soapenv:Envelope>`,
    ];
  }

  const missing = (): [number, string] => [
    500,
    fault('La Clave (CUIT/CUIL) consultada es inexistente'),
  ];

  /** getIdPersonaListByDocumento / getPersonaV2, as in the manual v1.4. */
  function a13Answer(body: string): [number, string] {
    if (arcaDown) return [503, 'Service Unavailable'];
    const signed =
      body.includes('<token>TOKEN-P27</token>') &&
      body.includes('<cuitRepresentada>20275708993</cuitRepresentada>');
    if (!signed) return [500, fault('No autorizado, par token/sign invalido.')];
    const dni = /<documento>(\d+)<\/documento>/.exec(body)?.[1];
    if (dni) {
      const ids = IDS[dni];
      if (!ids) return missing();
      const list = ids.map((id) => '<idPersona>' + id + '</idPersona>').join('');
      return [
        200,
        soap(
          `<ns2:getIdPersonaListByDocumentoResponse xmlns:ns2="http://a13.soap.ws.server.puc.sr/"><idPersonaListReturn>${list}<metadata><servidor>fake</servidor></metadata></idPersonaListReturn></ns2:getIdPersonaListByDocumentoResponse>`,
        ),
      ];
    }
    const person = PEOPLE[/<idPersona>(\d+)<\/idPersona>/.exec(body)?.[1] ?? ''];
    if (!person) return missing();
    return [
      200,
      soap(
        `<ns2:getPersonaV2Response xmlns:ns2="http://a13.soap.ws.server.puc.sr/"><personaReturn><persona>${person}</persona></personaReturn></ns2:getPersonaV2Response>`,
      ),
    ];
  }

  beforeAll(async () => {
    // A throwaway certificate: the fake ARCA does not check the signature, but the API signs
    // with openssl exactly as in production (openssl by absolute path, as the API does).
    certDir = mkdtempSync(join(tmpdir(), 'p27-arca-'));
    execFileSync(
      process.env.ARCA_OPENSSL_PATH || '/usr/bin/openssl',
      [
        'req',
        '-x509',
        '-newkey',
        'rsa:2048',
        '-nodes',
        '-days',
        '1',
        '-subj',
        '/CN=p27test',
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
        let answer: [number, string] = [404, ''];
        if (req.url === '/wsaa') answer = wsaaAnswer(body);
        if (req.url === '/a13') answer = a13Answer(body);
        res.writeHead(answer[0], { 'Content-Type': 'text/xml' });
        res.end(answer[1]);
      });
    });
    await new Promise<void>((resolve) => fakeArca.listen(FAKE_ARCA_PORT, '127.0.0.1', resolve));

    prisma = new PrismaService();
    await prisma.$connect();
    suffix = Date.now();
    server = spawnApi({
      PORT,
      ARCA_CUIT: '20275708993',
      ARCA_CERT_PATH: join(certDir, 'test.crt'),
      ARCA_KEY_PATH: join(certDir, 'test.key'),
      ARCA_WSAA_URL: `http://127.0.0.1:${FAKE_ARCA_PORT}/wsaa`,
      ARCA_A13_URL: `http://127.0.0.1:${FAKE_ARCA_PORT}/a13`,
      ARCA_PADRON_URL: `http://127.0.0.1:${FAKE_ARCA_PORT}/padron`,
      ARCA_IDENTITY_SWEEP_MS: '1000',
      ...(process.env.ARCA_OPENSSL_PATH
        ? { ARCA_OPENSSL_PATH: process.env.ARCA_OPENSSL_PATH }
        : {}),
    });
    await waitPort(Number(PORT));
  }, 120000);

  afterAll(async () => {
    if (server && !server.killed) server.kill();
    await new Promise<void>((resolve) => fakeArca.close(() => resolve()));
    await prisma.legajo.deleteMany({ where: { businessId: { in: businesses } } });
    await prisma.auditLog.deleteMany({ where: { businessId: { in: businesses } } });
    await prisma.membership.deleteMany({ where: { businessId: { in: businesses } } });
    await prisma.user.deleteMany({ where: { id: { in: users } } });
    await prisma.usuario.deleteMany({ where: { id: { in: usuarios } } });
    await deleteStoreCompanies(prisma, businesses);
    await prisma.$disconnect();
    rmSync(certDir, { recursive: true, force: true });
  });

  it('saving the DNI is the consent; ARCA confirms who it is (VERIFICADA)', async () => {
    const shop = await business('verificada');
    const lucas = await staff(shop, 'REPARTIDOR', 'Lucas Ferreyra');
    const saved = await saveDni(lucas.auth, '40.987.654');
    expect(saved.body).toMatchObject({ identidadEstado: 'PENDIENTE' });
    expect(saved.body.identidadConsentimientoAt).toBeTruthy();
    const d = await settled(lucas.usuarioId);
    expect(d).toMatchObject({
      identidadEstado: 'VERIFICADA',
      cuil: '20409876543',
      identidadNombre: 'FERREYRA LUCAS MARTIN',
      identidadMotivo: null,
      identidadDni: '40987654',
    });
    const mine = await request(BASE)
      .get('/legajo/mi-legajo')
      .set('Authorization', lucas.auth)
      .expect(200);
    expect(mine.body.identidadEstado).toBe('VERIFICADA');
    // Only the name and the key state are kept: nothing of the address ARCA sent.
    expect(JSON.stringify(mine.body)).not.toContain('ALBERTI');
  });

  it('another name, a DNI ARCA does not have, and a deceased person', async () => {
    const shop = await business('otros');
    const martina = await staff(shop, 'VENDEDOR', 'Martina Sosa');
    await saveDni(martina.auth, '40987654');
    expect(await settled(martina.usuarioId)).toMatchObject({
      identidadEstado: 'NO_COINCIDE',
      identidadNombre: 'FERREYRA LUCAS MARTIN',
      identidadMotivo: 'El nombre no coincide con el que figura en ARCA para ese DNI.',
    });
    const nadie = await staff(shop, 'VENDEDOR', 'Pedro Nadie');
    await saveDni(nadie.auth, '11222333');
    expect(await settled(nadie.usuarioId)).toMatchObject({
      identidadEstado: 'NO_ENCONTRADA',
      cuil: null,
    });
    const sofia = await staff(shop, 'VENDEDOR', 'Sofía Paz');
    await saveDni(sofia.auth, '22333444');
    expect(await settled(sofia.usuarioId)).toMatchObject({
      identidadEstado: 'NO_COINCIDE',
      identidadMotivo: 'ARCA informa a esa persona como fallecida.',
    });
  });

  it('when ARCA does not answer it stays PENDIENTE and the sweep finishes it later', async () => {
    const shop = await business('pendiente');
    const martin = await staff(shop, 'ADMIN', 'Martín Ríos');
    arcaDown = true;
    await saveDni(martin.auth, '31456789');
    await new Promise((r) => setTimeout(r, 1500));
    expect(await dossierOf(martin.usuarioId)).toMatchObject({ identidadEstado: 'PENDIENTE' });
    arcaDown = false;
    // Retried only after a while: make the last attempt old enough.
    await prisma.legajo.update({
      where: { usuarioId: martin.usuarioId },
      data: { identidadIntentoAt: new Date(Date.now() - 60 * 60 * 1000) },
    });
    expect(await settled(martin.usuarioId, 20000)).toMatchObject({
      identidadEstado: 'VERIFICADA',
      cuil: '20314567893',
    });
  });

  it('D5: a new DNI sends an approved dossier back to the Owner; the same DNI does not', async () => {
    const shop = await business('cambio');
    const lucas = await staff(shop, 'REPARTIDOR', 'Lucas Ferreyra');
    await saveDni(lucas.auth, '40987654');
    await settled(lucas.usuarioId);
    await prisma.usuario.update({
      where: { id: lucas.usuarioId },
      data: { estadoLegajo: 'APROBADO' },
    });
    await saveDni(lucas.auth, '40.987.654');
    expect(
      (await prisma.usuario.findUniqueOrThrow({ where: { id: lucas.usuarioId } })).estadoLegajo,
    ).toBe('APROBADO');
    await saveDni(lucas.auth, '31456789');
    expect(
      (await prisma.usuario.findUniqueOrThrow({ where: { id: lucas.usuarioId } })).estadoLegajo,
    ).toBe('PENDIENTE');
    expect(await settled(lucas.usuarioId)).toMatchObject({
      identidadEstado: 'NO_COINCIDE',
      identidadDni: '31456789',
    });
  });

  it('D6: a dossier that already had a DNI is checked once by the sweep and keeps its approval', async () => {
    const shop = await business('previo');
    const martin = await staff(shop, 'VENDEDOR', 'Martín Ríos');
    await prisma.usuario.update({
      where: { id: martin.usuarioId },
      data: { estadoLegajo: 'APROBADO' },
    });
    await prisma.legajo.create({
      data: { businessId: shop, usuarioId: martin.usuarioId, dni: '31456789' },
    });
    const until = Date.now() + 20000;
    let d = await dossierOf(martin.usuarioId);
    while (d.identidadEstado !== 'VERIFICADA' && Date.now() < until) {
      await new Promise((r) => setTimeout(r, 300));
      d = await dossierOf(martin.usuarioId);
    }
    expect(d.identidadEstado).toBe('VERIFICADA');
    expect(
      (await prisma.usuario.findUniqueOrThrow({ where: { id: martin.usuarioId } })).estadoLegajo,
    ).toBe('APROBADO');
  });

  it('the result is seen in Equipo by whoever approves dossiers, only in their own Business', async () => {
    const shop = await business('equipo');
    const owner = await staff(shop, 'OWNER', 'Valeria Gómez');
    const admin = await staff(shop, 'ADMIN', 'Martín Ríos');
    const seller = await staff(shop, 'VENDEDOR', 'Sofía Paz');
    const lucas = await staff(shop, 'REPARTIDOR', 'Lucas Ferreyra');
    await saveDni(lucas.auth, '40987654');
    await settled(lucas.usuarioId);
    for (const auth of [owner.auth, admin.auth]) {
      const team = await request(BASE).get('/memberships').set('Authorization', auth).expect(200);
      const row = team.body.find((m: { usuarioId: string }) => m.usuarioId === lucas.usuarioId);
      expect(row.identidad).toEqual({
        estado: 'VERIFICADA',
        motivo: null,
        nombreArca: 'FERREYRA LUCAS MARTIN',
        cuil: '20409876543',
      });
    }
    await request(BASE).get('/memberships').set('Authorization', seller.auth).expect(403);

    const other = await business('ajeno');
    const otherOwner = await staff(other, 'OWNER', 'Otra Dueña');
    const theirs = await request(BASE)
      .get('/memberships')
      .set('Authorization', otherOwner.auth)
      .expect(200);
    expect(theirs.body.map((m: { usuarioId: string }) => m.usuarioId)).not.toContain(
      lucas.usuarioId,
    );
    expect(JSON.stringify(theirs.body)).not.toContain('20409876543');
  });
});
