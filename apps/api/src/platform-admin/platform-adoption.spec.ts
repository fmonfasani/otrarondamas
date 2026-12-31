import { NEGOCIO_REAL } from '../common/datos-de-prueba';
import { PlatformInsightsService } from './platform-insights.service';

/** PLAN-PLT-USO-001 #1 — the feature-use counts of the platform («Uso de funciones»). */
describe('PlatformInsightsService.adoption', () => {
  const now = new Date('2026-12-29T12:00:00Z');

  function service(configs: Array<{ configuracion: unknown }>) {
    const rows = (...ids: string[]) => ids.map((businessId) => ({ businessId }));
    const prisma = {
      empresa: {
        count: jest.fn(async () => configs.length),
        findMany: jest.fn(async () => configs),
      },
      venta: { findMany: jest.fn(async () => rows('b1')) },
      pedido: { findMany: jest.fn(async () => rows('b1', 'b2')) },
      message: { findMany: jest.fn(async () => rows('b2')) },
      devolucionCliente: { findMany: jest.fn(async () => []) },
    };
    return { insights: new PlatformInsightsService(prisma as never), prisma };
  }

  const byKey = (report: { funciones: Array<{ clave: string; negocios: number }> }) =>
    Object.fromEntries(report.funciones.map((f) => [f.clave, f.negocios]));

  it('leaves the internal Wapsell Business and the test Businesses (Owner 2026-12-30) out of every activity count', async () => {
    const { insights, prisma } = service([{ configuracion: {} }]);
    await insights.adoption(now);
    for (const model of [prisma.venta, prisma.pedido, prisma.devolucionCliente]) {
      expect(model.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ Empresa: { interno: false, ...NEGOCIO_REAL } }),
        }),
      );
    }
    expect(prisma.message.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          Conversation: { Empresa: { interno: false, ...NEGOCIO_REAL } },
        }),
      }),
    );
    expect(prisma.empresa.count).toHaveBeenCalledWith({
      where: { interno: false, ...NEGOCIO_REAL },
    });
  });

  it('counts only messages the team wrote, and no voided counter sales', async () => {
    const { insights, prisma } = service([{ configuracion: {} }]);
    await insights.adoption(now);
    expect(prisma.message.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ authorUserId: { not: null }, automatic: false }),
      }),
    );
    expect(prisma.venta.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ estado: { not: 'ANULADA' } }),
      }),
    );
  });

  it('counts the store contact only with a phone or an address', async () => {
    const { insights } = service([
      { configuracion: { negocio: { telefono: '1155550000' } } },
      { configuracion: { negocio: { direccion: 'Corrientes 1234' } } },
      { configuracion: { negocio: { descripcion: 'Almacén', horario: '9 a 18', telefono: '  ' } } },
      { configuracion: null },
    ]);
    const report = await insights.adoption(now);
    expect(report.negocios).toBe(4);
    expect(byKey(report).contacto).toBe(2);
    expect(report.funciones.find((f) => f.clave === 'contacto')?.porcentaje).toBe(50);
  });

  it('counts each Business once per feature, over the 30 days before now', async () => {
    const { insights, prisma } = service([
      { configuracion: { mercadoPago: { userId: 7 }, respuestasRapidas: ['Hola'] } },
      { configuracion: { respuestasRapidas: [] } },
    ]);
    const report = await insights.adoption(now);
    expect(byKey(report)).toMatchObject({
      mostrador: 1,
      tienda: 2,
      chat: 1,
      devoluciones: 0,
      cobros: 1,
      respuestas: 1,
    });
    const since = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    expect(prisma.pedido.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ createdAt: { gte: since } }),
        distinct: ['businessId'],
      }),
    );
  });
});
