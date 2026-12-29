import { execFileSync, type ChildProcess } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { PrismaService } from '../../src/prisma/prisma.service';
import { spawnApi } from './helpers/api-server.fixture';
import { signStaffToken } from './helpers/staff-token.fixture';
import {
  createStoreProduct,
  deleteStoreCompanies,
  waitPort,
} from './helpers/store-catalog.fixture';
import { seedUsuarioPermissions } from './helpers/usuario-permissions.fixture';

/**
 * Plan v2 stage F (Owner, 2026-12-29: «no bloquees nada»), end to end against the real API and
 * database with a local fake of ARCA: after a load is confirmed, the receipt is checked with
 * WSCDC and the answer stays on the document (verified, rejected with ARCA's observations, or not
 * asked with the reason). WSAA refusing the service, a rejection or ARCA down never undo the load.
 * Remitos are not asked. «Consultar en ARCA» asks again, only for a document of this Business.
 */
describe('D-DOC F — constatación del comprobante con ARCA', () => {
  const PORT = '3526';
  const FAKE_ARCA_PORT = 3527;
  const BASE = `http://127.0.0.1:${PORT}`;
  const CUIT = '30712345674';
  let prisma: PrismaService;
  let server: ChildProcess;
  let fakeArca: Server;
  let certDir: string;
  let suffix: number;
  let shop: { id: string };
  let other: { id: string };
  let owner: { usuarioId: string; auth: string };
  let supplierId: string;
  let soda: string;
  let wsaaDenied = true;
  let arcaDown = false;
  const asked: Array<{ action: string; body: string }> = [];
  /** ARCA's answer for each receipt number. */
  const ANSWERS: Record<string, string> = {};

  const wscdc = (inner: string) =>
    '<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body>' +
    '<ComprobanteConstatarResponse xmlns="http://servicios1.afip.gob.ar/wscdc/"><ComprobanteConstatarResult>' +
    `<CmpResp><CbteModo>CAE</CbteModo></CmpResp>${inner}<FchProceso>20261229120000</FchProceso>` +
    '</ComprobanteConstatarResult></ComprobanteConstatarResponse></soap:Body></soap:Envelope>';
  const fault = (text: string) =>
    '<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body><soap:Fault>' +
    `<faultcode>soap:Server</faultcode><faultstring>${text}</faultstring></soap:Fault></soap:Body></soap:Envelope>`;

  const api = (method: 'get' | 'post', url: string) =>
    request(BASE)[method](url).set('Authorization', owner.auth);
  const load = (numero: number, extra: Record<string, unknown> = {}) =>
    api('post', `/proveedores/${supplierId}/documentos/cargar`).send({
      tipo: 'FACTURA',
      letra: 'A',
      puntoVenta: 8,
      numero,
      fecha: '2026-12-20',
      importe: 1000,
      cae: '76123456789012',
      motivo: 'Prueba',
      renglones: [{ productoId: soda, cantidad: 1, costoUnitario: 100, recibido: 1 }],
      ...extra,
    });
  /** The check runs after the answer: wait until it is kept on the document. */
  const checked = async (id: string) => {
    for (let i = 0; i < 50; i++) {
      const doc = await prisma.documentoProveedor.findUniqueOrThrow({ where: { id } });
      if (doc.arcaConstatacion) return doc;
      await new Promise((r) => setTimeout(r, 100));
    }
    return prisma.documentoProveedor.findUniqueOrThrow({ where: { id } });
  };

  beforeAll(async () => {
    // A throwaway certificate: the fake ARCA does not check the signature.
    certDir = mkdtempSync(join(tmpdir(), 'd-doc-f-arca-'));
    // By absolute path, as the API runs it (never looked up in PATH).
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
        '/CN=ddocf',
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
          // ARCA's answer when the certificate is not associated with the service.
          if (wsaaDenied) {
            return xml(
              500,
              fault('coe.notAuthorized: Computador no autorizado a acceder al servicio'),
            );
          }
          const ta =
            '<loginTicketResponse><header><expirationTime>' +
            new Date(Date.now() + 12 * 3600 * 1000).toISOString() +
            '</expirationTime></header><credentials><token>TOKEN-F</token><sign>SIGN-F</sign></credentials></loginTicketResponse>';
          return xml(
            200,
            `<soapenv:Envelope><soapenv:Body><loginCmsResponse><loginCmsReturn>${ta.replaceAll('<', '&lt;').replaceAll('>', '&gt;')}</loginCmsReturn></loginCmsResponse></soapenv:Body></soapenv:Envelope>`,
          );
        }
        if (req.url === '/wscdc') {
          asked.push({ action: String(req.headers.soapaction ?? ''), body });
          if (arcaDown) return xml(503, 'Service Unavailable');
          const numero = /<CbteNro>(\d+)<\/CbteNro>/.exec(body)?.[1] ?? '';
          return xml(200, ANSWERS[numero] ?? wscdc('<Resultado>A</Resultado>'));
        }
        xml(404, '');
      });
    });
    await new Promise<void>((resolve) => fakeArca.listen(FAKE_ARCA_PORT, '127.0.0.1', resolve));

    prisma = new PrismaService();
    await prisma.$connect();
    suffix = Date.now();
    [shop, other] = await Promise.all(
      ['a', 'b'].map((tag) =>
        prisma.empresa.create({
          data: {
            nombre: `D-DOC-F ${tag} ${suffix}`,
            slug: `d-doc-f-${tag}-${suffix}`,
            configuracion: {},
          },
          select: { id: true },
        }),
      ),
    );
    const email = `d-doc-f-owner-${suffix}@example.test`;
    const usuario = await prisma.usuario.create({
      data: { businessId: shop.id, nombre: 'owner', email, activo: true, rol: 'OWNER' },
      select: { id: true },
    });
    const user = await prisma.user.create({
      data: { email: `user-${email}`, nombre: 'owner', usuarioId: usuario.id },
      select: { id: true },
    });
    await prisma.membership.create({
      data: { userId: user.id, businessId: shop.id, role: 'OWNER', status: 'ACTIVE' },
    });
    const legacy = ['compras.gestionar', 'compras.ver', 'productos.gestionar', 'productos.ver'];
    await seedUsuarioPermissions(prisma, [usuario.id], legacy);
    owner = {
      usuarioId: usuario.id,
      auth: `Bearer ${signStaffToken({ sub: usuario.id, email, nombre: 'owner', businessId: shop.id, permisos: legacy })}`,
    };
    supplierId = (
      await prisma.proveedor.create({
        data: { businessId: shop.id, nombre: `Delinter ${suffix}`, cuit: CUIT },
        select: { id: true },
      })
    ).id;
    soda = (await createStoreProduct(prisma, shop.id, 'DOCF', 'S', suffix)).id;

    server = spawnApi({
      PORT,
      ARCA_CUIT: '20275708993',
      ARCA_CERT_PATH: join(certDir, 'test.crt'),
      ARCA_KEY_PATH: join(certDir, 'test.key'),
      ARCA_WSAA_URL: `http://127.0.0.1:${FAKE_ARCA_PORT}/wsaa`,
      ARCA_WSCDC_URL: `http://127.0.0.1:${FAKE_ARCA_PORT}/wscdc`,
      ARCA_SWEEP: 'off',
      ...(process.env.ARCA_OPENSSL_PATH
        ? { ARCA_OPENSSL_PATH: process.env.ARCA_OPENSSL_PATH }
        : {}),
    });
    await waitPort(Number(PORT));
  }, 120000);

  afterAll(async () => {
    if (server && !server.killed) server.kill();
    await new Promise((resolve) => fakeArca.close(resolve));
    rmSync(certDir, { recursive: true, force: true });
    const companies = [shop.id, other.id];
    const scope = { where: { businessId: { in: companies } } };
    await prisma.auditLog.deleteMany(scope);
    await prisma.documentoProveedorAdjunto.deleteMany(scope);
    await prisma.documentoProveedorCompra.deleteMany(scope);
    await prisma.documentoProveedor.deleteMany(scope);
    await prisma.movimientoStock.deleteMany(scope);
    await prisma.recepcionCompra.deleteMany(scope);
    await prisma.compraItem.deleteMany(scope);
    await prisma.compra.deleteMany(scope);
    await prisma.productoProveedor.deleteMany(scope);
    await prisma.formatoProveedor.deleteMany(scope);
    await prisma.proveedor.deleteMany(scope);
    await prisma.membership.deleteMany(scope);
    await prisma.legajo.deleteMany(scope);
    await prisma.user.deleteMany({ where: { usuarioId: owner.usuarioId } });
    await prisma.usuarioPermiso.deleteMany({ where: { usuarioId: owner.usuarioId } });
    await prisma.usuario.deleteMany({ where: { id: owner.usuarioId } });
    await deleteStoreCompanies(prisma, companies);
    await prisma.$disconnect();
  });

  it('DF-01: WSAA refusing wscdc leaves the load as it is, with the reason (certificate not associated)', async () => {
    const res = await load(1001).expect(201);
    const doc = await checked(res.body.documento.id);
    expect(doc.arcaConstatacion).toBe('SIN_CONSULTAR');
    expect(doc.arcaDetalle).toContain('wscdc');
    expect(asked).toHaveLength(0);
    // The load itself is untouched: stock in, debt kept.
    expect(Number(doc.importe)).toBe(1000);
    expect(await prisma.movimientoStock.count({ where: { productoId: soda } })).toBeGreaterThan(0);
  });

  it('DF-02: an authorized receipt is verified; the request carries the header and the SOAPAction', async () => {
    wsaaDenied = false;
    const res = await load(1002).expect(201);
    const doc = await checked(res.body.documento.id);
    expect(doc.arcaConstatacion).toBe('VERIFICADA');
    expect(doc.arcaDetalle).toBeNull();
    const call = asked.at(-1)!;
    expect(call.action).toBe('"http://servicios1.afip.gob.ar/wscdc/ComprobanteConstatar"');
    expect(call.body).toContain(
      '<Token>TOKEN-F</Token><Sign>SIGN-F</Sign><Cuit>20275708993</Cuit>',
    );
    expect(call.body).toContain('<CuitEmisor>30712345674</CuitEmisor><PtoVta>8</PtoVta>');
    expect(call.body).toContain('<CbteTipo>1</CbteTipo><CbteNro>1002</CbteNro>');
    expect(call.body).toContain('<CbteFch>20261220</CbteFch><ImpTotal>1000.00</ImpTotal>');
    const list = await api('get', `/proveedores/${supplierId}/documentos`).expect(200);
    const seen = list.body.find((d: { id: string }) => d.id === doc.id);
    expect(seen.arca).toMatchObject({ estado: 'VERIFICADA', detalle: null });
  });

  it('DF-03: a rejection keeps ARCA observations and does not undo the load; ARCA down is «sin consultar»', async () => {
    ANSWERS['1003'] = wscdc(
      '<Resultado>R</Resultado><Observaciones><Obs><Code>100</Code><Msg>El CAE no existe en las bases de ARCA</Msg></Obs></Observaciones>',
    );
    const rejected = await checked((await load(1003).expect(201)).body.documento.id);
    expect(rejected.arcaConstatacion).toBe('RECHAZADA');
    expect(rejected.arcaDetalle).toBe('100: El CAE no existe en las bases de ARCA');
    expect(
      await prisma.documentoProveedorCompra.count({ where: { documentoId: rejected.id } }),
    ).toBe(1);

    arcaDown = true;
    const down = await checked((await load(1004).expect(201)).body.documento.id);
    expect(down.arcaConstatacion).toBe('SIN_CONSULTAR');
    expect(down.arcaDetalle).toBe('ARCA no respondió');
    arcaDown = false;
  });

  it('DF-04: a remito is not asked; «Consultar en ARCA» asks again, only inside this Business', async () => {
    const before = asked.length;
    const remito = await load(1005, { tipo: 'REMITO', letra: 'X', cae: undefined }).expect(201);
    await new Promise((r) => setTimeout(r, 500));
    const doc = await prisma.documentoProveedor.findUniqueOrThrow({
      where: { id: remito.body.documento.id },
    });
    expect(doc.arcaConstatacion).toBeNull();
    expect(asked.length).toBe(before);
    const again = await api(
      'post',
      `/proveedores/${supplierId}/documentos/${remito.body.documento.id}/arca`,
    ).expect(200);
    expect(again.body.arca).toBeNull();

    // The document down when ARCA failed, asked again now that it answers.
    const down = await prisma.documentoProveedor.findFirstOrThrow({
      where: { proveedorId: supplierId, numero: 1004 },
    });
    const retried = await api(
      'post',
      `/proveedores/${supplierId}/documentos/${down.id}/arca`,
    ).expect(200);
    expect(retried.body.arca).toMatchObject({ estado: 'VERIFICADA' });

    // Another Business's supplier and document are not found from this one.
    const foreignSupplier = await prisma.proveedor.create({
      data: { businessId: other.id, nombre: `Ajeno ${suffix}`, cuit: CUIT },
      select: { id: true },
    });
    await api('post', `/proveedores/${foreignSupplier.id}/documentos/${down.id}/arca`).expect(404);
  });
});
