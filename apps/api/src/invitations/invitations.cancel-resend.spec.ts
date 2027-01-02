import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { InvitationsService } from './invitations.service';

describe('InvitationsService — cancel and resend (OR-B4-060)', () => {
  const prisma = {
    invitacion: { findFirst: jest.fn(), updateMany: jest.fn(), count: jest.fn() },
    // D-PLT-03: the Owner alone; a new Business is in Negocio (2 people).
    membership: { count: jest.fn() },
    usuario: { findUnique: jest.fn() },
    empresa: { findUnique: jest.fn().mockResolvedValue({ nombre: 'La Huerta' }) },
    auditLog: { create: jest.fn().mockResolvedValue({}) },
  };
  const email = { send: jest.fn().mockResolvedValue(true) };
  let service: InvitationsService;
  const future = () => new Date(Date.now() + 86_400_000);
  const pending = (over: Record<string, unknown> = {}) => ({
    id: 'inv-1',
    businessId: 'business-a',
    email: 'nueva@x.test',
    rol: 'VENDEDOR',
    token: 'old-token',
    usadaEn: null,
    expiraEn: future(),
    ...over,
  });

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.membership.count.mockResolvedValue(1);
    prisma.invitacion.count.mockResolvedValue(0);
    service = new InvitationsService(prisma as never, email as never, {} as never, {} as never);
  });

  it('cancels a pending invitation by expiring it now, and audits it', async () => {
    prisma.invitacion.findFirst.mockResolvedValue(pending());
    prisma.invitacion.updateMany.mockResolvedValue({ count: 1 });
    await expect(service.cancel('business-a', 'actor', 'inv-1')).resolves.toEqual({
      id: 'inv-1',
      anulada: true,
    });
    expect(prisma.invitacion.findFirst).toHaveBeenCalledWith({
      where: { id: 'inv-1', businessId: 'business-a', mayorista: false },
      include: { RolNegocio: { select: { nombre: true } } },
    });
    expect(prisma.invitacion.updateMany).toHaveBeenCalledWith({
      where: { id: 'inv-1', businessId: 'business-a', usadaEn: null },
      data: { expiraEn: expect.any(Date) },
    });
    expect(prisma.auditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ accion: 'EQUIPO_INVITACION_ANULADA' }),
    });
  });

  it('does not find an invitation of another Business', async () => {
    prisma.invitacion.findFirst.mockResolvedValue(null);
    await expect(service.cancel('business-a', 'actor', 'inv-x')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('refuses cancelling a used invitation', async () => {
    prisma.invitacion.findFirst.mockResolvedValue(pending({ usadaEn: new Date() }));
    await expect(service.cancel('business-a', 'actor', 'inv-1')).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('refuses cancelling an invitation that already expired', async () => {
    prisma.invitacion.findFirst.mockResolvedValue(pending({ expiraEn: new Date(0) }));
    await expect(service.cancel('business-a', 'actor', 'inv-1')).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('resends with a new token and 7 more days, and never audits the token', async () => {
    prisma.invitacion.findFirst.mockResolvedValue(pending({ expiraEn: new Date(0) }));
    prisma.usuario.findUnique.mockResolvedValue(null);
    prisma.invitacion.updateMany.mockResolvedValue({ count: 1 });
    const result = await service.resend('business-a', 'actor', 'inv-1');

    const update = prisma.invitacion.updateMany.mock.calls[0][0];
    expect(update.data.token).toMatch(/^[0-9a-f]{64}$/);
    expect(update.data.token).not.toBe('old-token');
    expect(update.data.expiraEn.getTime()).toBeGreaterThan(Date.now() + 6 * 86_400_000);
    expect(result.linkActivacion).toContain(`token=${update.data.token}`);
    expect(email.send).toHaveBeenCalledWith('nueva@x.test', expect.any(String), expect.any(String));
    const audit = JSON.stringify(prisma.auditLog.create.mock.calls[0][0]);
    expect(audit).toContain('EQUIPO_INVITACION_REENVIADA');
    expect(audit).not.toContain(update.data.token);
  });

  it('refuses resending when that email already has an account', async () => {
    prisma.invitacion.findFirst.mockResolvedValue(pending());
    prisma.usuario.findUnique.mockResolvedValue({ id: 'u' });
    await expect(service.resend('business-a', 'actor', 'inv-1')).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(prisma.invitacion.updateMany).not.toHaveBeenCalled();
  });

  it('refuses resending when the team already fills the plan (D-PLT-03)', async () => {
    prisma.invitacion.findFirst.mockResolvedValue(pending({ expiraEn: new Date(0) }));
    prisma.usuario.findUnique.mockResolvedValue(null);
    prisma.invitacion.count.mockResolvedValue(1);
    await expect(service.resend('business-a', 'actor', 'inv-1')).rejects.toThrow(
      new ConflictException(
        'Tu plan Negocio incluye hasta 2 personas en el equipo. Para sumar más, pedí un cambio de plan desde Pedidos a Wapsell.',
      ),
    );
    expect(prisma.invitacion.count.mock.calls[0][0].where.id).toEqual({ not: 'inv-1' });
    expect(prisma.invitacion.updateMany).not.toHaveBeenCalled();
  });
});
