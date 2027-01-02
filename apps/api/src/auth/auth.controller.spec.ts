import { WITH_STORED_ROLE } from '../authorization/canonical-permissions';
import type { AuthenticatedUser } from './auth.types';
import type { AuthService } from './auth.service';
import type { AuthGoogleService } from './auth.google.service';
import type { MembershipService } from '../membership/membership.service';
import type { PrismaService } from '../prisma/prisma.service';
import type { PasswordResetService } from './password-reset.service';
import type { AccountService } from './account.service';

// Register ESM mocks before loading the controller under test.
await jest.unstable_mockModule('@nestjs/jwt', () => ({ JwtService: class JwtService {} }));
await jest.unstable_mockModule('./auth.service', () => ({ AuthService: class AuthService {} }));
await jest.unstable_mockModule('./auth.google.service', () => ({
  AuthGoogleService: class AuthGoogleService {},
  GoogleAccountNotFound: class GoogleAccountNotFound extends Error {},
  TeamAccountRemoved: class TeamAccountRemoved extends Error {},
}));
await jest.unstable_mockModule('../membership/membership.service', () => ({
  MembershipService: class MembershipService {},
}));

const { AuthController } = await import('./auth.controller');
const { GoogleAccountNotFound, TeamAccountRemoved } = await import('./auth.google.service');

describe('AuthController GET /auth/google/callback', () => {
  /** Where the browser ends when the team account says `error`; `sell` = from «Vendé en Wapsell». */
  const landsOn = async (error: Error, sell: boolean) => {
    const none = {} as never;
    const google = { loginWithGoogle: jest.fn().mockRejectedValue(error) } as never;
    const flows = { isStoreState: () => sell, read: async () => ({ kind: 'vender' }) } as never;
    const controller = new AuthController(
      none,
      google,
      none,
      none,
      none,
      none,
      undefined,
      undefined,
      none,
      flows,
      none,
      none,
    );
    const redirect = jest.fn();
    await controller.googleCallback({ user: none, query: {}, headers: {} }, {
      redirect,
      clearCookie: jest.fn(),
    } as never);
    const { pathname, search } = new URL(String(redirect.mock.calls[0][0]));
    return pathname + search;
  };
  /** The whole address, to see which site it goes to (SSD-IAM-003). */
  const landsAt = async (error: Error, sell: boolean) => {
    const none = {} as never;
    const google = { loginWithGoogle: jest.fn().mockRejectedValue(error) } as never;
    const flows = { isStoreState: () => sell, read: async () => ({ kind: 'vender' }) } as never;
    const controller = new AuthController(
      none,
      google,
      none,
      none,
      none,
      none,
      undefined,
      undefined,
      none,
      flows,
      none,
      none,
    );
    const redirect = jest.fn();
    await controller.googleCallback({ user: none, query: {}, headers: {} }, {
      redirect,
      clearCookie: jest.fn(),
    } as never);
    return new URL(String(redirect.mock.calls[0][0])).origin;
  };

  it('whoever was removed from their team continues as a buyer', async () => {
    expect(await landsOn(new TeamAccountRemoved(), false)).toBe('/registro/google');
  });

  it('to open their own business they are told to use another email', async () => {
    expect(await landsOn(new TeamAccountRemoved(), true)).toBe('/es/auth/login?error=baja');
  });

  it('any other failure asks to try again', async () => {
    expect(await landsOn(new Error('database'), false)).toBe('/es/auth/login?error=google');
  });

  // SSD-IAM-003: the team's sign-in comes back to Wapsell Negocios' site once it exists.
  it('the team sign-in goes back to the business site; the buyer one stays on the customers site', async () => {
    const saved = { ...process.env };
    process.env.FRONTEND_URL = 'https://app.wapsell.com';
    process.env.BUSINESS_WEB_URL = 'https://negocios.wapsell.com';
    try {
      expect(await landsAt(new Error('database'), false)).toBe('https://negocios.wapsell.com');
      expect(await landsAt(new TeamAccountRemoved(), true)).toBe('https://negocios.wapsell.com');
      // Removed from the team: told so on the business site (BR-IAM3-005), not sent on as a buyer.
      expect(await landsAt(new TeamAccountRemoved(), false)).toBe('https://negocios.wapsell.com');
      delete process.env.BUSINESS_WEB_URL;
      expect(await landsAt(new Error('database'), false)).toBe('https://app.wapsell.com');
    } finally {
      process.env = saved;
    }
  });

  // SSD-IAM-003 (BR-IAM3-005): with the sites separated, the team's Google never goes on as a buyer.
  it('with its own site, a Google that is not of a team is told to sign in on Wapsell, never as a buyer', async () => {
    const saved = { ...process.env };
    process.env.FRONTEND_URL = 'https://app.wapsell.com';
    process.env.BUSINESS_WEB_URL = 'https://negocios.wapsell.com';
    try {
      expect(await landsOn(new GoogleAccountNotFound(), false)).toBe(
        '/es/auth/login?error=cliente',
      );
      expect(await landsAt(new GoogleAccountNotFound(), false)).toBe(
        'https://negocios.wapsell.com',
      );
      expect(await landsOn(new TeamAccountRemoved(), false)).toBe('/es/auth/login?error=baja');
    } finally {
      process.env = saved;
    }
  });
});

describe('AuthController GET /auth/me', () => {
  it('OR-B4-074/075: says when the unpaid plan will pause the store, and when it did', async () => {
    const record = (
      pausadaPorPagoAt: Date | null,
      cobroPlanDesde: Date | null = new Date('2026-12-31T00:00:00.000Z'),
    ) => ({
      id: 'usuario-1',
      email: 'owner@example.com',
      nombre: 'Owner',
      businessId: 'empresa-1',
      Empresa: { nombre: 'Negocio Uno', pausadaPorPagoAt, cobroPlanDesde, plan: 'NEGOCIO' },
      UsuarioPermiso: [],
      fotoUrl: null,
      googleId: null,
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      rol: 'OWNER',
      estadoLegajo: 'APROBADO',
    });
    const findUnique = jest.fn();
    // OR-B4-076: no gratificación unless the test gives one.
    const grantFind = jest.fn().mockResolvedValue(null);
    const grantCount = jest.fn().mockResolvedValue(0);
    let paying: unknown = {
      estado: 'EN_MORA',
      enMoraDesde: new Date('2027-02-01T10:00:00.000Z'),
      pagadoHasta: null,
    };
    // The paying subscription; no cancelled one that paid.
    const findFirst = jest.fn(async ({ where }: { where: { estado: unknown } }) =>
      where.estado === 'CANCELADA' ? null : paying,
    );
    const controller = new AuthController(
      {} as AuthService,
      {} as AuthGoogleService,
      {} as MembershipService,
      {
        usuario: { findUnique },
        suscripcionWapsell: { findFirst },
        gratificacionPlan: { findFirst: grantFind, count: grantCount },
      } as unknown as PrismaService,
      {} as PasswordResetService,
      { photoVersionOf: jest.fn().mockResolvedValue(null) } as unknown as AccountService,
    );
    const auth = {
      id: 'usuario-1',
      email: 'owner@example.com',
      nombre: 'Owner',
      businessId: 'empresa-1',
      permisos: [],
      rol: 'OWNER',
      estadoLegajo: 'APROBADO',
      type: 'usuario',
    } satisfies AuthenticatedUser;

    findUnique.mockResolvedValueOnce(record(null));
    expect((await controller.me(auth)).planImpago).toEqual({
      motivo: 'MORA',
      pausada: false,
      pausaEl: '2027-02-08T10:00:00.000Z',
      bloquea: false,
    });
    findUnique.mockResolvedValueOnce(record(new Date('2027-02-08T10:00:00.000Z')));
    expect((await controller.me(auth)).planImpago).toEqual({
      motivo: 'MORA',
      pausada: true,
      pausaEl: null,
      bloquea: false,
    });
    // OR-B4-075: a new Business with no card yet; a Business from before pays nothing.
    paying = null;
    const token = process.env.MERCADOPAGO_WAPSELL_ACCESS_TOKEN;
    process.env.MERCADOPAGO_WAPSELL_ACCESS_TOKEN = 'token-wapsell';
    findUnique.mockResolvedValueOnce(record(new Date('2026-12-31T00:00:00.000Z')));
    expect((await controller.me(auth)).planImpago).toEqual({
      motivo: 'SIN_TARJETA',
      pausada: true,
      pausaEl: null,
      bloquea: true,
    });
    // OR-B4-076: after a gratificación ended, it is asked for the card but keeps its panel.
    grantFind.mockResolvedValueOnce({ porcentaje: 50 });
    grantCount.mockResolvedValueOnce(1);
    findUnique.mockResolvedValueOnce(record(new Date('2026-12-31T00:00:00.000Z')));
    expect((await controller.me(auth)).planImpago).toMatchObject({
      motivo: 'SIN_TARJETA',
      bloquea: false,
    });
    // Wapsell pays the whole plan: nothing is due.
    grantFind.mockResolvedValueOnce({ porcentaje: 100 });
    grantCount.mockResolvedValueOnce(1);
    findUnique.mockResolvedValueOnce(record(null));
    expect((await controller.me(auth)).planImpago).toBeNull();
    findUnique.mockResolvedValueOnce(record(null, null));
    expect((await controller.me(auth)).planImpago).toBeNull();
    if (token === undefined) delete process.env.MERCADOPAGO_WAPSELL_ACCESS_TOKEN;
    else process.env.MERCADOPAGO_WAPSELL_ACCESS_TOKEN = token;
  });

  it('returns current database permissions instead of stale JWT claims', async () => {
    const findUnique = jest.fn().mockResolvedValue({
      id: 'usuario-1',
      email: 'owner@example.com',
      nombre: 'Owner',
      businessId: 'empresa-1',
      Empresa: { nombre: 'Negocio Uno' },
      UsuarioPermiso: [
        { Permiso: { nombre: 'ventas.crear' } },
        { Permiso: { nombre: 'productos.gestionar' } },
      ],
      fotoUrl: null,
      googleId: null,
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      rol: 'OWNER',
      estadoLegajo: 'APROBADO',
    });
    const prisma = {
      usuario: { findUnique },
      suscripcionWapsell: { findFirst: jest.fn().mockResolvedValue(null) },
      gratificacionPlan: {
        findFirst: jest.fn().mockResolvedValue(null),
        count: jest.fn().mockResolvedValue(0),
      },
    } as unknown as PrismaService;
    const controller = new AuthController(
      {} as AuthService,
      {} as AuthGoogleService,
      {} as MembershipService,
      prisma,
      {} as PasswordResetService,
      { photoVersionOf: jest.fn().mockResolvedValue(null) } as unknown as AccountService,
    );
    const auth = {
      id: 'usuario-1',
      email: 'owner@example.com',
      nombre: 'Owner',
      businessId: 'empresa-1',
      permisos: ['stale.permission'],
      rol: 'OWNER',
      estadoLegajo: 'APROBADO',
      type: 'usuario',
    } satisfies AuthenticatedUser;

    const profile = await controller.me(auth);

    expect(profile.permisos).toEqual(['ventas.crear', 'productos.gestionar']);
    expect(profile.permisos).not.toContain('stale.permission');
    // OR-B4-074: no subscription, nothing to warn about.
    expect(profile.planImpago).toBeNull();
    // Business-id rename, fase 5: the response carries businessId and keeps empresaId with the
    // same value while the web moves over; both come from the Prisma field businessId.
    expect(profile.businessId).toBe('empresa-1');
    expect(profile.businessId).toBe('empresa-1');
    expect(findUnique).toHaveBeenCalledWith({
      where: { id: 'usuario-1' },
      include: {
        Empresa: true,
        UsuarioPermiso: {
          include: { Permiso: { select: { nombre: true } } },
        },
        RolNegocio: WITH_STORED_ROLE.RolNegocio,
        Perfiles: WITH_STORED_ROLE.Perfiles,
      },
    });
    // OR-B4-084: no stored role, so what they can do comes from the fixed matrix.
    expect(profile.rolNegocio).toBeNull();
    expect(profile.permisosRol).toContain('USERS_MANAGE');
  });

  it('returns an empty permission list when the database has no current assignments', async () => {
    const findUnique = jest.fn().mockResolvedValue({
      id: 'usuario-1',
      email: 'owner@example.com',
      nombre: 'Owner',
      businessId: 'empresa-1',
      Empresa: { nombre: 'Negocio Uno' },
      UsuarioPermiso: [],
      fotoUrl: null,
      googleId: null,
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      rol: 'OWNER',
      estadoLegajo: 'APROBADO',
    });
    const controller = new AuthController(
      {} as AuthService,
      {} as AuthGoogleService,
      {} as MembershipService,
      {
        usuario: { findUnique },
        suscripcionWapsell: { findFirst: jest.fn().mockResolvedValue(null) },
        gratificacionPlan: {
          findFirst: jest.fn().mockResolvedValue(null),
          count: jest.fn().mockResolvedValue(0),
        },
      } as unknown as PrismaService,
      {} as PasswordResetService,
      { photoVersionOf: jest.fn().mockResolvedValue(null) } as unknown as AccountService,
    );

    const profile = await controller.me({
      id: 'usuario-1',
      email: 'owner@example.com',
      nombre: 'Owner',
      businessId: 'empresa-1',
      permisos: ['stale.permission'],
      rol: 'OWNER',
      estadoLegajo: 'APROBADO',
      type: 'usuario',
    });

    expect(profile.permisos).toEqual([]);
  });
});
