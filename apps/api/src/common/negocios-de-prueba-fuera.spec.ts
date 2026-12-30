import { CompradorService } from '../auth/comprador/comprador.service';
import { ExplorerService } from '../explorer/explorer.service';
import { PlatformAdminService } from '../platform-admin/platform-admin.service';
import { PlatformInsightsService } from '../platform-admin/platform-insights.service';
import { PlatformUsageService } from '../platform-admin/usage/platform-usage.service';
import { businessesToCheck } from '../process-intelligence/process-report';
import { NEGOCIO_REAL, SQL_SIN_DATOS_DE_PRUEBA } from './datos-de-prueba';

/**
 * Owner 2026-12-30, «Filtrarlos ahora»: los Negocios de prueba (configuracion.datosDePrueba) no
 * entran en las métricas de Plataforma, el uso por función, el directorio de tiendas ni el control
 * de Process Intelligence. Acá se prueba que cada consulta pide NEGOCIO_REAL; que el filtro deja
 * afuera al de prueba y adentro al real, contra PostgreSQL, lo prueba
 * test/integration/negocios-de-prueba.integration-spec.ts.
 */

const empty = () => jest.fn(async () => []);
const zero = () => jest.fn(async () => 0);
const withReal = expect.objectContaining(NEGOCIO_REAL);

describe('Negocios de prueba fuera de métricas, directorio y Process Intelligence', () => {
  it('Plataforma › Resumen: negocios, nuevos, personas, clientes, pedidos y recientes', async () => {
    const prisma = {
      empresa: { count: zero(), findMany: empty() },
      membership: { count: zero() },
      cliente: { count: zero() },
      pedido: { count: zero() },
    };
    const admin = new PlatformAdminService(prisma as never, {} as never, {} as never, {} as never);
    await admin.overview(new Date('2026-12-30T12:00:00Z'));
    for (const [args] of prisma.empresa.count.mock.calls as unknown as [{ where: object }][]) {
      expect(args.where).toEqual(expect.objectContaining({ interno: false, ...NEGOCIO_REAL }));
    }
    expect(prisma.empresa.count).toHaveBeenCalledTimes(2);
    expect(prisma.membership.count).toHaveBeenCalledWith({
      where: expect.objectContaining({ Empresa: { interno: false, ...NEGOCIO_REAL } }),
    });
    expect(prisma.cliente.count).toHaveBeenCalledWith({ where: { Empresa: NEGOCIO_REAL } });
    expect(prisma.pedido.count).toHaveBeenCalledWith({ where: { Empresa: NEGOCIO_REAL } });
    expect(prisma.empresa.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { interno: false, ...NEGOCIO_REAL } }),
    );
  });

  it('Plataforma › Salud: solo negocios reales', async () => {
    const prisma = {
      empresa: { findMany: empty() },
      membership: { findMany: empty() },
      producto: { groupBy: empty() },
      usuario: { groupBy: empty(), findMany: empty() },
      devolucionCliente: { groupBy: empty() },
      venta: { groupBy: empty() },
      pedido: { groupBy: empty() },
      message: { groupBy: empty() },
    };
    await new PlatformInsightsService(prisma as never).health(new Date('2026-12-30T12:00:00Z'));
    expect(prisma.empresa.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { interno: false, ...NEGOCIO_REAL } }),
    );
  });

  it('Plataforma › Actividad por mes: las cinco consultas en SQL dejan afuera los de prueba', async () => {
    const queries: string[] = [];
    const prisma = {
      $queryRaw: jest.fn(async (strings: TemplateStringsArray, ...values: unknown[]) => {
        // Prisma.raw(...) llega como un valor con .sql; el resto son parámetros.
        queries.push(
          strings.reduce((text, part, i) => {
            const v = values[i - 1] as { sql?: string } | undefined;
            return text + (v && typeof v.sql === 'string' ? v.sql : '?') + part;
          }),
        );
        return [];
      }),
    };
    await new PlatformInsightsService(prisma as never).activity(
      6,
      new Date('2026-12-30T12:00:00Z'),
    );
    expect(queries).toHaveLength(5);
    for (const q of queries) {
      expect(q).toContain(`WHERE NOT interno AND ${SQL_SIN_DATOS_DE_PRUEBA}`);
    }
  });

  it('Plataforma › Uso por función: solo negocios reales', async () => {
    const prisma = { empresa: { findMany: empty() } };
    const usage = new PlatformUsageService(prisma as never) as unknown as {
      businesses(plan?: string, id?: string): Promise<unknown>;
    };
    await usage.businesses('PRO', 'b-1');
    expect(prisma.empresa.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { interno: false, ...NEGOCIO_REAL, plan: 'PRO', id: 'b-1' },
      }),
    );
  });

  it('Directorio › Explorar (y su buscador, que sale de la misma lista): solo tiendas reales', async () => {
    const prisma = {
      empresa: { findMany: empty() },
      producto: { groupBy: empty() },
      productoFoto: { findMany: empty() },
      pedido: { groupBy: empty() },
      valoracionPedido: { groupBy: empty() },
    };
    const explorer = new ExplorerService(prisma as never, {} as never, {} as never);
    await explorer.explore(Date.now());
    expect(prisma.empresa.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ interno: false, ...NEGOCIO_REAL }),
      }),
    );
  });

  it('Directorio › «Comprá en tu negocio más cercano»: solo tiendas reales', async () => {
    const prisma = { empresa: { findMany: empty() } };
    const buyers = new CompradorService(
      prisma as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
    );
    await buyers.businesses();
    expect(prisma.empresa.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ interno: false, ...NEGOCIO_REAL }),
      }),
    );
  });

  it('Process Intelligence › el control de integridad recorre solo negocios reales', async () => {
    const prisma = { empresa: { findMany: jest.fn(async () => [{ id: 'b-real' }]) } };
    await expect(businessesToCheck(prisma)).resolves.toEqual([{ id: 'b-real' }]);
    expect(prisma.empresa.findMany).toHaveBeenCalledWith({
      where: withReal,
      select: { id: true },
      orderBy: { id: 'asc' },
    });
  });
});
