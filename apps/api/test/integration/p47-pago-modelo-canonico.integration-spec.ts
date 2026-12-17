import { PrismaService } from '../../src/prisma/prisma.service';
import { deleteStoreCompanies } from './helpers/store-catalog.fixture';

/**
 * D-PAY-03 (Owner, 2026-12-17) — Pago is the canonical payment record: the database itself refuses
 * a second copy of one provider payment, a method outside the catalog and a currency other than ARS.
 */
describe('P47 — Pago: modelo canónico (D-PAY-03)', () => {
  let prisma: PrismaService;
  const businesses: string[] = [];
  let shopA: string;
  let shopB: string;

  async function business(tag: string) {
    const suffix = Date.now();
    const empresa = await prisma.empresa.create({
      data: { nombre: `P47 ${tag} ${suffix}`, slug: `p47-${tag}-${suffix}`, configuracion: {} },
      select: { id: true },
    });
    businesses.push(empresa.id);
    return empresa.id;
  }

  const pay = (businessId: string, medio: string, referencia: string | null, moneda?: string) =>
    prisma.pago.create({
      data: {
        businessId,
        medio,
        monto: 100,
        estado: 'APROBADO',
        referencia,
        ...(moneda ? { moneda } : {}),
      },
      select: { id: true, moneda: true },
    });

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    shopA = await business('a');
    shopB = await business('b');
  });

  afterAll(async () => {
    await deleteStoreCompanies(prisma, businesses);
    await prisma.$disconnect();
  });

  it('records the currency as ARS by default', async () => {
    const pago = await pay(shopA, 'efectivo', null);
    expect(pago.moneda).toBe('ARS');
  });

  it('refuses a second copy of one Mercado Pago payment in the same business', async () => {
    await pay(shopA, 'MERCADOPAGO', 'mercadopago:111');
    await expect(pay(shopA, 'MERCADOPAGO', 'mercadopago:111')).rejects.toMatchObject({
      code: 'P2002',
    });
  });

  it('lets another business hold the same provider reference', async () => {
    await expect(pay(shopB, 'MERCADOPAGO', 'mercadopago:111')).resolves.toBeDefined();
  });

  it('lets a manual transfer number repeat', async () => {
    await pay(shopA, 'transferencia', 'OP-555');
    await expect(pay(shopA, 'transferencia', 'OP-555')).resolves.toBeDefined();
  });

  it('accepts debit and credit card payments (D-PAY-15)', async () => {
    await expect(pay(shopA, 'tarjeta_debito', 'CUP-1')).resolves.toBeDefined();
    await expect(pay(shopA, 'tarjeta_credito', 'CUP-2')).resolves.toBeDefined();
  });

  it('refuses a method outside the catalog', async () => {
    await expect(pay(shopA, 'cheque', null)).rejects.toThrow(/Pago_medio_catalogo/);
  });

  it('refuses a currency other than ARS', async () => {
    await expect(pay(shopA, 'efectivo', null, 'USD')).rejects.toThrow(/Pago_moneda_ars/);
  });
});
