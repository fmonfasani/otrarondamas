import { UsageVisitCollector, teamBusinessOf } from './usage-visit.collector';

/** PLAN-PLT-USO-002 fase 3 — screens opened per Business and day, never who. */
describe('UsageVisitCollector', () => {
  const at = new Date('2026-12-30T02:30:00Z'); // still the 29th in Argentina

  function collector(fail = false) {
    const prisma = {
      $executeRaw: jest.fn(async () => {
        if (fail) throw new Error('db down');
        return 1;
      }),
    };
    return { visits: new UsageVisitCollector(prisma as never), prisma };
  }

  it('counts only screens of the usage map, for a Business', async () => {
    const { visits, prisma } = collector();
    expect(visits.record('b1', '/reportes', at)).toBe(true);
    expect(visits.record('b1', '/reportes', at)).toBe(true);
    expect(visits.record('b1', '/', at)).toBe(true);
    expect(visits.record('b1', '/no-existe', at)).toBe(false);
    expect(visits.record('b1', ['/reportes'], at)).toBe(false);
    expect(visits.record(undefined, '/reportes', at)).toBe(false);
    expect(await visits.flush()).toBe(2);
    const values = (prisma.$executeRaw.mock.calls[0] as unknown[]).slice(1);
    expect(values).toEqual([
      ['b1', 'b1'],
      ['2026-12-29', '2026-12-29'],
      ['/reportes', '/'],
      [2, 1],
    ]);
    // Written once: the next minute starts from zero.
    expect(await visits.flush()).toBe(0);
    expect(prisma.$executeRaw).toHaveBeenCalledTimes(1);
  });

  it('keeps the counts for the next minute when the database fails', async () => {
    const { visits, prisma } = collector(true);
    visits.record('b1', '/auditoria', at);
    expect(await visits.flush()).toBe(0);
    visits.record('b1', '/auditoria', at);
    expect(await visits.flush()).toBe(0);
    const values = (prisma.$executeRaw.mock.calls[1] as unknown[]).slice(1);
    expect(values[3]).toEqual([2]);
  });

  it("takes the Business of the team member, never a customer's", () => {
    const team = { user: { type: 'usuario', businessId: 'b1' } };
    expect(teamBusinessOf(team)).toBe('b1');
    expect(teamBusinessOf({ user: { type: 'cliente', businessId: 'b1' } })).toBeUndefined();
    expect(teamBusinessOf({})).toBeUndefined();
    const resolved = { ...team, businessContext: { actorType: 'USER', businessId: 'b2' } };
    expect(teamBusinessOf(resolved)).toBe('b2');
    const customer = { ...team, businessContext: { actorType: 'CUSTOMER', businessId: 'b2' } };
    expect(teamBusinessOf(customer)).toBeUndefined();
  });
});
