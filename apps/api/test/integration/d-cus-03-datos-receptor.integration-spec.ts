import { BadRequestException } from '@nestjs/common';
import { CustomersService } from '../../src/customers/customers.service';
import { CompanyScopedPrismaService } from '../../src/prisma/company-scoped-prisma.service';
import { PrismaService } from '../../src/prisma/prisma.service';

/**
 * D-CUS-03 A (Owner 2026-12-28): the customer's card keeps who receives the invoice — ARCA document
 * type and number, and the IVA condition from the closed list — for every customer.
 */
describe('D-CUS-03 — datos del receptor en la ficha del cliente', () => {
  let prisma: PrismaService;
  let customers: CustomersService;
  let company: string;

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    customers = new CustomersService(new CompanyScopedPrismaService(prisma));
    const suffix = Date.now();
    company = (
      await prisma.empresa.create({
        data: { nombre: `D-CUS-03 ${suffix}`, slug: `d-cus-03-${suffix}`, configuracion: {} },
        select: { id: true },
      })
    ).id;
  });

  afterAll(async () => {
    await prisma.cliente.deleteMany({ where: { businessId: company } });
    await prisma.empresa.delete({ where: { id: company } });
    await prisma.$disconnect();
  });

  it('keeps a valid CUIT clean, with its IVA condition and company name', async () => {
    const created = await customers.create(company, {
      nombre: 'Ana',
      tipoDocumento: 'CUIT',
      numeroDocumento: '20-12345678-6',
      condicionIvaReceptor: 'MONOTRIBUTO',
      razonSocial: ' Ana SRL ',
    });
    expect(created).toMatchObject({
      tipoDocumento: 'CUIT',
      numeroDocumento: '20123456786',
      condicionIvaReceptor: 'MONOTRIBUTO',
      razonSocial: 'Ana SRL',
    });
  });

  it('refuses a wrong CUIT or a number without a type, and saves nothing', async () => {
    await expect(
      customers.create(company, {
        nombre: 'Beto',
        tipoDocumento: 'CUIT',
        numeroDocumento: '20123456781',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      customers.create(company, { nombre: 'Beto', numeroDocumento: '12345678' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(await prisma.cliente.count({ where: { businessId: company, nombre: 'Beto' } })).toBe(0);
  });

  it('on edit, changes the DNI, and an empty number clears type and number', async () => {
    const customer = await customers.create(company, {
      nombre: 'Caro',
      tipoDocumento: 'DNI',
      numeroDocumento: '12345678',
    });
    await expect(
      customers.update(company, customer.id, { tipoDocumento: 'CUIT' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(
      await customers.update(company, customer.id, { numeroDocumento: '23.456.789' }),
    ).toMatchObject({
      tipoDocumento: 'DNI',
      numeroDocumento: '23456789',
    });
    expect(
      await customers.update(company, customer.id, {
        tipoDocumento: null,
        numeroDocumento: '',
        condicionIvaReceptor: null,
      }),
    ).toMatchObject({ tipoDocumento: null, numeroDocumento: null, condicionIvaReceptor: null });
  });
});
