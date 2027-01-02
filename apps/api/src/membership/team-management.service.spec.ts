import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { TeamManagementService } from './team-management.service';

describe('TeamManagementService (OR-B4-060, stage A)', () => {
  const db = {
    membership: { findFirst: jest.fn(), updateMany: jest.fn() },
    membershipPerfil: { updateMany: jest.fn().mockResolvedValue({ count: 0 }) },
    usuario: { updateMany: jest.fn(), findFirst: jest.fn() },
    userEmpresa: { updateMany: jest.fn() },
    conversation: { count: jest.fn(), findMany: jest.fn(), updateMany: jest.fn() },
    conversationParticipant: { findFirst: jest.fn(), create: jest.fn(), updateMany: jest.fn() },
    pedido: { count: jest.fn(), updateMany: jest.fn() },
    auditLog: { create: jest.fn().mockResolvedValue({}) },
    $transaction: jest.fn((fn: (tx: unknown) => unknown) => fn(db)),
  };
  const prismaFactory = { forCompany: jest.fn(() => db) };
  const businessContext = { resolveForAuthenticatedUser: jest.fn() };
  const auth = { id: 'legacy-actor', type: 'usuario' } as never;
  const context = (role: string) => ({
    businessId: 'business-a',
    membershipId: 'membership-actor',
    userId: 'user-actor',
    role,
    storedPermissions: null as string[] | null,
  });
  const member = (over: Record<string, unknown> = {}) => ({
    id: 'membership-target',
    userId: 'user-target',
    role: 'VENDEDOR',
    rolNegocioId: null,
    RolNegocio: null,
    Perfiles: [],
    status: 'ACTIVE',
    User: { nombre: 'Martina', email: 'm@x.test', usuarioId: 'legacy-target' },
    ...over,
  });
  let service: TeamManagementService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new TeamManagementService(prismaFactory as never, businessContext as never);
    businessContext.resolveForAuthenticatedUser.mockResolvedValue(context('OWNER'));
  });

  describe('changeRole', () => {
    it('changes the role in the Membership and the legacy account, and audits it', async () => {
      db.membership.findFirst.mockResolvedValue(member());
      db.membership.updateMany.mockResolvedValue({ count: 1 });

      await expect(
        service.changeRole(auth, 'membership-target', { rol: 'GESTOR_DE_STOCK' }),
      ).resolves.toEqual({
        membershipId: 'membership-target',
        role: 'GESTOR_DE_STOCK',
        rolNegocioId: null,
      });
      expect(prismaFactory.forCompany).toHaveBeenCalledWith('business-a');
      expect(db.membership.updateMany).toHaveBeenCalledWith({
        where: {
          id: 'membership-target',
          businessId: 'business-a',
          role: 'VENDEDOR',
          rolNegocioId: null,
        },
        // Whoever is not Administrador never keeps the delegation to assign roles.
        data: { role: 'GESTOR_DE_STOCK', rolNegocioId: null, asignaRoles: false },
      });
      expect(db.usuario.updateMany).toHaveBeenCalledWith({
        where: { id: 'legacy-target', businessId: 'business-a' },
        data: { rol: 'GESTOR_DE_STOCK', rolNegocioId: null },
      });
      expect(db.userEmpresa.updateMany).toHaveBeenCalledWith({
        where: { usuarioId: 'legacy-target', businessId: 'business-a' },
        data: { role: 'user' },
      });
      expect(db.auditLog.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          accion: 'EQUIPO_ROL_CAMBIADO',
          entidadId: 'membership-target',
        }),
      });
    });

    it('refuses without USERS_MANAGE', async () => {
      businessContext.resolveForAuthenticatedUser.mockResolvedValue(context('VENDEDOR'));
      await expect(
        service.changeRole(auth, 'membership-target', { rol: 'REPARTIDOR' }),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(db.membership.findFirst).not.toHaveBeenCalled();
    });

    it('refuses a role that cannot be given from the team (Owner)', async () => {
      await expect(
        service.changeRole(auth, 'membership-target', { rol: 'OWNER' as never }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('does not find a person of another Business', async () => {
      db.membership.findFirst.mockResolvedValue(null);
      await expect(
        service.changeRole(auth, 'membership-other', { rol: 'REPARTIDOR' }),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(db.membership.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: 'membership-other', businessId: 'business-a' } }),
      );
    });

    it('refuses changing your own role', async () => {
      db.membership.findFirst.mockResolvedValue(member({ id: 'membership-actor' }));
      await expect(
        service.changeRole(auth, 'membership-actor', { rol: 'REPARTIDOR' }),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it("never changes an Owner's role", async () => {
      db.membership.findFirst.mockResolvedValue(member({ role: 'OWNER' }));
      await expect(
        service.changeRole(auth, 'membership-target', { rol: 'ADMIN' }),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('only the Owner gives the Admin role', async () => {
      businessContext.resolveForAuthenticatedUser.mockResolvedValue(context('ADMIN'));
      db.membership.findFirst.mockResolvedValue(member());
      await expect(
        service.changeRole(auth, 'membership-target', { rol: 'ADMIN' }),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('only the Owner takes the Admin role away', async () => {
      businessContext.resolveForAuthenticatedUser.mockResolvedValue(context('ADMIN'));
      db.membership.findFirst.mockResolvedValue(member({ role: 'ADMIN' }));
      await expect(
        service.changeRole(auth, 'membership-target', { rol: 'VENDEDOR' }),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    // OR-B4-060 C2 (Owner 2026-12-03): an Admin assigns roles only when the Owner let them.
    const adminWith = (asignaRoles: boolean) => {
      businessContext.resolveForAuthenticatedUser.mockResolvedValue(context('ADMIN'));
      db.membership.findFirst.mockImplementation(async (args: { where: { id: string } }) =>
        args.where.id === 'membership-actor' ? { asignaRoles } : member(),
      );
      db.membership.updateMany.mockResolvedValue({ count: 1 });
    };

    it('refuses an Admin the Owner did not let assign roles', async () => {
      adminWith(false);
      await expect(
        service.changeRole(auth, 'membership-target', { rol: 'REPARTIDOR' }),
      ).rejects.toThrow('El Owner todavía no te habilitó para asignar roles');
      expect(db.membership.updateMany).not.toHaveBeenCalled();
    });

    it('lets an Admin the Owner let assign change a Vendedor into a Repartidor', async () => {
      adminWith(true);
      await expect(
        service.changeRole(auth, 'membership-target', { rol: 'REPARTIDOR' }),
      ).resolves.toEqual({
        membershipId: 'membership-target',
        role: 'REPARTIDOR',
        rolNegocioId: null,
      });
    });

    it('never lets a delegated Admin give the Admin role', async () => {
      adminWith(true);
      await expect(service.changeRole(auth, 'membership-target', { rol: 'ADMIN' })).rejects.toThrow(
        'Solo el Owner da el rol de Administrador',
      );
    });

    it('loses a concurrent change with a conflict', async () => {
      db.membership.findFirst.mockResolvedValue(member());
      db.membership.updateMany.mockResolvedValue({ count: 0 });
      await expect(
        service.changeRole(auth, 'membership-target', { rol: 'REPARTIDOR' }),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(db.auditLog.create).not.toHaveBeenCalled();
    });
  });

  describe('pending', () => {
    it('counts assigned chats, handed deliveries and deliveries on the way', async () => {
      db.membership.findFirst.mockResolvedValue(member());
      db.conversation.count.mockResolvedValue(3);
      db.pedido.count.mockResolvedValueOnce(2).mockResolvedValueOnce(1);
      await expect(service.pending(auth, 'membership-target')).resolves.toEqual({
        chats: 3,
        entregas: 2,
        entregasEnCamino: 1,
      });
      expect(db.conversation.count).toHaveBeenCalledWith({
        where: { businessId: 'business-a', assignedUserId: 'user-target' },
      });
    });
  });

  describe('handOver', () => {
    const to = member({
      id: 'membership-to',
      userId: 'user-to',
      User: { nombre: 'Lucas', email: 'l@x.test', usuarioId: 'legacy-to' },
    });

    it('moves the assigned chats and the deliveries not yet on the way', async () => {
      db.membership.findFirst.mockResolvedValueOnce(member()).mockResolvedValueOnce(to);
      db.conversation.findMany.mockResolvedValue([{ id: 'conv-1', createdAt: new Date(0) }]);
      db.conversationParticipant.findFirst.mockResolvedValue(null);
      db.pedido.count.mockResolvedValue(2);
      db.usuario.findFirst.mockResolvedValue({ id: 'legacy-to' });
      db.pedido.updateMany.mockResolvedValue({ count: 2 });

      await expect(service.handOver(auth, 'membership-target', 'membership-to')).resolves.toEqual({
        chats: 1,
        entregas: 2,
      });
      expect(db.conversationParticipant.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ conversationId: 'conv-1', userId: 'user-to' }),
      });
      // A Vendedor does not read every chat: they leave the chat they no longer have.
      expect(db.conversationParticipant.updateMany).toHaveBeenCalled();
      expect(db.conversation.updateMany).toHaveBeenCalledWith({
        where: { businessId: 'business-a', assignedUserId: 'user-target' },
        data: { assignedUserId: 'user-to', assignedAt: expect.any(Date) },
      });
      expect(db.pedido.updateMany).toHaveBeenCalledWith({
        where: { repartidorId: 'legacy-target', estado: { in: ['ASIGNADO'] } },
        data: { repartidorId: 'legacy-to' },
      });
      expect(db.auditLog.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ accion: 'EQUIPO_TRASPASO' }),
      });
    });

    it('refuses handing over to the same person', async () => {
      await expect(
        service.handOver(auth, 'membership-target', 'membership-target'),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('refuses handing over to someone suspended', async () => {
      db.membership.findFirst
        .mockResolvedValueOnce(member())
        .mockResolvedValueOnce({ ...to, status: 'SUSPENDED' });
      await expect(
        service.handOver(auth, 'membership-target', 'membership-to'),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('refuses giving deliveries to someone whose dossier is not approved', async () => {
      db.membership.findFirst.mockResolvedValueOnce(member()).mockResolvedValueOnce(to);
      db.conversation.findMany.mockResolvedValue([]);
      db.pedido.count.mockResolvedValue(1);
      db.usuario.findFirst.mockResolvedValue(null);
      await expect(
        service.handOver(auth, 'membership-target', 'membership-to'),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(db.pedido.updateMany).not.toHaveBeenCalled();
    });

    it("an Admin cannot move an Owner's work", async () => {
      businessContext.resolveForAuthenticatedUser.mockResolvedValue(context('ADMIN'));
      db.membership.findFirst.mockResolvedValueOnce(member({ role: 'OWNER' }));
      await expect(
        service.handOver(auth, 'membership-target', 'membership-to'),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });
  });

  describe('remove (baja)', () => {
    const to = member({
      id: 'membership-to',
      userId: 'user-to',
      User: { nombre: 'Lucas', email: 'l@x.test', usuarioId: 'legacy-to' },
    });
    const noWork = () => {
      db.conversation.count.mockResolvedValue(0);
      db.pedido.count.mockResolvedValue(0);
    };

    it('removes someone without pending work: INACTIVE, account off, audited', async () => {
      db.membership.findFirst.mockResolvedValue(member());
      noWork();
      db.membership.updateMany.mockResolvedValue({ count: 1 });
      await expect(service.remove(auth, 'membership-target')).resolves.toEqual({
        membershipId: 'membership-target',
        status: 'INACTIVE',
        chats: 0,
        entregas: 0,
      });
      expect(db.membership.updateMany).toHaveBeenCalledWith({
        where: { id: 'membership-target', businessId: 'business-a', status: 'ACTIVE' },
        data: { status: 'INACTIVE', bajaAt: expect.any(Date) },
      });
      expect(db.usuario.updateMany).toHaveBeenCalledWith({
        where: { id: 'legacy-target', businessId: 'business-a' },
        data: { activo: false },
      });
      expect(db.auditLog.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ accion: 'EQUIPO_BAJA', entidadId: 'membership-target' }),
      });
    });

    it('asks who receives the pending work first', async () => {
      db.membership.findFirst.mockResolvedValue(member());
      db.conversation.count.mockResolvedValue(2);
      db.pedido.count.mockResolvedValue(0);
      await expect(service.remove(auth, 'membership-target')).rejects.toBeInstanceOf(
        ConflictException,
      );
      expect(db.membership.updateMany).not.toHaveBeenCalled();
    });

    it('hands the work over and removes in the same transaction', async () => {
      db.membership.findFirst
        .mockResolvedValueOnce(member())
        .mockResolvedValueOnce(member())
        .mockResolvedValueOnce(to);
      db.conversation.count.mockResolvedValue(1);
      db.pedido.count.mockResolvedValue(0);
      db.conversation.findMany.mockResolvedValue([{ id: 'conv-1', createdAt: new Date(0) }]);
      db.conversationParticipant.findFirst.mockResolvedValue({ id: 'p' });
      db.membership.updateMany.mockResolvedValue({ count: 1 });
      await expect(
        service.remove(auth, 'membership-target', 'membership-to'),
      ).resolves.toMatchObject({
        status: 'INACTIVE',
        chats: 1,
      });
      expect(db.conversation.updateMany).toHaveBeenCalledWith({
        where: { businessId: 'business-a', assignedUserId: 'user-target' },
        data: { assignedUserId: 'user-to', assignedAt: expect.any(Date) },
      });
    });

    it('waits while a delivery is on the way', async () => {
      db.membership.findFirst.mockResolvedValue(member());
      db.conversation.count.mockResolvedValue(0);
      db.pedido.count.mockResolvedValueOnce(0).mockResolvedValueOnce(1);
      await expect(
        service.remove(auth, 'membership-target', 'membership-to'),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('never removes an Owner or yourself; only the Owner removes an Admin', async () => {
      db.membership.findFirst.mockResolvedValueOnce(member({ role: 'OWNER' }));
      await expect(service.remove(auth, 'membership-target')).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      db.membership.findFirst.mockResolvedValueOnce(member({ id: 'membership-actor' }));
      await expect(service.remove(auth, 'membership-actor')).rejects.toBeInstanceOf(
        ConflictException,
      );
      businessContext.resolveForAuthenticatedUser.mockResolvedValue(context('ADMIN'));
      db.membership.findFirst.mockResolvedValueOnce(member({ role: 'ADMIN' }));
      await expect(service.remove(auth, 'membership-target')).rejects.toBeInstanceOf(
        ForbiddenException,
      );
    });

    it('does not remove twice', async () => {
      db.membership.findFirst.mockResolvedValue(member({ status: 'INACTIVE' }));
      await expect(service.remove(auth, 'membership-target')).rejects.toBeInstanceOf(
        ConflictException,
      );
    });
  });

  describe('setRoleDelegation (OR-B4-060 C2)', () => {
    it('lets the Owner turn it on for an active Admin, and audits it', async () => {
      db.membership.findFirst.mockResolvedValue(member({ role: 'ADMIN' }));
      db.membership.updateMany.mockResolvedValue({ count: 1 });
      await expect(service.setRoleDelegation(auth, 'membership-target', true)).resolves.toEqual({
        membershipId: 'membership-target',
        asignaRoles: true,
      });
      expect(db.membership.updateMany).toHaveBeenCalledWith({
        where: { id: 'membership-target', businessId: 'business-a', role: 'ADMIN' },
        data: { asignaRoles: true },
      });
      expect(db.auditLog.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ accion: 'EQUIPO_DELEGACION_ROLES' }),
      });
    });

    it('is only for the Owner', async () => {
      businessContext.resolveForAuthenticatedUser.mockResolvedValue(context('ADMIN'));
      db.membership.findFirst.mockResolvedValue(member({ role: 'ADMIN' }));
      await expect(
        service.setRoleDelegation(auth, 'membership-target', true),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('is only for an active Administrador', async () => {
      db.membership.findFirst.mockResolvedValue(member({ role: 'VENDEDOR' }));
      await expect(service.setRoleDelegation(auth, 'membership-target', true)).rejects.toThrow(
        'Solo un Administrador puede asignar roles',
      );
      db.membership.findFirst.mockResolvedValue(member({ role: 'ADMIN', status: 'SUSPENDED' }));
      await expect(
        service.setRoleDelegation(auth, 'membership-target', true),
      ).rejects.toBeInstanceOf(ConflictException);
    });
  });
});
