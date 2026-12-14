import { ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { MembershipRevocationService } from './membership-revocation.service';

describe('MembershipRevocationService', () => {
  const prisma = {
    membership: { findFirst: jest.fn(), updateMany: jest.fn() },
    user: { findUnique: jest.fn().mockResolvedValue({ nombre: 'Persona', email: 'p@x.test' }) },
    auditLog: { create: jest.fn().mockResolvedValue({}) },
  };
  const businessContext = { resolveForAuthenticatedUser: jest.fn() };
  let service: MembershipRevocationService;

  const ownerAuth = { id: 'legacy-owner', type: 'usuario' } as unknown;
  const ownerContext = {
    businessId: 'business-a',
    membershipId: 'membership-owner',
    userId: 'user-owner',
    customerId: null,
    role: 'OWNER',
    permissions: [],
    actorType: 'USER',
  };

  beforeEach(() => {
    jest.clearAllMocks();
    service = new MembershipRevocationService(
      prisma as unknown as any,
      businessContext as unknown as any,
    );
    businessContext.resolveForAuthenticatedUser.mockResolvedValue(ownerContext);
  });

  it('suspends an ACTIVE Membership and emits the approved event', async () => {
    prisma.membership.findFirst.mockResolvedValue({
      id: 'membership-target',
      userId: 'user-target',
      businessId: 'business-a',
      status: 'ACTIVE',
    });
    prisma.membership.updateMany.mockResolvedValue({ count: 1 });
    const handler = jest.fn();
    service.onStatusChanged(handler);

    await expect(service.suspendMembership(ownerAuth, 'membership-target')).resolves.toEqual({
      membershipId: 'membership-target',
      businessId: 'business-a',
      status: 'SUSPENDED',
    });
    expect(handler).toHaveBeenCalledWith(
      expect.objectContaining({
        membershipId: 'membership-target',
        userId: 'user-target',
        businessId: 'business-a',
        previousStatus: 'ACTIVE',
        newStatus: 'SUSPENDED',
        occurredAt: expect.any(String),
      }),
    );
    // OR-B4-041: who suspended whom goes to the audit trail.
    expect(prisma.auditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        businessId: 'business-a',
        usuarioId: 'legacy-owner',
        accion: 'EQUIPO_SUSPENDIDO',
        entidadId: 'membership-target',
      }),
    });
  });

  it('reactivates a SUSPENDED Membership', async () => {
    prisma.membership.findFirst.mockResolvedValue({
      id: 'membership-target',
      userId: 'user-target',
      businessId: 'business-a',
      status: 'SUSPENDED',
    });
    prisma.membership.updateMany.mockResolvedValue({ count: 1 });
    await expect(service.reactivateMembership(ownerAuth, 'membership-target')).resolves.toEqual({
      membershipId: 'membership-target',
      businessId: 'business-a',
      status: 'ACTIVE',
    });
  });

  it('denies non-Owner mutation', async () => {
    businessContext.resolveForAuthenticatedUser.mockResolvedValue({
      ...ownerContext,
      role: 'ASISTENTE_LOCAL',
    });
    await expect(service.suspendMembership(ownerAuth, 'membership-target')).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(prisma.membership.findFirst).not.toHaveBeenCalled();
  });

  it('denies cross-Business mutation through Business-scoped lookup', async () => {
    prisma.membership.findFirst.mockResolvedValue(null);
    await expect(service.suspendMembership(ownerAuth, 'foreign-membership')).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(prisma.membership.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'foreign-membership', businessId: 'business-a' },
      }),
    );
  });

  it('rejects Owner self-suspension', async () => {
    prisma.membership.findFirst.mockResolvedValue({
      id: 'membership-owner',
      userId: 'user-owner',
      businessId: 'business-a',
      status: 'ACTIVE',
    });
    await expect(service.suspendMembership(ownerAuth, 'membership-owner')).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(prisma.membership.updateMany).not.toHaveBeenCalled();
  });

  it('rejects invalid state transitions', async () => {
    prisma.membership.findFirst.mockResolvedValue({
      id: 'membership-target',
      userId: 'user-target',
      businessId: 'business-a',
      status: 'SUSPENDED',
    });
    await expect(service.suspendMembership(ownerAuth, 'membership-target')).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(prisma.membership.updateMany).not.toHaveBeenCalled();
  });

  it('uses a conditional update scoped to Business and expected state', async () => {
    prisma.membership.findFirst.mockResolvedValue({
      id: 'membership-target',
      userId: 'user-target',
      businessId: 'business-a',
      status: 'ACTIVE',
    });
    prisma.membership.updateMany.mockResolvedValue({ count: 1 });

    await service.suspendMembership(ownerAuth, 'membership-target');

    expect(prisma.membership.updateMany).toHaveBeenCalledWith({
      where: { id: 'membership-target', businessId: 'business-a', status: 'ACTIVE' },
      data: { status: 'SUSPENDED' },
    });
  });

  it('rejects a concurrent transition when the expected state no longer matches', async () => {
    prisma.membership.findFirst.mockResolvedValue({
      id: 'membership-target',
      userId: 'user-target',
      businessId: 'business-a',
      status: 'ACTIVE',
    });
    prisma.membership.updateMany.mockResolvedValue({ count: 0 });
    const handler = jest.fn();
    service.onStatusChanged(handler);

    await expect(service.suspendMembership(ownerAuth, 'membership-target')).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(handler).not.toHaveBeenCalled();
  });

  it('does not modify Usuario.activo', async () => {
    prisma.membership.findFirst.mockResolvedValue({
      id: 'membership-target',
      userId: 'user-target',
      businessId: 'business-a',
      status: 'ACTIVE',
    });
    prisma.membership.updateMany.mockResolvedValue({ count: 1 });
    await service.suspendMembership(ownerAuth, 'membership-target');
    expect(prisma).not.toHaveProperty('usuario');
  });

  // OR-B4-027 (#160): USERS_MANAGE per the matrix; only the Owner acts on an Owner Membership.
  describe('canonical roles', () => {
    const asRole = (role: string) =>
      businessContext.resolveForAuthenticatedUser.mockResolvedValue({
        ...ownerContext,
        membershipId: `membership-${role}`,
        role,
      });

    it('lets an Admin suspend a staff Membership', async () => {
      asRole('ADMIN');
      prisma.membership.findFirst.mockResolvedValue({
        id: 'membership-target',
        userId: 'user-target',
        businessId: 'business-a',
        status: 'ACTIVE',
        role: 'VENDEDOR',
      });
      prisma.membership.updateMany.mockResolvedValue({ count: 1 });
      await expect(service.suspendMembership(ownerAuth, 'membership-target')).resolves.toEqual(
        expect.objectContaining({ status: 'SUSPENDED' }),
      );
    });

    it('does not let an Admin act on the Owner Membership', async () => {
      asRole('ADMIN');
      prisma.membership.findFirst.mockResolvedValue({
        id: 'membership-owner',
        userId: 'user-owner',
        businessId: 'business-a',
        status: 'ACTIVE',
        role: 'OWNER',
      });
      await expect(service.suspendMembership(ownerAuth, 'membership-owner')).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      expect(prisma.membership.updateMany).not.toHaveBeenCalled();
    });

    it('denies roles without USERS_MANAGE', async () => {
      for (const role of ['VENDEDOR', 'GESTOR_DE_STOCK', 'PROVEEDOR', 'REPARTIDOR']) {
        asRole(role);
        await expect(
          service.suspendMembership(ownerAuth, 'membership-target'),
        ).rejects.toBeInstanceOf(ForbiddenException);
      }
      expect(prisma.membership.findFirst).not.toHaveBeenCalled();
    });
  });
});
