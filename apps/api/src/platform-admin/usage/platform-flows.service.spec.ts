import { FLOWS, PlatformFlowsService, flowSummary } from './platform-flows.service';

/** PLAN-PLT-USO-002 §7 — how far cases go in each process, from the Process Intelligence logs. */
describe('platform flows', () => {
  const since = new Date('2026-12-01T00:00:00Z');
  const at = (day: string) => new Date(`${day}T12:00:00Z`);
  const pedidos = FLOWS.find((f) => f.clave === 'pedidos')!.pasos;

  it('counts each case once per step, only for cases that started in the window', () => {
    const summary = flowSummary(
      [
        {
          businessId: 'b1',
          log: [
            { caseId: 'p1', activity: 'RECIBIDO', at: at('2026-12-02') },
            { caseId: 'p1', activity: 'CONFIRMADO', at: at('2026-12-02') },
            { caseId: 'p1', activity: 'ENTREGADO', at: at('2026-12-03') },
            { caseId: 'p2', activity: 'RECIBIDO', at: at('2026-12-05') },
            { caseId: 'p2', activity: 'CANCELADO', at: at('2026-12-05') },
            // Started before the window: left out even if it ended inside it.
            { caseId: 'p0', activity: 'RECIBIDO', at: at('2026-11-20') },
            { caseId: 'p0', activity: 'ENTREGADO', at: at('2026-12-02') },
          ],
        },
        { businessId: 'b2', log: [] },
      ],
      pedidos,
      since,
    );
    expect(summary.casos).toBe(2);
    expect(summary.negocios).toBe(1);
    expect(Object.fromEntries(summary.pasos.map((p) => [p.nombre, p.porcentaje]))).toEqual({
      Recibido: 100,
      Confirmado: 50,
      Entregado: 50,
      Cancelado: 50,
      Rechazado: 0,
    });
  });

  it('reads every process for every Business the usage map counts', async () => {
    const empty = { eventLog: jest.fn(async () => []) };
    const usage = { businessIds: jest.fn(async () => ['b1', 'b2']) };
    const flows = new PlatformFlowsService(
      usage as never,
      empty as never,
      empty as never,
      empty as never,
      empty as never,
      { ...empty, codeLog: empty.eventLog } as never,
      empty as never,
      empty as never,
    );
    const report = await flows.flows(7, new Date('2026-12-29T12:00:00Z'));
    expect(report.dias).toBe(7);
    expect(report.flujos.map((f) => f.clave)).toEqual([
      'ventas',
      'pedidos',
      'caja',
      'compras',
      'codigos',
      'atribucion',
      'colaboraciones',
      'liquidaciones',
    ]);
    expect(empty.eventLog).toHaveBeenCalledTimes(16);
    expect(report.flujos.every((f) => f.casos === 0)).toBe(true);
  });
});
