import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { CashRegisterService } from './cash-register.service';

/**
 * Matriz de procesos — M07 Caja (SPEC-CASH-001 §13 y §14). Cada título lleva la variante que
 * prueba ([UC-CASH-01.V1]); las que no están en §14 llevan solo el caso ([UC-CASH-08])
 * y nombran su regla. Sin base: Prisma es un
 * doble que solo responde lo que cada variante necesita.
 */

const BUSINESS = 'b-test-caja';
const CAJERA = 'u-cajera';
const ENTRANTE = 'u-entrante';

type State = {
  caja: { id: string; businessId: string; estado: string; umbralDiferencia: number } | null;
  opening: { id: string; montoInicial: number } | null;
  lastClosing?: { montoFinal: number } | null;
  lastCount?: Record<string, unknown> | null;
  stored?: Record<string, unknown> | null;
  users?: Record<string, { id: string; nombre: string; rol?: string; pinCajaHash?: string | null }>;
  others?: { rol: string }[];
};

function setup(partial: Partial<State> = {}) {
  const state: State = {
    caja: { id: 'caja-1', businessId: BUSINESS, estado: 'ABIERTA', umbralDiferencia: 5000 },
    opening: { id: 'ap-1', montoInicial: 1000 },
    lastClosing: null,
    lastCount: null,
    stored: null,
    users: {},
    others: [],
    ...partial,
  };
  const tx = {
    $queryRaw: jest.fn().mockResolvedValue([]),
    caja: {
      findUnique: jest.fn(async () => state.caja),
      update: jest.fn(async ({ data }: { data: object }) => ({ ...state.caja, ...data })),
    },
    aperturaCaja: {
      findFirst: jest.fn(async () => state.opening),
      create: jest.fn(async ({ data }: { data: object }) => ({ id: 'ap-nueva', ...data })),
      update: jest.fn(async () => ({})),
    },
    cierreCaja: {
      findFirst: jest.fn(async () => state.lastClosing ?? null),
      create: jest.fn(async ({ data }: { data: object }) => ({ id: 'cierre-1', ...data })),
    },
    movimientoCaja: {
      findFirst: jest.fn(async () => state.stored ?? null),
      create: jest.fn(async ({ data }: { data: object }) => ({ id: 'mov-1', ...data })),
    },
    arqueoCaja: { findFirst: jest.fn(async () => state.lastCount ?? null) },
    usuario: {
      findUnique: jest.fn(
        async ({ where }: { where: { id: string } }) => state.users?.[where.id] ?? null,
      ),
      findMany: jest.fn(async () => state.others ?? []),
    },
    auditLog: { create: jest.fn(async () => ({})) },
  };
  const db = { ...tx, $transaction: jest.fn((cb: (t: typeof tx) => unknown) => cb(tx)) };
  const service = new CashRegisterService({ forCompany: () => db } as never, {} as never);
  return { service, tx, state };
}

describe('M07 Caja — CASH-P01 Apertura de sesión', () => {
  it('[UC-CASH-01.V0] abre la caja, la deja ABIERTA y lo audita', async () => {
    const { service, tx } = setup({
      opening: null,
      caja: { id: 'caja-1', businessId: BUSINESS, estado: 'CERRADA', umbralDiferencia: 5000 },
    });
    const opening = await service.open({ montoInicial: 1500 }, BUSINESS, CAJERA);
    expect(opening).toMatchObject({
      businessId: BUSINESS,
      cajaId: 'caja-1',
      usuarioId: CAJERA,
      montoInicial: 1500,
    });
    expect(tx.caja.update).toHaveBeenCalledWith({
      where: { id: 'caja-1' },
      data: { estado: 'ABIERTA' },
    });
    expect(tx.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ accion: 'CAJA_ABIERTA' }) }),
    );
  });

  it('[UC-CASH-01.V0] abre con $0 (D-CASH-06; el SPEC todavía dice «> 0»)', async () => {
    const { service } = setup({ opening: null });
    await expect(service.open({ montoInicial: 0 }, BUSINESS, CAJERA)).resolves.toMatchObject({
      montoInicial: 0,
    });
  });

  it('[UC-CASH-01.V1] ya hay una apertura vigente → 409', async () => {
    const { service, tx } = setup();
    await expect(service.open({ montoInicial: 100 }, BUSINESS, CAJERA)).rejects.toThrow(
      ConflictException,
    );
    expect(tx.aperturaCaja.create).not.toHaveBeenCalled();
  });

  it('[UC-CASH-01.V2] el negocio no tiene caja → 404', async () => {
    const { service } = setup({ caja: null, opening: null });
    await expect(service.open({ montoInicial: 100 }, BUSINESS, CAJERA)).rejects.toThrow(
      NotFoundException,
    );
  });

  it('[UC-CASH-01] BR-CASH-043 (fuera de §14): otro monto que el último cierre pide motivo y lo guarda', async () => {
    const { service } = setup({ opening: null, lastClosing: { montoFinal: 2000 } });
    await expect(service.open({ montoInicial: 1500 }, BUSINESS, CAJERA)).rejects.toThrow(
      /motivo es obligatorio/,
    );
    await expect(
      service.open(
        { montoInicial: 1500, motivoMontoInicial: 'Llevé 500 al banco' },
        BUSINESS,
        CAJERA,
      ),
    ).resolves.toMatchObject({ motivoMontoInicial: 'Llevé 500 al banco' });
  });
});

describe('M07 Caja — CASH-P02 Movimiento manual', () => {
  it('[UC-CASH-02.V0] registra un ingreso en la sesión abierta y lo audita', async () => {
    const { service, tx } = setup();
    const mov = await service.registerMovement({ tipo: 'Ingreso', monto: 300 }, BUSINESS, CAJERA);
    expect(mov).toMatchObject({
      cajaId: 'caja-1',
      aperturaCajaId: 'ap-1',
      tipo: 'Ingreso',
      monto: 300,
      idempotencyKey: null,
    });
    expect(tx.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ accion: 'CAJA_MOVIMIENTO' }) }),
    );
  });

  it('[UC-CASH-02.V1] sin apertura vigente → 400', async () => {
    const { service, tx } = setup({ opening: null });
    await expect(
      service.registerMovement({ tipo: 'Ingreso', monto: 300 }, BUSINESS, CAJERA),
    ).rejects.toThrow(/No hay una apertura de caja vigente/);
    expect(tx.movimientoCaja.create).not.toHaveBeenCalled();
  });

  it('[UC-CASH-02.V2] caja en arqueo → 400', async () => {
    const { service } = setup({
      caja: { id: 'caja-1', businessId: BUSINESS, estado: 'EN_ARQUEO', umbralDiferencia: 5000 },
    });
    await expect(
      service.registerMovement({ tipo: 'Ingreso', monto: 300 }, BUSINESS, CAJERA),
    ).rejects.toThrow(/La caja no está abierta/);
  });

  it.each(['Gasto', 'Egreso', 'Retiro'] as const)(
    '[UC-CASH-02] VAL-CASH-05 (fuera de §14): %s sin descripción (o de menos de 3 letras) → 400',
    async (tipo) => {
      const { service } = setup();
      await expect(service.registerMovement({ tipo, monto: 50 }, BUSINESS, CAJERA)).rejects.toThrow(
        BadRequestException,
      );
      await expect(
        service.registerMovement({ tipo, monto: 50, descripcion: ' ab ' }, BUSINESS, CAJERA),
      ).rejects.toThrow(/descripción es obligatoria/);
      await expect(
        service.registerMovement({ tipo, monto: 50, descripcion: '  Hielo  ' }, BUSINESS, CAJERA),
      ).resolves.toMatchObject({ descripcion: 'Hielo' });
    },
  );

  it('[UC-CASH-02.X05] la misma clave repetida devuelve el mismo movimiento, sin registrar otro', async () => {
    const stored = { id: 'mov-previo', tipo: 'Ingreso', monto: 300, descripcion: null };
    const { service, tx } = setup({ stored, opening: null });
    await expect(
      service.registerMovement(
        { tipo: 'Ingreso', monto: 300, idempotencyKey: 'clave-0001' },
        BUSINESS,
        CAJERA,
      ),
    ).resolves.toBe(stored);
    expect(tx.movimientoCaja.create).not.toHaveBeenCalled();
  });

  it('[UC-CASH-02.X05] EXC-CASH-13: la misma clave con otros datos → 409', async () => {
    const { service } = setup({
      stored: { id: 'mov-previo', tipo: 'Ingreso', monto: 300, descripcion: null },
    });
    await expect(
      service.registerMovement(
        { tipo: 'Ingreso', monto: 999, idempotencyKey: 'clave-0001' },
        BUSINESS,
        CAJERA,
      ),
    ).rejects.toThrow(ConflictException);
  });
});

describe('M07 Caja — CASH-P05 Arqueo y cambio de turno (validaciones previas)', () => {
  const base = { efectivoContado: 1000, pinEntrante: '1234' };

  it('[UC-CASH-05.V1] el entrante es el mismo que el saliente → 400', async () => {
    const { service } = setup();
    await expect(
      service.countCash({ ...base, usuarioEntranteId: CAJERA }, BUSINESS, CAJERA),
    ).rejects.toThrow(/debe ser distinto/);
  });

  it('[UC-CASH-05.V2] entrante inexistente o de otro negocio → 404', async () => {
    const { service } = setup({ users: {} });
    await expect(
      service.countCash({ ...base, usuarioEntranteId: ENTRANTE }, BUSINESS, CAJERA),
    ).rejects.toThrow(/Usuario entrante no encontrado/);
  });

  it('[UC-CASH-05] D-CASH-11 (fuera de §14): el detalle por billete tiene que sumar el efectivo contado', async () => {
    const { service } = setup();
    await expect(
      service.countCash(
        {
          ...base,
          usuarioEntranteId: ENTRANTE,
          detalleBilletes: [{ denominacion: 500, cantidad: 1 }],
        },
        BUSINESS,
        CAJERA,
      ),
    ).rejects.toThrow(/no suma el efectivo contado/);
  });

  it('[UC-CASH-05] D-CASH-22 (fuera de §14): un arqueo sin relevo no lleva entrante ni PIN', async () => {
    const { service } = setup();
    await expect(
      service.countCash(
        { ...base, sinRelevo: true, usuarioEntranteId: ENTRANTE },
        BUSINESS,
        CAJERA,
      ),
    ).rejects.toThrow(/sin relevo no lleva/);
    await expect(
      service.countCash(
        {
          efectivoContado: 1000,
          usuarioEntranteId: ENTRANTE,
          pinEntrante: '1234',
          motivoSinRelevo: 'Sola hoy',
        },
        BUSINESS,
        CAJERA,
      ),
    ).rejects.toThrow(/solo corresponde a un arqueo sin relevo/);
  });

  it('[UC-CASH-05] D-CASH-22 (fuera de §14): con otra persona que puede abrir la caja, no se arquea sin relevo', async () => {
    const { service } = setup({ others: [{ rol: 'VENDEDOR' }] });
    await expect(
      service.countCash({ efectivoContado: 1000, sinRelevo: true }, BUSINESS, CAJERA),
    ).rejects.toThrow(/Hay otra persona del equipo/);
  });
});

describe('M07 Caja — CASH-P07 Cierre de sesión', () => {
  const count = (extra: Record<string, unknown> = {}) => ({
    id: 'arq-1',
    efectivoContado: 1200,
    diferencia: 0,
    autorizacionId: null,
    rechazadoAt: null,
    sinRelevo: false,
    ...extra,
  });

  it('[UC-CASH-08.V0] con un arqueo válido cierra, la deja CERRADA y lo audita', async () => {
    const { service, tx } = setup({ lastCount: count() });
    const closing = await service.close(BUSINESS, CAJERA);
    expect(closing).toMatchObject({ aperturaCajaId: 'ap-1', montoFinal: 1200 });
    expect(tx.aperturaCaja.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'ap-1' }, data: { fechaCierre: expect.any(Date) } }),
    );
    expect(tx.caja.update).toHaveBeenCalledWith({
      where: { id: 'caja-1' },
      data: { estado: 'CERRADA' },
    });
    expect(tx.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ accion: 'CAJA_CERRADA' }) }),
    );
  });

  it('[UC-CASH-08.V1] sin arqueo previo del turno → 400', async () => {
    const { service, tx } = setup({ lastCount: null });
    await expect(service.close(BUSINESS, CAJERA)).rejects.toThrow(/sin un arqueo previo/);
    expect(tx.cierreCaja.create).not.toHaveBeenCalled();
  });

  it('[UC-CASH-08.V2] diferencia sobre el umbral sin autorizar → 400', async () => {
    const { service } = setup({ lastCount: count({ diferencia: -5000.01 }) });
    await expect(service.close(BUSINESS, CAJERA)).rejects.toThrow(/supera el umbral/);
  });

  it('[UC-CASH-08] una diferencia igual al umbral no pide autorización (D-CASH-02, «>» estricto)', async () => {
    const { service } = setup({ lastCount: count({ diferencia: 5000 }) });
    await expect(service.close(BUSINESS, CAJERA)).resolves.toMatchObject({ id: 'cierre-1' });
  });

  it('[UC-CASH-08] diferencia sobre el umbral autorizada, o arqueo sin relevo (D-CASH-22), cierra', async () => {
    await expect(
      setup({ lastCount: count({ diferencia: 9000, autorizacionId: 'aut-1' }) }).service.close(
        BUSINESS,
        CAJERA,
      ),
    ).resolves.toBeDefined();
    await expect(
      setup({ lastCount: count({ diferencia: 9000, sinRelevo: true }) }).service.close(
        BUSINESS,
        CAJERA,
      ),
    ).resolves.toBeDefined();
  });

  it('[UC-CASH-08] diferencia rechazada (fuera de §14): hay que volver a contar antes de cerrar', async () => {
    const { service } = setup({ lastCount: count({ diferencia: 9000, rechazadoAt: new Date() }) });
    await expect(service.close(BUSINESS, CAJERA)).rejects.toThrow(/volver a contar/);
  });

  it('[UC-CASH-08] sin apertura vigente (fuera de §14) → 400', async () => {
    const { service } = setup({ opening: null });
    await expect(service.close(BUSINESS, CAJERA)).rejects.toThrow(
      /No hay una apertura de caja vigente para cerrar/,
    );
  });
});
