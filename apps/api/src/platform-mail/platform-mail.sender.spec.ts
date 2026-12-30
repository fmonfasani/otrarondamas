import { PlatformMailSender } from './platform-mail.sender';
import type { PlatformMailService } from './platform-mail.service';
import type { PlatformMailOrganizeService } from './platform-mail-organize.service';

const organizeWith = (purgeOld = jest.fn<Promise<number>, [Date?]>().mockResolvedValue(0)) =>
  ({ purgeOld }) as unknown as PlatformMailOrganizeService;

describe('SSD-MAIL-001 v0.5 — the sending clock', () => {
  it('never runs two sweeps at once, and survives a failing one', async () => {
    let finish: (sent: number) => void = () => undefined;
    const sendDue = jest
      .fn<Promise<number>, [Date?]>()
      .mockImplementationOnce(() => new Promise<number>((resolve) => (finish = resolve)))
      .mockRejectedValueOnce(new Error('db down'));
    const sender = new PlatformMailSender(
      { sendDue } as unknown as PlatformMailService,
      organizeWith(),
    );

    const first = sender.sendDue();
    await expect(sender.sendDue()).resolves.toBe(0);
    finish(2);
    await expect(first).resolves.toBe(2);
    await expect(sender.sendDue()).resolves.toBe(0);
    expect(sendDue).toHaveBeenCalledTimes(2);
  });

  it('v0.10: vacía la Papelera vieja una vez por hora (D-MAIL-16 A)', async () => {
    const sendDue = jest.fn<Promise<number>, [Date?]>().mockResolvedValue(0);
    const purgeOld = jest.fn<Promise<number>, [Date?]>().mockResolvedValue(3);
    const sender = new PlatformMailSender(
      { sendDue } as unknown as PlatformMailService,
      organizeWith(purgeOld),
    );
    const start = new Date('2027-01-10T10:00:00Z');
    await sender.sendDue(start);
    await sender.sendDue(new Date(start.getTime() + 30 * 60_000));
    expect(purgeOld).toHaveBeenCalledTimes(1);
    await sender.sendDue(new Date(start.getTime() + 61 * 60_000));
    expect(purgeOld).toHaveBeenCalledTimes(2);
  });
});
