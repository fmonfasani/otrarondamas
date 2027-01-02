import { WITH_STORED_ROLE } from '../../authorization/canonical-permissions';
import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import type { ExecutionContext } from '@nestjs/common';
import type { AuthenticatedUser } from '../auth.types';
import type { PrismaService } from '../../prisma/prisma.service';
import type { BusinessRolesShadow } from '../../authorization/business-roles';
import { PermissionsGuard } from './permissions.guard';
import {
  CanonicalPermission,
  ORDER_STATUS_CHANGE,
  type CanonicalRequirement,
} from '../../authorization/canonical-permission.decorator';

// #161 stage 5: the role matrix is the only decider. No legacy assignment is read.
describe('PermissionsGuard (single canonical engine)', () => {
  let findUnique: jest.Mock;
  let observe: jest.Mock;
  let guard: PermissionsGuard;

  const user = (overrides: Partial<AuthenticatedUser> = {}): AuthenticatedUser => ({
    id: 'usuario-1',
    email: 'owner@example.com',
    nombre: 'Owner',
    businessId: 'empresa-1',
    permisos: [],
    rol: 'OWNER',
    estadoLegajo: 'APROBADO',
    type: 'usuario',
    ...overrides,
  });

  const contextFor = (
    requirement: CanonicalRequirement | undefined,
    authenticatedUser: AuthenticatedUser | undefined,
    body?: unknown,
    type = 'http',
  ) => {
    const handler = () => undefined;
    if (requirement !== undefined) {
      CanonicalPermission(requirement)(handler, 'h', { value: handler });
    }
    return {
      getType: () => type,
      getHandler: () => handler,
      getClass: () => class {},
      switchToHttp: () => ({ getRequest: () => ({ user: authenticatedUser, body }) }),
    } as unknown as ExecutionContext;
  };

  beforeEach(() => {
    findUnique = jest.fn();
    observe = jest.fn();
    const prisma = { usuario: { findUnique } } as unknown as PrismaService;
    guard = new PermissionsGuard(prisma, { observe } as unknown as BusinessRolesShadow);
  });

  it('decides by the role read from the database, not by the JWT role or claims', async () => {
    // JWT says OWNER with every claim; the database says Vendedor.
    findUnique.mockResolvedValue({ activo: true, rol: 'VENDEDOR' });
    await expect(
      guard.canActivate(
        contextFor('PRICING_CHANGE', user({ rol: 'OWNER', permisos: ['precios.cambiar'] })),
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(findUnique).toHaveBeenCalledWith({
      where: { id: 'usuario-1' },
      select: { activo: true, rol: true, ...WITH_STORED_ROLE },
    });

    // JWT says Vendedor with no claims; the database says OWNER.
    findUnique.mockResolvedValue({ activo: true, rol: 'OWNER' });
    await expect(
      guard.canActivate(contextFor('PRICING_CHANGE', user({ rol: 'VENDEDOR', permisos: [] }))),
    ).resolves.toBe(true);
  });

  it('allows a Vendedor what the matrix gives them', async () => {
    findUnique.mockResolvedValue({ activo: true, rol: 'VENDEDOR' });
    await expect(guard.canActivate(contextFor('SALES_CREATE', user()))).resolves.toBe(true);
    await expect(guard.canActivate(contextFor('RETURNS_VIEW', user()))).resolves.toBe(true);
  });

  it('requires every declared permission', async () => {
    findUnique.mockResolvedValue({ activo: true, rol: 'VENDEDOR' });
    await expect(
      guard.canActivate(contextFor(['SALES_CREATE', 'PRICING_CHANGE'], user())),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('evaluates body-dependent declarations (#168: Vendedor confirms but cannot cancel)', async () => {
    findUnique.mockResolvedValue({ activo: true, rol: 'VENDEDOR' });
    await expect(
      guard.canActivate(contextFor(ORDER_STATUS_CHANGE, user(), { estado: 'CONFIRMADO' })),
    ).resolves.toBe(true);
    await expect(
      guard.canActivate(contextFor(ORDER_STATUS_CHANGE, user(), { estado: 'CANCELADO' })),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('denies PROVEEDOR / REPARTIDOR on staff endpoints (OR-B4-006) and unknown roles', async () => {
    for (const rol of ['PROVEEDOR', 'REPARTIDOR', 'NO_SUCH_ROLE']) {
      findUnique.mockResolvedValue({ activo: true, rol });
      await expect(guard.canActivate(contextFor('CATALOG_VIEW', user()))).rejects.toBeInstanceOf(
        ForbiddenException,
      );
    }
  });

  it('rejects a disabled or missing current Usuario', async () => {
    findUnique.mockResolvedValue({ activo: false, rol: 'OWNER' });
    await expect(guard.canActivate(contextFor('CATALOG_VIEW', user()))).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    findUnique.mockResolvedValue(null);
    await expect(guard.canActivate(contextFor('CATALOG_VIEW', user()))).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('fails closed on an endpoint without a declaration (AUTH-10)', async () => {
    findUnique.mockResolvedValue({ activo: true, rol: 'OWNER' });
    await expect(guard.canActivate(contextFor(undefined, user()))).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('refuses a staff permission without a session or to a customer identity', async () => {
    await expect(guard.canActivate(contextFor('CATALOG_VIEW', undefined))).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    await expect(
      guard.canActivate(contextFor('CATALOG_VIEW', user({ type: 'cliente' }))),
    ).rejects.toThrow(
      new ForbiddenException('Los clientes no pueden acceder a endpoints internos'),
    );
    expect(findUnique).not.toHaveBeenCalled();
  });

  it('leaves public routes, policy markers and non-HTTP contexts to their own guards, without a query', async () => {
    await expect(guard.canActivate(contextFor(undefined, undefined))).resolves.toBe(true);
    await expect(
      guard.canActivate(contextFor('AUTHENTICATED', user({ rol: 'NO_SUCH_ROLE' as never }))),
    ).resolves.toBe(true);
    await expect(
      guard.canActivate(contextFor('CUSTOMER_POLICY', user({ type: 'cliente' }))),
    ).resolves.toBe(true);
    await expect(guard.canActivate(contextFor('PLATFORM_BUSINESSES_VIEW', user()))).resolves.toBe(
      true,
    );
    await expect(
      guard.canActivate(contextFor('CATALOG_VIEW', user(), undefined, 'ws')),
    ).resolves.toBe(true);
    expect(findUnique).not.toHaveBeenCalled();
  });

  it('hands the evaluation to the Business role comparison (OR-B4-060 C1)', async () => {
    findUnique.mockResolvedValue({ activo: true, rol: 'OWNER' });
    await guard.canActivate(contextFor('CATALOG_VIEW', user()));
    expect(observe).toHaveBeenCalledWith(
      expect.objectContaining({
        businessId: 'empresa-1',
        legacyRole: 'OWNER',
        principalId: 'usuario-1',
        evaluation: expect.objectContaining({ decision: 'ALLOW', required: ['CATALOG_VIEW'] }),
      }),
    );
  });
});
