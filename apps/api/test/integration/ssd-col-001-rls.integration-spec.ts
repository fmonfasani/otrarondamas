import { PrismaService } from '../../src/prisma/prisma.service';
import { TenantPrismaService } from '../../src/prisma/tenant-prisma.service';
import { forPersonWithRls } from '../../src/prisma/person-context';
import { forCompanyWithRls } from '../../src/prisma/business-context';
import { deleteStoreCompanies } from './helpers/store-catalog.fixture';

/**
 * SSD-COL-001 §19, §29 — the collaboration tables: a campaign is the business's; an agreement, its
 * terms and its deliverables are reached by the business and by the creator, each only their own
 * (D-COL-11 A). Real PostgreSQL, no API.
 */
describe('SSD-COL-001 — tablas de colaboraciones con sus cerraduras', () => {
  let system: PrismaService;
  let app: TenantPrismaService;
  let suffix: string;
  let juana: string;
  let pedro: string;
  let bar: string;
  let cafe: string;
  let usuario: string;
  let campaign: string;
  let ofJuana: string;
  let ofPedro: string;
  let deliverable: string;

  const day = (d: number) => new Date(Date.UTC(2027, 0, d));
  const terms = (version: number, autor: string, over: object = {}) => ({
    businessId: bar,
    version,
    autor,
    desde: day(5),
    hasta: day(31),
    honorarioTipo: 'FIJO',
    honorarioMonto: '15000.00',
    ...over,
  });
  const agree = (creadorUserId: string, over: object = {}) =>
    forCompanyWithRls(app, bar).campaignAgreement.create({
      data: { businessId: bar, campaignId: campaign, creadorUserId, ...over },
    });

  beforeAll(async () => {
    system = new PrismaService();
    app = new TenantPrismaService();
    await Promise.all([system.$connect(), app.$connect()]);
    suffix = Date.now().toString(36);
    const user = async (n: string) =>
      (await system.user.create({ data: { email: `col-${n}-${suffix}@example.test`, nombre: n } }))
        .id;
    juana = await user('juana');
    pedro = await user('pedro');
    const store = async (n: string) =>
      (
        await system.empresa.create({
          data: { nombre: `COL ${n} ${suffix}`, slug: `col-${n}-${suffix}`, configuracion: {} },
        })
      ).id;
    bar = await store('bar');
    cafe = await store('cafe');
    usuario = (
      await system.usuario.create({
        data: {
          businessId: bar,
          nombre: 'Dueña',
          email: `col-owner-${suffix}@example.test`,
          activo: true,
          rol: 'OWNER',
        },
      })
    ).id;
    const asBar = forCompanyWithRls(app, bar);
    campaign = (
      await asBar.campaign.create({
        data: {
          businessId: bar,
          nombre: 'Cerveza de verano',
          objetivo: 'Solo para nosotros',
          desde: day(5),
          hasta: day(31),
          estado: 'ABIERTA',
          creadoPorUsuarioId: usuario,
        },
      })
    ).id;
    ofJuana = (await agree(juana)).id;
    ofPedro = (await agree(pedro)).id;
    for (const agreementId of [ofJuana, ofPedro]) {
      await asBar.agreementTerms.create({ data: { ...terms(1, 'COMERCIO'), agreementId } });
    }
    deliverable = (
      await asBar.deliverable.create({
        data: {
          businessId: bar,
          agreementId: ofJuana,
          orden: 1,
          tipo: 'POST',
          descripcion: 'Una foto en el local',
          fechaLimite: day(20),
        },
      })
    ).id;
  }, 60000);

  afterAll(async () => {
    const scope = { where: { businessId: { in: [bar, cafe] } } };
    await system.deliverable.deleteMany(scope);
    await system.agreementTerms.deleteMany(scope);
    await system.campaignAgreement.deleteMany(scope);
    await system.campaign.deleteMany(scope);
    await system.usuario.deleteMany({ where: { id: usuario } });
    await deleteStoreCompanies(system, [bar, cafe]);
    await system.user.deleteMany({ where: { id: { in: [juana, pedro] } } });
    await Promise.all([system.$disconnect(), app.$disconnect()]);
  });

  it('another business sees and changes nothing', async () => {
    const asCafe = forCompanyWithRls(app, cafe);
    expect(await asCafe.campaign.findMany()).toEqual([]);
    expect(await asCafe.campaignAgreement.findMany()).toEqual([]);
    expect(await asCafe.agreementTerms.findMany()).toEqual([]);
    expect(await asCafe.deliverable.findMany()).toEqual([]);
    const touched = await asCafe.campaignAgreement.updateMany({
      where: { id: ofJuana },
      data: { estado: 'RETIRADO' },
    });
    expect(touched.count).toBe(0);
  });

  it('a creator reads only their own agreement, and never the campaign', async () => {
    const asJuana = forPersonWithRls(app, juana);
    expect((await asJuana.campaignAgreement.findMany()).map((a) => a.id)).toEqual([ofJuana]);
    expect((await asJuana.agreementTerms.findMany()).map((t) => t.agreementId)).toEqual([ofJuana]);
    expect((await asJuana.deliverable.findMany()).map((d) => d.id)).toEqual([deliverable]);
    expect(await asJuana.campaign.findMany()).toEqual([]);
    expect(await forPersonWithRls(app, pedro).deliverable.findMany()).toEqual([]);
  });

  it('with nobody signed in there is nothing', async () => {
    expect(await app.campaign.findMany()).toEqual([]);
    expect(await app.campaignAgreement.findMany()).toEqual([]);
    expect(await app.agreementTerms.findMany()).toEqual([]);
    expect(await app.deliverable.findMany()).toEqual([]);
  });

  it('a creator answers and sends their own, not another’s', async () => {
    const asJuana = forPersonWithRls(app, juana);
    await asJuana.agreementTerms.create({
      data: { ...terms(2, 'CREADOR', { honorarioMonto: '20000.00' }), agreementId: ofJuana },
    });
    const sent = {
      estado: 'ENVIADO',
      evidenciaUrl: 'https://example.test/p/1',
      enviadoAt: day(10),
    };
    expect((await asJuana.deliverable.updateMany({ data: sent })).count).toBe(1);
    expect(
      (await asJuana.campaignAgreement.updateMany({ data: { version: 2, turno: 'COMERCIO' } }))
        .count,
    ).toBe(1);
    const other = await system.campaignAgreement.findUniqueOrThrow({ where: { id: ofPedro } });
    expect(other).toMatchObject({ version: 1, turno: 'CREADOR' });
  });

  it('a creator cannot speak for the business, nor for someone else, nor add work', async () => {
    const asJuana = forPersonWithRls(app, juana);
    const refused = [
      asJuana.agreementTerms.create({ data: { ...terms(3, 'COMERCIO'), agreementId: ofJuana } }),
      asJuana.agreementTerms.create({ data: { ...terms(2, 'CREADOR'), agreementId: ofPedro } }),
      asJuana.campaignAgreement.create({
        data: { businessId: cafe, campaignId: campaign, creadorUserId: juana },
      }),
      asJuana.campaignAgreement.update({
        where: { id: ofJuana },
        data: { creadorUserId: pedro },
      }),
      asJuana.deliverable.create({
        data: {
          businessId: bar,
          agreementId: ofJuana,
          orden: 2,
          tipo: 'POST',
          descripcion: 'Otra',
          fechaLimite: day(20),
        },
      }),
    ];
    for (const op of refused) await expect(op).rejects.toThrow(/row-level security/);
    expect((await asJuana.deliverable.deleteMany({})).count).toBe(0);
    expect((await asJuana.campaignAgreement.deleteMany({})).count).toBe(0);
  });

  it('a version of the terms is never edited nor deleted, by either side', async () => {
    for (const client of [forCompanyWithRls(app, bar), forPersonWithRls(app, juana)]) {
      const edit = client.agreementTerms.updateMany({ data: { honorarioMonto: '1.00' } });
      await expect(edit).rejects.toThrow(/permission denied/);
      await expect(client.agreementTerms.deleteMany({})).rejects.toThrow(/permission denied/);
    }
  });

  it('BR-COL-002: one live agreement per creator in a campaign; a finished one leaves room', async () => {
    await expect(agree(pedro)).rejects.toMatchObject({ code: 'P2002' });
    await forCompanyWithRls(app, bar).campaignAgreement.update({
      where: { id: ofPedro },
      data: { estado: 'RETIRADO' },
    });
    expect((await agree(pedro)).estado).toBe('PROPUESTO');
  });

  it('the database refuses what the rules refuse', async () => {
    const asBar = forCompanyWithRls(app, bar);
    const edit = (data: object) => asBar.campaignAgreement.update({ where: { id: ofJuana }, data });
    const work = (data: object) => asBar.deliverable.update({ where: { id: deliverable }, data });
    const version = (over: object) =>
      asBar.agreementTerms.create({
        data: { ...terms(9, 'COMERCIO', over), agreementId: ofJuana },
      });
    const refused = [
      asBar.campaign.update({ where: { id: campaign }, data: { hasta: day(1) } }),
      asBar.campaign.update({ where: { id: campaign }, data: { nombre: 'ab' } }),
      edit({ estado: 'ACEPTADO' }), // without its date
      edit({ estado: 'CANCELADO', canceladoPor: 'CREADOR' }), // without a reason
      edit({ estado: 'CANCELADO', motivoCodigo: 'OTRO' }), // without who
      edit({ turno: 'NADIE' }),
      version({ honorarioMonto: '-1' }),
      version({ honorarioPorcentaje: '101' }),
      version({ hasta: day(1) }),
      work({ evidenciaUrl: 'http://example.test/p/1' }),
      work({ evidenciaUrl: null }), // it was already sent
      work({ extensiones: 2 }),
      work({ orden: 21 }),
    ];
    for (const op of refused) await expect(op).rejects.toThrow(/violates check constraint/);
    const done = await edit({ estado: 'CANCELADO', canceladoPor: 'CREADOR', motivoCodigo: 'OTRO' });
    expect(done.estado).toBe('CANCELADO');
  });
});
