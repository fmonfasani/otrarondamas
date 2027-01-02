import { forCompanyWithRls } from '../../src/prisma/business-context';
import { forPersonWithRls } from '../../src/prisma/person-context';
import { PrismaService } from '../../src/prisma/prisma.service';
import { TenantPrismaService } from '../../src/prisma/tenant-prisma.service';
import { deleteStoreCompanies } from './helpers/store-catalog.fixture';

/**
 * SSD-STL-001 §19, §29 — what a business owes a creator: the business writes it, the creator reads
 * only their own, and nobody deletes any of it. Real PostgreSQL, no API.
 */
describe('SSD-STL-001 — tablas de liquidaciones con sus cerraduras', () => {
  let system: PrismaService;
  let app: TenantPrismaService;
  let juana: string;
  let pedro: string;
  let bar: string;
  let cafe: string;
  let usuario: string;
  let agreement: string;
  let ofJuana: string;
  let ofPedro: string;
  let line: string;
  let payment: string;

  const day = (d: number) => new Date(Date.UTC(2027, 0, d));
  const asBar = () => forCompanyWithRls(app, bar);
  const account = (creadorUserId: string, mes = 1) =>
    asBar().settlement.create({ data: { businessId: bar, creadorUserId, anio: 2027, mes } });
  const adjust = (over: object = {}, settlementId = ofJuana) =>
    asBar().settlementLine.create({
      data: {
        businessId: bar,
        settlementId,
        tipo: 'AJUSTE',
        origenClave: `ADJ:${Math.random()}`,
        fecha: day(10),
        monto: '-50.00',
        motivo: 'Le di mercadería a cuenta',
        ...over,
      },
    });

  beforeAll(async () => {
    system = new PrismaService();
    app = new TenantPrismaService();
    await Promise.all([system.$connect(), app.$connect()]);
    const suffix = Date.now().toString(36);
    const user = async (n: string) =>
      (await system.user.create({ data: { email: `stl-${n}-${suffix}@example.test`, nombre: n } }))
        .id;
    juana = await user('juana');
    pedro = await user('pedro');
    const store = async (n: string) =>
      (
        await system.empresa.create({
          data: { nombre: `STL ${n} ${suffix}`, slug: `stl-${n}-${suffix}`, configuracion: {} },
        })
      ).id;
    bar = await store('bar');
    cafe = await store('cafe');
    usuario = (
      await system.usuario.create({
        data: {
          businessId: bar,
          nombre: 'Dueña',
          email: `stl-owner-${suffix}@example.test`,
          activo: true,
          rol: 'OWNER',
        },
      })
    ).id;
    const { id: campaignId } = await asBar().campaign.create({
      data: {
        businessId: bar,
        nombre: 'Cerveza de verano',
        desde: day(5),
        hasta: day(31),
        creadoPorUsuarioId: usuario,
      },
    });
    agreement = (
      await asBar().campaignAgreement.create({
        data: { businessId: bar, campaignId, creadorUserId: juana },
      })
    ).id;
    ofJuana = (await account(juana)).id;
    ofPedro = (await account(pedro)).id;
    line = (
      await asBar().settlementLine.create({
        data: {
          businessId: bar,
          settlementId: ofJuana,
          tipo: 'FIJO',
          origenClave: `AGREEMENT:${agreement}`,
          agreementId: agreement,
          fecha: day(20),
          monto: '20000.00',
        },
      })
    ).id;
    await adjust({}, ofPedro);
    payment = (
      await asBar().settlementPayment.create({
        data: {
          businessId: bar,
          settlementId: ofJuana,
          fecha: day(28),
          monto: '20000.00',
          referencia: 'Transferencia del viernes',
        },
      })
    ).id;
  }, 60000);

  afterAll(async () => {
    const scope = { where: { businessId: { in: [bar, cafe] } } };
    await system.settlementPayment.deleteMany(scope);
    await system.settlementLine.deleteMany(scope);
    await system.settlement.deleteMany(scope);
    await system.campaignAgreement.deleteMany(scope);
    await system.campaign.deleteMany(scope);
    await system.usuario.deleteMany({ where: { id: usuario } });
    await deleteStoreCompanies(system, [bar, cafe]);
    await system.user.deleteMany({ where: { id: { in: [juana, pedro] } } });
    await Promise.all([system.$disconnect(), app.$disconnect()]);
  });

  it('another business sees, changes and adds nothing', async () => {
    const asCafe = forCompanyWithRls(app, cafe);
    expect(await asCafe.settlement.findMany()).toEqual([]);
    expect(await asCafe.settlementLine.findMany()).toEqual([]);
    expect(await asCafe.settlementPayment.findMany()).toEqual([]);
    const touched = await asCafe.settlement.updateMany({ data: { total: '1.00' } });
    expect(touched.count).toBe(0);
    await expect(
      asCafe.settlementPayment.create({
        data: { businessId: cafe, settlementId: ofJuana, fecha: day(28), monto: '1.00' },
      }),
    ).rejects.toMatchObject({ code: 'P2003' });
  });

  it('a creator reads only their own account, with its lines and payments', async () => {
    const asJuana = forPersonWithRls(app, juana);
    expect((await asJuana.settlement.findMany()).map((s) => s.id)).toEqual([ofJuana]);
    expect((await asJuana.settlementLine.findMany()).map((l) => l.id)).toEqual([line]);
    expect((await asJuana.settlementPayment.findMany()).map((p) => p.id)).toEqual([payment]);
    expect(await forPersonWithRls(app, pedro).settlementPayment.findMany()).toEqual([]);
  });

  it('with nobody signed in there is nothing', async () => {
    expect(await app.settlement.findMany()).toEqual([]);
    expect(await app.settlementLine.findMany()).toEqual([]);
    expect(await app.settlementPayment.findMany()).toEqual([]);
  });

  it('a creator changes none of it, not even their own', async () => {
    const asJuana = forPersonWithRls(app, juana);
    const changes = await Promise.all([
      asJuana.settlement.updateMany({ data: { total: '99999.00' } }),
      asJuana.settlementLine.updateMany({ data: { monto: '99999.00' } }),
      asJuana.settlementPayment.updateMany({ data: { confirmadoAt: day(29) } }),
    ]);
    expect(changes.map((c) => c.count)).toEqual([0, 0, 0]);
    await expect(
      asJuana.settlementLine.create({
        data: {
          businessId: bar,
          settlementId: ofJuana,
          tipo: 'AJUSTE',
          origenClave: 'ADJ:mine',
          fecha: day(20),
          monto: '5000.00',
          motivo: 'Me deben una más',
        },
      }),
    ).rejects.toThrow(/row-level security/);
  });

  it('nobody deletes any of it, by either side', async () => {
    for (const client of [asBar(), forPersonWithRls(app, juana)]) {
      await expect(client.settlementPayment.deleteMany({})).rejects.toThrow(/permission denied/);
      await expect(client.settlementLine.deleteMany({})).rejects.toThrow(/permission denied/);
      await expect(client.settlement.deleteMany({})).rejects.toThrow(/permission denied/);
    }
  });

  it('BR-STL-002/006: one account per creator and month, and one line per origin', async () => {
    await expect(account(juana)).rejects.toMatchObject({ code: 'P2002' });
    const { id: february } = await account(juana, 2);
    await expect(adjust({ origenClave: `AGREEMENT:${agreement}` }, february)).rejects.toMatchObject(
      { code: 'P2002' },
    );
  });

  it('the database refuses what the rules refuse', async () => {
    const fromAgreement = { agreementId: agreement, motivo: null };
    const pay = (data: object) =>
      asBar().settlementPayment.update({ where: { id: payment }, data });
    const refused = [
      account(juana, 13),
      asBar().settlement.update({ where: { id: ofJuana }, data: { estado: 'COBRADA' } }),
      asBar().settlement.update({ where: { id: ofJuana }, data: { pagadoMonto: '-1' } }),
      adjust({ motivo: null }),
      adjust({ motivo: 'Corto' }),
      adjust({ monto: '0' }),
      adjust({ monto: null }),
      adjust({ tipo: 'PROPINA' }),
      adjust({ tipo: 'FIJO', monto: '10.00' }), // without its agreement
      adjust({ ...fromAgreement, tipo: 'PORCENTAJE', monto: '-1.00' }),
      adjust({ ...fromAgreement, tipo: 'PORCENTAJE', monto: null }),
      adjust({ ...fromAgreement, tipo: 'REVERSION', monto: '1.00' }),
      pay({ monto: '0' }),
      pay({ noRecibidoAt: day(29) }), // without a reason
      pay({ noRecibidoMotivo: 'No me llegó' }), // without its date
    ];
    for (const op of refused) await expect(op).rejects.toThrow(/violates check constraint/);
    // A fee «a convenir» waits for its amount.
    const open = await adjust({ ...fromAgreement, tipo: 'FIJO', monto: null });
    expect(open.monto).toBeNull();
  });
});
