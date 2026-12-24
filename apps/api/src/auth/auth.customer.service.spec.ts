import { BadRequestException, ConflictException, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../prisma/prisma.service';
import { AuthCustomerService } from './auth.customer.service';

// Prevent the Jest unit test from loading the ESM-only JwtService dependency.
jest.mock('@nestjs/jwt', () => ({ JwtService: class JwtService {} }));

describe('AuthCustomerService.loginWithGoogleInBusiness (ADR-IDN-007)', () => {
  const profile = {
    googleId: 'g-1',
    email: 'Ana@Example.com',
    emailVerified: true,
    nombre: 'Ana',
    fotoUrl: null,
  };
  const setup = (existing: object | null, holder: object | null = null, suspended = false) => {
    const cliente = {
      findUnique: jest.fn().mockResolvedValue(holder),
      findFirst: jest.fn().mockResolvedValue(existing),
      update: jest.fn().mockImplementation(({ data }) => Promise.resolve({ ...existing, ...data })),
      create: jest.fn().mockImplementation(({ data }) => Promise.resolve({ id: 'new', ...data })),
    };
    const empresa = { count: jest.fn().mockResolvedValue(suspended ? 1 : 0) };
    const service = new AuthCustomerService(
      { cliente, empresa } as unknown as PrismaService,
      {} as JwtService,
    );
    const issue = jest
      .spyOn(service, 'issueCustomerSession')
      .mockReturnValue({ accessToken: 't' } as never);
    return { cliente, service, issue };
  };

  it('refuses an email Google did not verify', async () => {
    const { service, cliente } = setup(null);
    await expect(
      service.loginWithGoogleInBusiness('biz', { ...profile, emailVerified: false }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(cliente.findFirst).not.toHaveBeenCalled();
  });

  it('reuses the store account with that email, ignoring case, and links Google when free', async () => {
    const { service, cliente, issue } = setup({
      id: 'c1',
      activo: true,
      googleId: null,
      emailVerificadoAt: new Date(),
    });
    await service.loginWithGoogleInBusiness('biz', profile);
    expect(cliente.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { businessId: 'biz', email: { equals: 'ana@example.com', mode: 'insensitive' } },
      }),
    );
    expect(cliente.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'c1' }, data: { googleId: 'g-1' } }),
    );
    expect(issue).toHaveBeenCalled();
  });

  it('7A: claims an unconfirmed sign-up with that email (its password stops working)', async () => {
    const { service, cliente } = setup({
      id: 'c1',
      activo: true,
      googleId: null,
      emailVerificadoAt: null,
    });
    await service.loginWithGoogleInBusiness('biz', profile);
    expect(cliente.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          passwordHash: null,
          emailTokenHash: null,
          googleId: 'g-1',
          emailVerificadoAt: expect.any(Date),
        }),
      }),
    );
  });

  it('does not move the Google id away from another store account', async () => {
    const { service, cliente } = setup(
      { id: 'c1', activo: true, googleId: null, emailVerificadoAt: new Date() },
      { id: 'other-store' },
    );
    await service.loginWithGoogleInBusiness('biz', profile);
    expect(cliente.update).not.toHaveBeenCalled();
  });

  it('creates the account in this store when there is none', async () => {
    const { service, cliente } = setup(null, { id: 'other-store' });
    await service.loginWithGoogleInBusiness('biz', profile);
    expect(cliente.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          businessId: 'biz',
          email: 'ana@example.com',
          googleId: null,
        }),
      }),
    );
  });

  it('OR-B4-065: a suspended store takes nobody new, and its customers still enter', async () => {
    const newcomer = setup(null, null, true);
    await expect(newcomer.service.loginWithGoogleInBusiness('biz', profile)).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(newcomer.cliente.create).not.toHaveBeenCalled();

    const known = { id: 'c1', activo: true, googleId: 'g-1', emailVerificadoAt: new Date() };
    const customer = setup(known, null, true);
    await customer.service.loginWithGoogleInBusiness('biz', profile);
    expect(customer.issue).toHaveBeenCalled();
  });

  it('refuses a disabled account', async () => {
    const { service } = setup({ id: 'c1', activo: false, googleId: null });
    await expect(service.loginWithGoogleInBusiness('biz', profile)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });
});

describe('AuthCustomerService register method', () => {
  it('throws BadRequestException when email already exists', async () => {
    const findFirst = jest.fn().mockResolvedValue({
      id: 'existing-customer',
      email: 'test@example.com',
    });
    const prisma = {
      cliente: { findFirst },
    } as unknown as PrismaService;
    const service = new AuthCustomerService(prisma, {} as JwtService);

    await expect(
      service.register('company-123', {
        email: 'test@example.com',
        nombre: 'Test',
        password: 'Password123',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(findFirst).toHaveBeenCalledWith({
      where: {
        businessId: 'company-123',
        email: { equals: 'test@example.com', mode: 'insensitive' },
      },
      orderBy: { createdAt: 'asc' },
    });
  });
});
