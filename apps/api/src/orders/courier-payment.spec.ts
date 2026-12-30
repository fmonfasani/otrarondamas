import { ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { DeliveriesService } from './deliveries.service';

/** D-FUL-04 A — paying a courier in cash takes the money out of the open register. */
describe('DeliveriesService.pay', () => {
  function setup(estado: string | null, opening: { id: string } | null, settled = 2) {
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([]),
      caja: { findUnique: jest.fn().mockResolvedValue(estado ? { id: 'caja-1', estado } : null) },
      aperturaCaja: { findFirst: jest.fn().mockResolvedValue(opening) },
      pedido: {
        findMany: jest.fn().mockResolvedValue([
          { id: 'p-1', costoEnvio: new Prisma.Decimal(3500) },
          { id: 'p-2', costoEnvio: new Prisma.Decimal('1200.50') },
        ]),
        updateMany: jest.fn().mockResolvedValue({ count: settled }),
      },
      pagoRepartidor: { create: jest.fn().mockResolvedValue({ id: 'pago-1' }) },
      usuario: { findUnique: jest.fn().mockResolvedValue({ nombre: 'Martín Pereyra' }) },
      movimientoCaja: { create: jest.fn() },
      auditLog: { create: jest.fn() },
    };
    const db = { $transaction: (run: (client: typeof tx) => unknown) => run(tx) };
    const service = new DeliveriesService({ forCompany: () => db } as never, {} as never);
    return { tx, service };
  }

  it('leaves the open register as a PagoRepartidor movement', async () => {
    const { tx, service } = setup('ABIERTA', { id: 'apertura-1' });
    const paid = await service.pay('empresa-1', 'rep-1', 'dueño-1');
    expect(paid).toEqual({ id: 'pago-1', envios: 2, monto: '4700.50', deCaja: true });
    expect(tx.movimientoCaja.create).toHaveBeenCalledTimes(1);
    expect(tx.movimientoCaja.create).toHaveBeenCalledWith({
      data: {
        businessId: 'empresa-1',
        cajaId: 'caja-1',
        aperturaCajaId: 'apertura-1',
        usuarioId: 'dueño-1',
        tipo: 'PagoRepartidor',
        monto: new Prisma.Decimal('4700.50'),
        descripcion: 'Pago a Martín Pereyra, 2 envíos',
        referenciaId: 'pago-1',
      },
    });
  });

  it.each([
    ['there is no register', null, null],
    ['no shift is open', 'CERRADA', null],
    ['the cash was already counted', 'EN_ARQUEO', { id: 'apertura-1' }],
  ])('only keeps the payment when %s', async (_when, estado, opening) => {
    const { tx, service } = setup(estado, opening);
    expect(await service.pay('empresa-1', 'rep-1', 'dueño-1')).toMatchObject({ deCaja: false });
    expect(tx.pagoRepartidor.create).toHaveBeenCalledTimes(1);
    expect(tx.movimientoCaja.create).not.toHaveBeenCalled();
  });

  it('does not touch the register when it was paid another way', async () => {
    const { tx, service } = setup('ABIERTA', { id: 'apertura-1' });
    const paid = await service.pay('empresa-1', 'rep-1', 'dueño-1', false);
    expect(paid).toMatchObject({ deCaja: false, monto: '4700.50' });
    expect(tx.$queryRaw).not.toHaveBeenCalled();
    expect(tx.movimientoCaja.create).not.toHaveBeenCalled();
  });

  it('takes no cash when another payment settled those deliveries first', async () => {
    const { tx, service } = setup('ABIERTA', { id: 'apertura-1' }, 1);
    await expect(service.pay('empresa-1', 'rep-1', 'dueño-1')).rejects.toThrow(ConflictException);
    expect(tx.movimientoCaja.create).not.toHaveBeenCalled();
  });
});
