import { NotFoundException } from '@nestjs/common';
import { PlatformUsageService, windowOf } from './platform-usage.service';

/** PLAN-PLT-USO-002 — the usage map's numbers, from audit and table rows. */
describe('PlatformUsageService', () => {
  const now = new Date('2026-12-29T15:00:00Z');
  const b1 = {
    id: 'b1',
    nombre: 'Almacén Uno',
    slug: 'uno',
    plan: 'NEGOCIO',
    configuracion: {},
    iaHabilitada: false,
    cuitEstado: null,
  };
  const b2 = {
    id: 'b2',
    nombre: 'Kiosco Dos',
    slug: 'dos',
    plan: 'CADENA',
    configuracion: { mercadoPago: { userId: 99 } },
    iaHabilitada: true,
    cuitEstado: 'VALIDADO',
  };

  type Row = { b: string; d: string; n: number; p: string[] | null; a?: string };

  /** Text of a tagged-template query, with its raw fragments (table names) inlined. */
  function textOf(strings: TemplateStringsArray, values: unknown[]) {
    const raw = values.map((v) => {
      const sql = v as { strings?: string[] } | null;
      return Array.isArray(sql?.strings) ? sql!.strings!.join('') : '';
    });
    return strings.join(' ') + raw.join(' ');
  }

  function service(rows: { audit?: Row[]; tables?: Record<string, Row[]> }, businesses = [b1, b2]) {
    const prisma = {
      empresa: {
        findMany: jest.fn(async ({ where }: { where: { id?: string; plan?: string } }) =>
          businesses.filter((b) => (!where.id || b.id === where.id) && (!where.plan || b.plan === where.plan)),
        ),
      },
      user: {
        findMany: jest.fn(async () => [{ id: 'user-1', usuarioId: 'u1' }]),
      },
      auditLog: { create: jest.fn(async () => ({})) },
      $queryRaw: jest.fn(async (strings: TemplateStringsArray, ...values: unknown[]) => {
        const text = textOf(strings, values);
        if (text.includes('"AuditLog"')) {
          const actions = values.find((v) => Array.isArray(v) && v.some((x) => /^[A-Z_]+$/.test(String(x)))) as
            | string[]
            | undefined;
          return (rows.audit ?? []).filter((r) => actions?.includes(r.a ?? ''));
        }
        for (const [table, list] of Object.entries(rows.tables ?? {}))
          if (text.includes(`"${table}"`)) return list;
        return [];
      }),
    };
    return { usage: new PlatformUsageService(prisma as never), prisma };
  }

  const findSub = (tree: Awaited<ReturnType<PlatformUsageService['tree']>>, clave: string) =>
    tree.modulos.flatMap((m) => m.funciones.flatMap((f) => f.subfunciones)).find((s) => s.clave === clave)!;
  const findFunc = (tree: Awaited<ReturnType<PlatformUsageService['tree']>>, clave: string) =>
    tree.modulos.flatMap((m) => m.funciones).find((f) => f.clave === clave)!;

  it('only reads Businesses that are not Wapsell itself', async () => {
    const { usage, prisma } = service({});
    await usage.tree(30, undefined, now);
    expect(prisma.empresa.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ interno: false }) }),
    );
  });

  it('counts Businesses, actions, days and people of a subfunción', async () => {
    const { usage } = service({
      audit: [
        { b: 'b1', a: 'VENTA_ANULADA', d: '2026-12-20', n: 2, p: ['u1'] },
        { b: 'b1', a: 'ACTUALIZAR_VENTA', d: '2026-12-21', n: 1, p: ['u1', 'u2'] },
      ],
    });
    const tree = await usage.tree(30, undefined, now);
    expect(findSub(tree, 'historial.anular').uso).toEqual({
      negocios: 1,
      disponibles: 2,
      porcentaje: 50,
      eventos: 3,
      diasPromedio: 2,
      personas: 2,
      ultima: '2026-12-21',
    });
  });

  it('counts what a Business has set up, whatever the window', async () => {
    const tree = await service({}).usage.tree(7, undefined, now);
    expect(findSub(tree, 'cobros-configuracion.mercadopago').uso.negocios).toBe(1);
    expect(findSub(tree, 'cobros-configuracion.cuit').uso.negocios).toBe(1);
    expect(findSub(tree, 'productos.ia-activada').uso.negocios).toBe(1);
  });

  it('offers a subfunción only to the plans that include it', async () => {
    const tree = await service({ tables: { Poll: [{ b: 'b2', d: '2026-12-10', n: 1, p: null }] } }).usage.tree(
      30,
      undefined,
      now,
    );
    expect(findSub(tree, 'mensajes.encuestas').uso).toMatchObject({
      negocios: 1,
      disponibles: 1,
      porcentaje: 100,
    });
  });

  it('counts a person once across the chat (User) and the audit log (Usuario)', async () => {
    const tree = await service({
      audit: [{ b: 'b1', a: 'PERSONA_BLOQUEADA', d: '2026-12-22', n: 1, p: ['u1'] }],
      tables: { Message: [{ b: 'b1', d: '2026-12-22', n: 4, p: ['user-1'] }] },
    }).usage.tree(30, undefined, now);
    expect(findFunc(tree, 'mensajes').uso.personas).toBe(1);
  });

  it('lists measurable functions nobody used', async () => {
    const tree = await service({}).usage.tree(30, undefined, now);
    const sinUso = tree.resumen.sinUso.map((f) => f.clave);
    expect(sinUso).toContain('historial');
    expect(sinUso).not.toContain('cobros-configuracion');
    expect(sinUso).not.toContain('inicio');
  });

  it('filters by plan and refuses an unknown one', async () => {
    const { usage } = service({});
    await expect(usage.tree(30, 'CADENA', now)).resolves.toMatchObject({ negocios: 1, plan: 'CADENA' });
    await expect(usage.tree(30, 'GRATIS', now)).rejects.toThrow('Plan desconocido');
  });

  it('accepts only the offered windows', () => {
    expect([windowOf(7), windowOf(30), windowOf(90), windowOf(45), windowOf(NaN)]).toEqual([7, 30, 90, 30, 30]);
  });

  it('shows one node with the Businesses that use it first and a six-month trend', async () => {
    const { usage } = service({
      audit: [
        { b: 'b2', a: 'VENTA_ANULADA', d: '2026-12-20', n: 1, p: ['u9'] },
        { b: 'b2', a: 'VENTA_ANULADA', d: '2026-10-05', n: 3, p: ['u9'] },
      ],
    });
    const detail = await usage.detail('funcion', 'historial', 30, now);
    expect(detail.negocios.map((n) => [n.id, n.usa])).toEqual([
      ['b2', true],
      ['b1', false],
    ]);
    expect(detail.tendencia.map((t) => t.mes)).toEqual([
      '2026-07',
      '2026-08',
      '2026-09',
      '2026-10',
      '2026-11',
      '2026-12',
    ]);
    expect(detail.tendencia.find((t) => t.mes === '2026-10')).toEqual({
      mes: '2026-10',
      negocios: 1,
      eventos: 3,
    });
    await expect(usage.detail('funcion', 'no-existe', 30, now)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('gives each Business its breadth and what its plan includes and it does not use', async () => {
    const { usage } = service({
      audit: [{ b: 'b1', a: 'VENTA_ANULADA', d: '2026-12-20', n: 1, p: ['u1'] }],
    });
    const profile = await usage.businessProfile('b1', 30, undefined, now);
    expect(profile.funcionesUsadas).toBe(1);
    expect(profile.amplitud).toBeGreaterThan(0);
    expect(profile.sinUsar.map((f) => f.clave)).toContain('caja');
    expect(profile.sinUsar.map((f) => f.clave)).not.toContain('historial');
    // Roles a medida is from Franquicia on: not offered to a Negocio plan.
    expect(profile.sinUsar.map((f) => f.clave)).not.toContain('roles');
    await expect(usage.businessProfile('nope', 30, undefined, now)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('writes looking at one Business to that Business's audit log, and only when it exists', async () => {
    const { usage, prisma } = service({});
    await usage.businessProfile('b2', 30, 'viewer-1', now);
    expect(prisma.auditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ businessId: 'b2', usuarioId: 'viewer-1', accion: 'PLATFORM_VIEW' }),
    });
    prisma.auditLog.create.mockClear();
    await expect(usage.businessProfile('nope', 30, 'viewer-1', now)).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.auditLog.create).not.toHaveBeenCalled();
  });
});
