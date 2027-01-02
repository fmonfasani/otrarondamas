import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { ROLE_PERMISSIONS } from '../authorization/canonical-permissions';
import { TeamManagementService } from './team-management.service';
import { TeamProfilesService } from './team-profiles.service';

describe('TeamProfilesService (OR-B4-088 D-PRO-03)', () => {
  const db = {
    empresa: { findUnique: jest.fn().mockResolvedValue({ plan: 'CADENA' }) },
    membership: { findFirst: jest.fn(), updateMany: jest.fn() },
    membershipPerfil: { updateMany: jest.fn(), create: jest.fn() },
    rolNegocio: { findFirst: jest.fn() },
    usuario: { updateMany: jest.fn() },
    userEmpresa: { updateMany: jest.fn() },
    auditLog: { create: jest.fn().mockResolvedValue({}) },
    $transaction: jest.fn((fn: (tx: unknown) => unknown) => fn(db)),
  };
  const factory = { forCompany: jest.fn(() => db) };
  const businessContext = { resolveForAuthenticatedUser: jest.fn() };
  const auth = { id: 'legacy-actor', type: 'usuario' } as never;
  const as = (role: string, storedPermissions: string[] | null = null) =>
    businessContext.resolveForAuthenticatedUser.mockResolvedValue({
      businessId: 'business-a',
      membershipId: 'membership-actor',
      userId: 'user-actor',
      role,
      storedPermissions,
    });
  const rol = (codigo: string, permisos: string[] = [], over = {}) => ({
    id: `id-${codigo}`,
    codigo,
    nombre: codigo.toLowerCase(),
    descripcion: null,
    base: 'VENDEDOR',
    plantilla: false,
    fijo: false,
    activo: true,
    Permisos: permisos.map((permiso) => ({ permiso })),
    ...over,
  });
  const held = (r: ReturnType<typeof rol>, hasta: Date | null = null) => ({
    id: `held-${r.codigo}`,
    rolId: r.id,
    hasta,
    Rol: r,
  });
  const member = (over: Record<string, unknown> = {}) => ({
    id: 'membership-target',
    userId: 'user-target',
    role: 'VENDEDOR',
    rolNegocioId: null,
    RolNegocio: null,
    Perfiles: [],
    status: 'ACTIVE',
    asignaRoles: false,
    User: { nombre: 'Martina', email: 'm@x.test', usuarioId: 'legacy-target' },
    ...over,
  });
  let team: TeamManagementService;
  let service: TeamProfilesService;

  beforeEach(() => {
    jest.clearAllMocks();
    team = new TeamManagementService(factory as never, businessContext as never);
    service = new TeamProfilesService(factory as never, team);
    as('OWNER');
    db.membership.findFirst.mockResolvedValue(member());
    db.membership.updateMany.mockResolvedValue({ count: 1 });
    db.membershipPerfil.updateMany.mockResolvedValue({ count: 1 });
    db.membershipPerfil.create.mockResolvedValue({ id: 'new' });
  });

  const add = (dto: object) => service.add(auth, 'membership-target', dto);

  describe('add', () => {
    it('adds a stored profile, for the Membership and the legacy account, and audits it', async () => {
      db.rolNegocio.findFirst.mockResolvedValue(rol('REPORTES', ['REPORTS_VIEW']));
      await expect(add({ rolNegocioId: 'id-REPORTES' })).resolves.toMatchObject({ id: 'new' });
      expect(db.membershipPerfil.create).toHaveBeenCalledWith({
        data: {
          businessId: 'business-a',
          membershipId: 'membership-target',
          usuarioId: 'legacy-target',
          rolId: 'id-REPORTES',
          hasta: null,
          motivo: null,
          asignadoPorId: 'legacy-actor',
        },
      });
      expect(db.auditLog.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ accion: 'EQUIPO_PERFIL_SUMADO' }),
      });
    });

    it('asks the reason of a risky sum, and keeps it', async () => {
      db.rolNegocio.findFirst.mockResolvedValue(rol('GESTOR_DE_STOCK', [], { fijo: false }));
      const asked = await add({ rol: 'GESTOR_DE_STOCK' }).catch((e) => e);
      expect(asked).toBeInstanceOf(ConflictException);
      expect(asked.getResponse()).toMatchObject({
        code: 'COMBINACION_RIESGOSA',
        riesgos: [{ id: 'SOD-03' }],
      });
      expect(db.membershipPerfil.create).not.toHaveBeenCalled();
      await add({ rol: 'GESTOR_DE_STOCK', motivo: '  somos dos  ' });
      expect(db.membershipPerfil.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ motivo: 'somos dos' }),
      });
    });

    it('sees the risk made with a profile added a moment before', async () => {
      db.rolNegocio.findFirst.mockResolvedValue(rol('AJUSTES', ['CASH_ADJUST']));
      const before = member({ role: 'REPARTIDOR' });
      const meanwhile = member({
        role: 'REPARTIDOR',
        Perfiles: [held(rol('CIERRES', ['CASH_CLOSE']))],
      });
      db.membership.findFirst
        .mockResolvedValueOnce(before)
        .mockResolvedValueOnce({ asignaRoles: false })
        .mockResolvedValueOnce(meanwhile);
      await expect(add({ rolNegocioId: 'id-AJUSTES' })).rejects.toBeInstanceOf(ConflictException);
    });

    it('with an end date: the whole last day, only from the Owner, never a past one', async () => {
      db.rolNegocio.findFirst.mockResolvedValue(rol('REPORTES', ['CATALOG_VIEW']));
      await add({ rolNegocioId: 'id-REPORTES', hasta: '2099-01-31' });
      expect(db.membershipPerfil.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ hasta: new Date('2099-02-01T02:59:59.999Z') }),
      });
      await expect(
        add({ rolNegocioId: 'id-REPORTES', hasta: '2020-01-31' }),
      ).rejects.toBeInstanceOf(BadRequestException);
      as('ADMIN');
      await expect(
        add({ rolNegocioId: 'id-REPORTES', hasta: '2099-01-31' }),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('never to yourself, to an Owner, nor to an Administrador', async () => {
      db.membership.findFirst.mockResolvedValue(member({ id: 'membership-actor' }));
      await expect(add({ rol: 'REPARTIDOR' })).rejects.toBeInstanceOf(ConflictException);
      for (const role of ['OWNER', 'ADMIN']) {
        db.membership.findFirst.mockResolvedValue(member({ role }));
        await expect(add({ rol: 'REPARTIDOR' })).rejects.toBeInstanceOf(BadRequestException);
      }
      db.membership.findFirst.mockResolvedValue(member());
      await expect(add({ rol: 'ADMIN' })).rejects.toBeInstanceOf(BadRequestException);
    });

    it('not one they already have, as main role or added', async () => {
      db.rolNegocio.findFirst.mockResolvedValue(rol('VENDEDOR'));
      await expect(add({ rol: 'VENDEDOR' })).rejects.toBeInstanceOf(ConflictException);
      const reports = rol('REPORTES', ['REPORTS_VIEW']);
      db.rolNegocio.findFirst.mockResolvedValue(reports);
      db.membership.findFirst.mockResolvedValue(member({ Perfiles: [held(reports)] }));
      await expect(add({ rolNegocioId: reports.id })).rejects.toBeInstanceOf(ConflictException);
      // An expired one is closed and given again.
      db.membership.findFirst.mockResolvedValue(
        member({ Perfiles: [held(reports, new Date('2020-01-01'))] }),
      );
      await add({ rolNegocioId: reports.id });
      expect(db.membershipPerfil.updateMany).toHaveBeenCalled();
      expect(db.membershipPerfil.create).toHaveBeenCalledTimes(1);
    });

    it('an Administrador: only once allowed, never beyond their own, never a risky sum', async () => {
      as('ADMIN');
      await expect(add({ rol: 'REPARTIDOR' })).rejects.toBeInstanceOf(ForbiddenException);
      const allowed = member({ asignaRoles: true });
      db.membership.findFirst.mockResolvedValue(allowed);
      db.rolNegocio.findFirst.mockResolvedValue(rol('COBROS', ['PAYMENTS_CONFIGURE']));
      await expect(add({ rolNegocioId: 'id-COBROS' })).rejects.toBeInstanceOf(ForbiddenException);
      db.rolNegocio.findFirst.mockResolvedValue(rol('GESTOR_DE_STOCK'));
      await expect(add({ rol: 'GESTOR_DE_STOCK', motivo: 'porque sí' })).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      db.rolNegocio.findFirst.mockResolvedValue(rol('REPARTIDOR'));
      await expect(add({ rol: 'REPARTIDOR' })).resolves.toMatchObject({ id: 'new' });
    });

    it('not to someone without active access, nor if they changed meanwhile', async () => {
      db.rolNegocio.findFirst.mockResolvedValue(rol('REPARTIDOR'));
      db.membership.updateMany.mockResolvedValue({ count: 0 });
      await expect(add({ rol: 'REPARTIDOR' })).rejects.toBeInstanceOf(ConflictException);
      expect(db.membershipPerfil.create).not.toHaveBeenCalled();
    });

    it('refuses without USERS_MANAGE', async () => {
      as('VENDEDOR');
      await expect(add({ rol: 'REPARTIDOR' })).rejects.toBeInstanceOf(ForbiddenException);
    });
  });

  describe('remove', () => {
    const boss = rol('JEFE', ['USERS_MANAGE']);
    const reports = rol('REPORTES', ['REPORTS_VIEW']);

    it('ends it at once and audits it; one of somebody else is not found', async () => {
      db.membership.findFirst.mockResolvedValue(member({ Perfiles: [held(reports)] }));
      await service.remove(auth, 'membership-target', 'held-REPORTES');
      expect(db.membershipPerfil.updateMany).toHaveBeenCalledWith({
        where: {
          id: 'held-REPORTES',
          membershipId: 'membership-target',
          businessId: 'business-a',
          bajaAt: null,
        },
        data: { bajaAt: expect.any(Date) },
      });
      expect(db.auditLog.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ accion: 'EQUIPO_PERFIL_QUITADO' }),
      });
      await expect(service.remove(auth, 'membership-target', 'held-OTRO')).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });

    it('an Administrador does not take one from whoever manages the team, nor without permission', async () => {
      as('ADMIN');
      db.membership.findFirst.mockResolvedValue(member({ Perfiles: [held(boss)] }));
      await expect(service.remove(auth, 'membership-target', 'held-JEFE')).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      db.membership.findFirst.mockResolvedValue(member({ Perfiles: [held(reports)] }));
      await expect(
        service.remove(auth, 'membership-target', 'held-REPORTES'),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });
  });

  describe('changing the main role', () => {
    const change = (dto: object) => team.changeRole(auth, 'membership-target', dto);
    const stock = rol('GESTOR_DE_STOCK');

    it('Administrador ends every added profile', async () => {
      db.membership.findFirst.mockResolvedValue(member({ Perfiles: [held(stock)] }));
      await change({ rol: 'ADMIN' });
      expect(db.membershipPerfil.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ id: { in: ['held-GESTOR_DE_STOCK'] } }),
        }),
      );
    });

    it('the one that becomes the main role ends; the others stay', async () => {
      const courier = rol('REPARTIDOR');
      db.membership.findFirst.mockResolvedValue(member({ Perfiles: [held(stock), held(courier)] }));
      await change({ rol: 'GESTOR_DE_STOCK' });
      expect(db.membershipPerfil.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ id: { in: ['held-GESTOR_DE_STOCK'] } }),
        }),
      );
    });

    it('a new risky sum with what they keep asks the reason', async () => {
      db.membership.findFirst.mockResolvedValue(
        member({ role: 'REPARTIDOR', Perfiles: [held(rol('AJUSTES', ['CASH_ADJUST']))] }),
      );
      expect(ROLE_PERMISSIONS.VENDEDOR).toContain('CASH_CLOSE');
      await expect(change({ rol: 'VENDEDOR' })).rejects.toBeInstanceOf(ConflictException);
      await expect(change({ rol: 'VENDEDOR', motivo: 'somos dos' })).resolves.toBeTruthy();
    });
  });
});
