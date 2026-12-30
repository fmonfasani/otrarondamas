import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { OrdersService } from './orders.service';

/**
 * Matriz de procesos — M01 Pedidos (SPEC-ORD-001 §13 y §14): P-ORD-02 Responder el pedido,
 * P-ORD-03 Preparar y P-ORD-06 Aceptar un cambio, por OrdersService con Prisma de mentira.
 * La entrega (ENTREGADO, que crea la venta) y la cancelación con stock quedan para otra tanda.
 */

const BUSINESS = 'b-test-pedidos';
const EQUIPO = 'u-equipo';
const PEDIDO = 'pedido-1';

type Order = {
  id: string;
  estado: string;
  tipoEntrega: 'RETIRO' | 'ENVIO';
  clienteId: string | null;
  aceptadoAt: Date | null;
  listoAt: Date | null;
  salioAt: Date | null;
  entregadoAt: Date | null;
  PedidoItem: { productoId: string; cantidad: Prisma.Decimal; Producto: { nombre: string } }[];
};

function order(extra: Partial<Order> = {}): Order {
  return {
    id: PEDIDO,
    estado: 'RECIBIDO',
    tipoEntrega: 'RETIRO',
    clienteId: 'cli-1',
    aceptadoAt: null,
    listoAt: null,
    salioAt: null,
    entregadoAt: null,
    PedidoItem: [
      { productoId: 'prod-yerba', cantidad: new Prisma.Decimal(2), Producto: { nombre: 'Yerba' } },
    ],
    ...extra,
  };
}

function setup(
  opts: {
    order?: Order | null;
    stock?: number;
    reservedByOthers?: number;
    claimed?: number;
    txError?: unknown;
  } = {},
) {
  let current = opts.order === undefined ? order() : opts.order;
  const tx = {
    pedido: {
      findUnique: jest.fn(async () => current),
      updateMany: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const count = opts.claimed ?? 1;
        if (count === 1 && current) current = { ...current, ...(data as Partial<Order>) };
        return { count };
      }),
      findUniqueOrThrow: jest.fn(async () => current),
    },
    lote: {
      findMany: jest.fn(async () => [
        { productoId: 'prod-yerba', cantidad: new Prisma.Decimal(opts.stock ?? 10) },
      ]),
    },
    pedidoItem: {
      findMany: jest.fn(async () =>
        opts.reservedByOthers
          ? [{ productoId: 'prod-yerba', cantidad: new Prisma.Decimal(opts.reservedByOthers) }]
          : [],
      ),
    },
    auditLog: { create: jest.fn(async () => ({})) },
  };
  const db = {
    $transaction: jest.fn(async (cb: (t: typeof tx) => unknown) => {
      if (opts.txError) throw opts.txError;
      return cb(tx);
    }),
  };
  const events = { changed: jest.fn() };
  const refunds = { enqueueForOrderInTransaction: jest.fn(async () => undefined) };
  const service = new OrdersService(
    { forCompany: () => db } as never,
    {} as never,
    events as never,
    refunds as never,
  );
  return { service, tx, events, refunds };
}

describe('M01 Pedidos — P-ORD-02 Responder el pedido (aceptar)', () => {
  it('[UC-ORD-02.V0] acepta con 20 minutos: reserva el stock, marca la hora y avisa al tablero', async () => {
    const { service, tx, events } = setup();
    const antes = Date.now();
    const moved = await service.updateStatus(
      PEDIDO,
      BUSINESS,
      { estado: 'CONFIRMADO', minutosPreparacion: 20 } as never,
      EQUIPO,
    );
    expect(moved).toMatchObject({
      estado: 'CONFIRMADO',
      usuarioId: EQUIPO,
      aceptadoAt: expect.any(Date),
    });
    const listo = (moved as unknown as { listoEstimado: Date }).listoEstimado.getTime();
    expect(listo).toBeGreaterThanOrEqual(antes + 20 * 60_000);
    expect(tx.lote.findMany).toHaveBeenCalled();
    expect(tx.pedidoItem.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ pedidoId: { not: PEDIDO } }) }),
    );
    expect(tx.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ accion: 'PEDIDO_ESTADO' }) }),
    );
    expect(events.changed).toHaveBeenCalledWith(BUSINESS, PEDIDO, 'cli-1');
  });

  it('[UC-ORD-02.V1] sin stock libre (lo reservan otros pedidos) → 400 con lo disponible', async () => {
    const { service, tx } = setup({ stock: 5, reservedByOthers: 4 });
    await expect(
      service.updateStatus(PEDIDO, BUSINESS, { estado: 'CONFIRMADO' } as never, EQUIPO),
    ).rejects.toThrow('Stock insuficiente para «Yerba»: disponible 1, pedido 2.');
    expect(tx.auditLog.create).not.toHaveBeenCalled();
  });

  it('[UC-ORD-02.V2] otro usuario lo movió antes → 400 «ya fue gestionado»', async () => {
    const { service } = setup({ claimed: 0 });
    await expect(
      service.updateStatus(PEDIDO, BUSINESS, { estado: 'CONFIRMADO' } as never, EQUIPO),
    ).rejects.toThrow('El pedido ya fue gestionado por otro usuario.');
  });

  it('[UC-ORD-02.V3] minutos de preparación en otro paso → 400, sin abrir la transacción', async () => {
    const { service, tx } = setup({ order: order({ estado: 'CONFIRMADO' }) });
    await expect(
      service.updateStatus(
        PEDIDO,
        BUSINESS,
        { estado: 'LISTO', minutosPreparacion: 10 } as never,
        EQUIPO,
      ),
    ).rejects.toThrow('El tiempo de preparación se elige al aceptar el pedido.');
    expect(tx.pedido.findUnique).not.toHaveBeenCalled();
  });

  it('[UC-ORD-02.X04] pedido de otro negocio o inexistente → 404', async () => {
    const { service } = setup({ order: null });
    await expect(
      service.updateStatus(PEDIDO, BUSINESS, { estado: 'CONFIRMADO' } as never, EQUIPO),
    ).rejects.toThrow(NotFoundException);
  });

  it('[UC-ORD-02.X06] carrera serializable (P2034) → 400 «Actualizá y probá de nuevo»', async () => {
    const conflict = new Prisma.PrismaClientKnownRequestError('serialization failure', {
      code: 'P2034',
      clientVersion: 'test',
    });
    const { service } = setup({ txError: conflict });
    await expect(
      service.updateStatus(PEDIDO, BUSINESS, { estado: 'CONFIRMADO' } as never, EQUIPO),
    ).rejects.toThrow(/Actualizá y probá de nuevo/);
  });
});

describe('M01 Pedidos — P-ORD-02 Responder el pedido (rechazar y pedir un cambio)', () => {
  it('[UC-ORD-03.V0] rechaza con motivo y encola el reembolso en la misma transacción', async () => {
    const { service, refunds } = setup();
    await expect(
      service.reject(PEDIDO, BUSINESS, EQUIPO, 'No tenemos yerba'),
    ).resolves.toMatchObject({ estado: 'RECHAZADO' });
    expect(refunds.enqueueForOrderInTransaction).toHaveBeenCalledWith(
      expect.anything(),
      BUSINESS,
      PEDIDO,
      'No tenemos yerba',
    );
  });

  it('[UC-ORD-03.V1] ya no está en RECIBIDO → 409, sin reembolso', async () => {
    const { service, refunds } = setup({ order: order({ estado: 'CONFIRMADO' }) });
    await expect(service.reject(PEDIDO, BUSINESS, EQUIPO)).rejects.toThrow(ConflictException);
    expect(refunds.enqueueForOrderInTransaction).not.toHaveBeenCalled();
  });

  it('[UC-ORD-04.V0] pide un cambio: el cliente tiene 24 horas para responder', async () => {
    const { service } = setup();
    const moved = (await service.requestChange(
      PEDIDO,
      BUSINESS,
      EQUIPO,
      'No hay Fernet, ¿va Branca?',
    )) as unknown as {
      estado: string;
      aceptarAntes: Date;
      motivoModificacion: string;
    };
    expect(moved.estado).toBe('REQUIERE_MODIFICACION');
    expect(moved.motivoModificacion).toBe('No hay Fernet, ¿va Branca?');
    expect(moved.aceptarAntes.getTime() - Date.now()).toBeGreaterThan(23.9 * 3_600_000);
  });

  it('[UC-ORD-04.V1] ya aceptado → 409 «Solo se puede pedir un cambio o rechazar…»', async () => {
    const { service } = setup({ order: order({ estado: 'CONFIRMADO' }) });
    await expect(service.requestChange(PEDIDO, BUSINESS, EQUIPO, 'x')).rejects.toThrow(
      'Solo se puede pedir un cambio o rechazar un pedido antes de aceptarlo.',
    );
  });

  it('[UC-ORD-04.X06] otro lo movió mientras tanto → 409 «cambió de estado recién»', async () => {
    const { service } = setup({ claimed: 0 });
    await expect(service.requestChange(PEDIDO, BUSINESS, EQUIPO, 'x')).rejects.toThrow(
      /cambió de estado recién/,
    );
  });
});

describe('M01 Pedidos — P-ORD-06 Aceptar un cambio', () => {
  it('[UC-ORD-11.V0] el cliente acepta: vuelve a RECIBIDO con 3 minutos nuevos', async () => {
    const { service } = setup({ order: order({ estado: 'REQUIERE_MODIFICACION' }) });
    const moved = (await service.acceptChange(PEDIDO, BUSINESS)) as unknown as {
      estado: string;
      aceptarAntes: Date;
    };
    expect(moved.estado).toBe('RECIBIDO');
    const left = moved.aceptarAntes.getTime() - Date.now();
    expect(left).toBeGreaterThan(2.9 * 60_000);
    expect(left).toBeLessThanOrEqual(3 * 60_000);
  });

  it('[UC-ORD-11.V1] ya no espera respuesta → 409', async () => {
    const { service } = setup({ order: order({ estado: 'RECIBIDO' }) });
    await expect(service.acceptChange(PEDIDO, BUSINESS)).rejects.toThrow(
      'El pedido ya no está esperando tu respuesta.',
    );
  });
});

describe('M01 Pedidos — P-ORD-03 Preparar y despachar', () => {
  it('[UC-ORD-06.V0] CONFIRMADO → LISTO marca la hora y no mueve stock', async () => {
    const { service, tx } = setup({ order: order({ estado: 'CONFIRMADO' }) });
    await expect(
      service.updateStatus(PEDIDO, BUSINESS, { estado: 'LISTO' } as never, EQUIPO),
    ).resolves.toMatchObject({
      estado: 'LISTO',
      listoAt: expect.any(Date),
    });
    expect(tx.lote.findMany).not.toHaveBeenCalled();
  });

  it.each([
    ['RECIBIDO', 'LISTO'],
    ['ENTREGADO', 'CONFIRMADO'],
    ['RECHAZADO', 'CONFIRMADO'],
    ['EN_CAMINO', 'LISTO'],
  ])('[UC-ORD-06.V1] paso inválido %s → %s: 400 con el estado actual', async (from, to) => {
    const { service } = setup({ order: order({ estado: from }) });
    const error = await service
      .updateStatus(PEDIDO, BUSINESS, { estado: to } as never, EQUIPO)
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(BadRequestException);
    expect((error as Error).message).toBe(
      `El pedido está en estado ${from}, no se puede pasar a ${to} desde ahí.`,
    );
  });

  it.each(['EN_CAMINO', 'ENTREGADO'])(
    '[UC-ORD-07.V1] en un envío el equipo no hace el paso del repartidor (%s) → 400',
    async (to) => {
      const { service } = setup({ order: order({ estado: 'LISTO', tipoEntrega: 'ENVIO' }) });
      await expect(
        service.updateStatus(PEDIDO, BUSINESS, { estado: to } as never, EQUIPO),
      ).rejects.toThrow(/asignale un repartidor/);
    },
  );
});
