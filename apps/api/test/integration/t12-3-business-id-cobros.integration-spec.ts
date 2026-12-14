import { PrismaService } from '../../src/prisma/prisma.service';

/**
 * T-12, phase 3, domain «clientes, pedidos, ventas y pagos» (D1 §4.4): the Prisma field businessId
 * is now the column "businessId". "empresaId" stays nullable, filled by the phase 2 trigger, so the
 * previous image (which writes only "empresaId") keeps working. Foreign keys and plain indexes moved
 * to "businessId"; the unique indexes on "empresaId" stay until phase 4 for the previous image's
 * upsert. Foreign keys from other domains (cart, messaging, labels, preferences, dossiers,
 * notifications, phones, push, SMS, audit) keep their own column and now point at the
 * "businessId" column of Cliente, Pedido or Venta. The keys towards Usuario keep their target
 * ("empresaId") until that domain moves.
 *
 * The order number: BEFORE triggers run in name order, so "Pedido_numerar" runs before
 * "Pedido_sincronizar_business_id". With the new image "empresaId" is still empty when it numbers;
 * the function now takes the business from "businessId", or from "empresaId" for the previous image.
 */
/** In byte order, the order of `COLLATE "C"` in the queries below. */
const DOMAIN = [
  'AplicacionPago',
  'CheckoutPedido',
  'Cliente',
  'CuentaCorriente',
  'Deuda',
  'DevolucionCliente',
  'DevolucionClienteItem',
  'Entrega',
  'Pago',
  'PagoRepartidor',
  'Payment',
  'PaymentIntent',
  'PaymentWebhook',
  'Pedido',
  'PedidoItem',
  'PosicionRepartidor',
  'ReembolsoPedido',
  'Reembolso',
  'Refund',
  'ValoracionPedido',
  'Venta',
  'VentaItem',
].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

describe('T12-3 — clientes, pedidos, ventas y pagos usan la columna businessId (fase 3)', () => {
  let system: PrismaService;
  let suffix: number;
  let A: string;
  let B: string;

  type Pair = { empresaId: string | null; businessId: string | null };
  const pair = async (table: 'Cliente' | 'Pedido', id: string) => {
    const rows = await system.$queryRawUnsafe<Pair[]>(
      `SELECT "empresaId", "businessId" FROM "${table}" WHERE "id" = $1`,
      id,
    );
    return rows[0];
  };
  const rejection = async (promise: Promise<unknown>) => {
    try {
      await promise;
      return 'written';
    } catch (error) {
      return (error as { code?: string }).code ?? String((error as Error).message);
    }
  };
  const customer = (businessId: string, label: string) =>
    system.cliente.create({
      data: {
        businessId,
        nombre: `T12-3V ${label}`,
        email: `t12-3v-${label}-${suffix}@example.test`,
      },
      select: { id: true },
    });
  const order = (businessId: string, clienteId: string) =>
    system.pedido.create({
      data: { businessId, clienteId, canalOrigen: 'WEB', total: 0 },
      select: { id: true, numero: true },
    });

  beforeAll(async () => {
    system = new PrismaService();
    await system.$connect();
    suffix = Date.now();
    const business = async (label: string) => {
      const { id } = await system.empresa.create({
        data: {
          nombre: `T12-3V ${label} ${suffix}`,
          slug: `t12-3v-${label}-${suffix}`,
          configuracion: {},
        },
        select: { id: true },
      });
      return id;
    };
    A = await business('a');
    B = await business('b');
  });

  afterAll(async () => {
    const businessId = { in: [A, B].filter(Boolean) };
    await system.pedido.deleteMany({ where: { businessId } });
    await system.cliente.deleteMany({ where: { businessId } });
    await system.empresa.deleteMany({ where: { id: businessId } });
    await system.$disconnect();
  });

  it('"businessId" is required and "empresaId" optional in the 22 tables', async () => {
    const columns = await system.$queryRaw<
      Array<{ table: string; column: string; nullable: string }>
    >`
      SELECT table_name::text AS table, column_name::text AS column, is_nullable::text AS nullable
      FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = ANY(${DOMAIN})
        AND column_name IN ('empresaId', 'businessId')
      ORDER BY table_name::text COLLATE "C", column_name::text COLLATE "C"`;
    expect(columns).toEqual(
      DOMAIN.flatMap((table) => [
        { table, column: 'businessId', nullable: 'NO' },
        { table, column: 'empresaId', nullable: 'YES' },
      ]),
    );
  });

  it('no foreign key or plain index of the domain uses "empresaId"; 26 unique indexes still do', async () => {
    const fks = await system.$queryRaw<Array<{ name: string }>>`
      SELECT c.conname::text AS name
      FROM pg_constraint c
      JOIN pg_class t ON t.oid = c.conrelid
      JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY(c.conkey)
      WHERE c.contype = 'f' AND t.relname::text = ANY(${DOMAIN}) AND a.attname = 'empresaId'`;
    expect(fks).toEqual([]);

    const indexes = await system.$queryRaw<Array<{ name: string; unique: boolean }>>`
      SELECT i.relname::text AS name, x.indisunique AS unique
      FROM pg_index x
      JOIN pg_class i ON i.oid = x.indexrelid
      JOIN pg_class t ON t.oid = x.indrelid
      JOIN pg_attribute a ON a.attrelid = x.indrelid AND a.attnum = ANY(x.indkey)
      WHERE t.relname::text = ANY(${DOMAIN}) AND a.attname = 'empresaId'
      ORDER BY i.relname::text COLLATE "C"`;
    expect(indexes.filter((index) => !index.unique)).toEqual([]);
    expect(indexes.map((index) => index.name)).toEqual([
      'CheckoutPedido_empresaId_id_key',
      'CheckoutPedido_empresaId_pedidoId_key',
      'Cliente_empresaId_compradorId_key',
      'Cliente_empresaId_email_key',
      'Cliente_id_empresaId_key',
      'CuentaCorriente_empresaId_clienteId_key',
      'CuentaCorriente_empresaId_id_key',
      'Deuda_empresaId_id_key',
      'DevolucionCliente_empresaId_id_key',
      'DevolucionCliente_empresaId_numeroDevolucion_key',
      'Entrega_empresaId_pedidoId_key',
      'PagoRepartidor_empresaId_id_key',
      'Pago_empresaId_id_key',
      'Pago_empresaId_idempotencyKey_key',
      'Payment_empresaId_id_key',
      'Pedido_empresaId_id_key',
      'Pedido_empresaId_numero_key',
      'PosicionRepartidor_empresaId_id_key',
      'ReembolsoPedido_empresaId_id_key',
      'ReembolsoPedido_empresaId_pagoId_key',
      'Reembolso_empresaId_devolucionClienteId_key',
      'ValoracionPedido_empresaId_id_key',
      'ValoracionPedido_empresaId_pedidoId_key',
      'VentaItem_empresaId_id_key',
      'Venta_empresaId_id_key',
      'Venta_empresaId_pedidoId_key',
    ]);
  });

  it('only the keys towards Usuario still point at an "empresaId" column', async () => {
    const fks = await system.$queryRaw<Array<{ name: string; target: string }>>`
      SELECT c.conname::text AS name, r.relname::text AS target
      FROM pg_constraint c
      JOIN pg_class t ON t.oid = c.conrelid
      JOIN pg_class r ON r.oid = c.confrelid
      JOIN pg_attribute a ON a.attrelid = c.confrelid AND a.attnum = ANY(c.confkey)
      WHERE c.contype = 'f' AND a.attname = 'empresaId'
        AND (t.relname::text = ANY(${DOMAIN}) OR r.relname::text = ANY(${DOMAIN}))
      ORDER BY c.conname::text COLLATE "C"`;
    expect(fks).toEqual(
      [
        'DevolucionCliente_businessId_createdBy_fkey',
        'Entrega_businessId_preparadorId_fkey',
        'Entrega_businessId_repartidorId_fkey',
        'PagoRepartidor_businessId_repartidorId_fkey',
        'Pago_businessId_usuarioId_fkey',
        'Pedido_businessId_repartidorId_fkey',
        'Pedido_businessId_usuarioId_fkey',
        'PosicionRepartidor_businessId_usuarioId_fkey',
        'Venta_businessId_usuarioId_fkey',
      ].map((name) => ({ name, target: 'Usuario' })),
    );
  });

  it('the API writes "businessId" and the trigger fills "empresaId"; its upsert works', async () => {
    const email = `t12-3v-api-${suffix}@example.test`;
    const where = { businessId_email: { businessId: A, email } };
    const created = await system.cliente.upsert({
      where,
      create: { businessId: A, nombre: 'T12-3V api', email },
      update: { telefono: '1' },
    });
    expect(await pair('Cliente', created.id)).toEqual({ empresaId: A, businessId: A });
    const updated = await system.cliente.upsert({
      where,
      create: { businessId: A, nombre: 'T12-3V api', email },
      update: { telefono: '1' },
    });
    expect(updated).toMatchObject({ id: created.id, telefono: '1' });
  });

  it('the previous image still works: it writes only "empresaId" and upserts on the old index', async () => {
    const email = `t12-3v-vieja-${suffix}@example.test`;
    const upsertAsBefore = () => system.$queryRaw<Array<{ id: string }>>`
      INSERT INTO "Cliente" ("id", "empresaId", "nombre", "email", "updatedAt")
      VALUES (gen_random_uuid()::text, ${A}, 'T12-3V vieja', ${email}, now())
      ON CONFLICT ("empresaId", "email") DO UPDATE SET "telefono" = '2'
      RETURNING "id"`;
    const [{ id }] = await upsertAsBefore();
    expect(await pair('Cliente', id)).toEqual({ empresaId: A, businessId: A });
    const [again] = await upsertAsBefore();
    expect(again.id).toBe(id);
  });

  it('orders are numbered per business, whichever image writes them', async () => {
    const customerOfB = await customer(B, 'numeros');
    const first = await order(B, customerOfB.id);
    const second = await order(B, customerOfB.id);
    expect([first.numero, second.numero]).toEqual([1, 2]);
    expect(await pair('Pedido', first.id)).toEqual({ empresaId: B, businessId: B });

    const [old] = await system.$queryRaw<Array<{ id: string; numero: number }>>`
      INSERT INTO "Pedido" ("id", "empresaId", "clienteId", "canalOrigen", "total", "updatedAt")
      VALUES (gen_random_uuid()::text, ${B}, ${customerOfB.id}, 'WEB', 0, now())
      RETURNING "id", "numero"`;
    expect(old.numero).toBe(3);
    expect(await pair('Pedido', old.id)).toEqual({ empresaId: B, businessId: B });
  });

  it('the composite keys refuse an order of one business for a customer of another', async () => {
    const customerOfA = await customer(A, 'propia');
    const customerOfB = await customer(B, 'ajena');
    expect(await rejection(order(A, customerOfB.id))).toBe('P2003');
    expect(await rejection(order(A, customerOfA.id))).toBe('written');
  });
});
