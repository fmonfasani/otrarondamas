import { jest } from '@jest/globals';
import {
  CourierPositionsRetentionService,
  POSITION_RETENTION_DAYS,
} from './courier-positions-retention.service';

// Fase 5 (OR-B4-054, decided 2026-11-27): couriers' positions are deleted after 30 days.
describe('CourierPositionsRetentionService', () => {
  it('deletes only the positions older than 30 days', async () => {
    const deleteMany = jest.fn(async (_args: unknown) => ({ count: 3 }));
    const service = new CourierPositionsRetentionService({
      posicionRepartidor: { deleteMany },
    } as never);
    const now = new Date('2026-11-29T12:00:00.000Z');

    await expect(service.deleteOld(now)).resolves.toBe(3);

    expect(POSITION_RETENTION_DAYS).toBe(30);
    expect(deleteMany).toHaveBeenCalledWith({
      where: { createdAt: { lt: new Date('2026-10-30T12:00:00.000Z') } },
    });
  });
});
