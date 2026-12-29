import { UsageSnapshotScheduler } from './usage-snapshot.scheduler';

/** PLAN-PLT-USO-002 fase 2 — the daily usage snapshot runs once a day and never breaks the API. */
describe('UsageSnapshotScheduler', () => {
  const now = new Date('2026-12-29T15:00:00Z');

  it('writes yesterday once per process', async () => {
    const snapshot = jest.fn(async () => ({ dia: '2026-12-28', filas: 3, borradas: 0 }));
    const scheduler = new UsageSnapshotScheduler({ snapshot } as never);
    await scheduler.tick(now);
    await scheduler.tick(new Date('2026-12-29T20:00:00Z'));
    expect(snapshot).toHaveBeenCalledTimes(1);
    await scheduler.tick(new Date('2026-12-30T04:00:00Z'));
    expect(snapshot).toHaveBeenCalledTimes(2);
  });

  it('logs a failure and tries again on the next tick', async () => {
    const snapshot = jest
      .fn()
      .mockRejectedValueOnce(new Error('db down'))
      .mockResolvedValueOnce({ dia: '2026-12-28', filas: 1, borradas: 0 });
    const scheduler = new UsageSnapshotScheduler({ snapshot } as never);
    await expect(scheduler.tick(now)).resolves.toBeNull();
    await expect(scheduler.tick(now)).resolves.toMatchObject({ dia: '2026-12-28' });
  });
});
