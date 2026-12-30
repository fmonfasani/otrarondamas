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
  type Where = { id?: string; plan?: string };
  type Tree = Awaited<ReturnType<PlatformUsageService['tree']>>;

  /** Text of a tagged-template query, with its raw fragments (table names) inlined. */
  function textOf(strings: TemplateStringsArray, values: unknown[]) {
    const raw = values.map((v) => {
      const parts = (v as { strings?: unknown } | null)?.strings;
      return Array.isArray(parts) ? parts.join('') : '';
    });
    return strings.join(' ') + raw.join(' ');
  }

  const isActionList = (v: unknown): v is string[] =>
    Array.isArray(v) && v.some((x) => /^[A-Z_]+$/.test(String(x)));

  function service(rows: { audit?: Row[]; tables?: Record<string, Row[]> }) {
    const businesses = [b1, b2];
    const matches = (b: typeof b1, where: Where) =>
      (!where.id || b.id === where.id) && (!where.plan || b.plan === where.plan);
    const prisma = {
      empresa: {
        findMany: jest.fn(async ({ where }: { where: Where }) =>
          businesses.filter((b) => matches(b, where)),
        ),
      },
      user: {
        findMany: jest.fn(async () => [{ id: 'user-1', usuarioId: 'u1' }]),
      },
      auditLog: { create: jest.fn(async () => ({})) },
      usoFuncionDiario: {
        createMany: jest.fn(async ({ data }: { data: unknown[] }) => ({ count: data.length })),
        deleteMany: jest.fn(async () => ({ count: 2 })),
      },
      usoPantallaDiario: { deleteMany: jest.fn(async () => ({ count: 0 })) },
      $queryRaw: jest.fn(async (strings: TemplateStringsArray, ...values: unknown[]) => {
        const text = textOf(strings, values);
        if (text.includes('"AuditLog"')) {
          const actions = values.find(isActionList) ?? [];
          return (rows.audit ?? []).filter((r) => actions.includes(r.a ?? ''));
        }
        // A signal without a person column selects NULL people.
        const people = (r: Row) => (text.includes('NULL::text') ? { ...r, p: null } : r);
        for (const [table, list] of Object.entries(rows.tables ?? {}))
          if (text.includes(`"${table}"`)) return list.map(people);
        return [];
      }),
    };
    return { usage: new PlatformUsageService(prisma as never), prisma };
  }

  const allSubs = (tree: Tree) =>
    tree.modulos.flatMap((m) => m.funciones.flatMap((f) => f.subfunciones));
  const findSub = (tree: Tree, clave: string) => allSubs(tree).find((s) => s.clave === clave)!;
  const findFunc = (tree: Tree, clave: string) =>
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
    const polls = [{ b: 'b2', d: '2026-12-10', n: 1, p: null }];
    const tree = await service({ tables: { Poll: polls } }).usage.tree(30, undefined, now);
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
    // Since fase 3 a screen counts when opened: Inicio unopened is unused too.
    expect(sinUso).toContain('inicio');
  });

  it('counts the screens a team opened, without people', async () => {
    const tree = await service({
      tables: {
        UsoPantallaDiario: [{ b: 'b1', a: '/auditoria', d: '2026-12-28', n: 3, p: null }],
      },
    }).usage.tree(30, undefined, now);
    const seen = findSub(tree, 'auditoria.ver');
    expect(seen.medible).toBe(true);
    expect(seen.fuentes).toEqual(['pantalla']);
    expect(seen.uso).toMatchObject({ negocios: 1, eventos: 3, personas: 0, ultima: '2026-12-28' });
    expect(findSub(tree, 'reportes.ver').uso.eventos).toBe(0);
  });

  it('filters by plan and refuses an unknown one', async () => {
    const { usage } = service({});
    const cadena = await usage.tree(30, 'CADENA', now);
    expect(cadena).toMatchObject({ negocios: 1, plan: 'CADENA' });
    await expect(usage.tree(30, 'GRATIS', now)).rejects.toThrow('Plan desconocido');
  });

  it('accepts only the offered windows', () => {
    const windows = [7, 30, 90, 45, NaN].map((d) => windowOf(d));
    expect(windows).toEqual([7, 30, 90, 30, 30]);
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
    const missing = usage.detail('funcion', 'no-existe', 30, now);
    await expect(missing).rejects.toBeInstanceOf(NotFoundException);
  });

  it('gives each Business its breadth and what its plan includes and it does not use', async () => {
    const { usage } = service({
      audit: [{ b: 'b1', a: 'VENTA_ANULADA', d: '2026-12-20', n: 1, p: ['u1'] }],
    });
    const profile = await usage.businessProfile('b1', 30, undefined, now);
    const sinUsar = profile.sinUsar.map((f) => f.clave);
    expect(profile.funcionesUsadas).toBe(1);
    expect(profile.amplitud).toBeGreaterThan(0);
    expect(sinUsar).toContain('caja');
    expect(sinUsar).not.toContain('historial');
    // Roles a medida is from Franquicia on: not offered to a Negocio plan.
    expect(sinUsar).not.toContain('roles');
    const missing = usage.businessProfile('nope', 30, undefined, now);
    await expect(missing).rejects.toBeInstanceOf(NotFoundException);
  });

  it('writes looking at one Business to its own audit log, only when it exists', async () => {
    const { usage, prisma } = service({});
    await usage.businessProfile('b2', 30, 'viewer-1', now);
    expect(prisma.auditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        businessId: 'b2',
        usuarioId: 'viewer-1',
        accion: 'PLATFORM_VIEW',
      }),
    });
    prisma.auditLog.create.mockClear();
    const missing = usage.businessProfile('nope', 30, 'viewer-1', now);
    await expect(missing).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.auditLog.create).not.toHaveBeenCalled();
  });

  it('writes yesterday (Argentina) once a day and keeps 13 months', async () => {
    const { usage, prisma } = service({
      audit: [{ b: 'b1', a: 'VENTA_ANULADA', d: '2026-12-28', n: 2, p: ['u1'] }],
    });
    const result = await usage.snapshot(now);
    expect(result).toMatchObject({ dia: '2026-12-28', borradas: 2 });
    const [[{ data, skipDuplicates }]] = prisma.usoFuncionDiario.createMany.mock.calls as [
      [{ data: Array<Record<string, unknown>>; skipDuplicates: boolean }],
    ];
    expect(skipDuplicates).toBe(true);
    expect(data).toContainEqual({
      businessId: 'b1',
      dia: new Date('2026-12-28T00:00:00Z'),
      subfuncion: 'historial.anular',
      eventos: 2,
      personas: 1,
      configurado: false,
    });
    // What is set up is written every day, so its history builds up.
    expect(data).toContainEqual(
      expect.objectContaining({ businessId: 'b2', subfuncion: 'cobros-configuracion.mercadopago' }),
    );
    expect(prisma.usoFuncionDiario.deleteMany).toHaveBeenCalledWith({
      where: { dia: { lt: new Date('2025-11-28T00:00:00Z') } },
    });
    expect(prisma.usoPantallaDiario.deleteMany).toHaveBeenCalledWith({
      where: { dia: { lt: new Date('2025-11-28T00:00:00Z') } },
    });
  });
});
