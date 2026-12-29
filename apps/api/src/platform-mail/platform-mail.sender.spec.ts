import { PlatformMailSender } from './platform-mail.sender';
import type { PlatformMailService } from './platform-mail.service';

describe('SSD-MAIL-001 v0.5 — the sending clock', () => {
  it('never runs two sweeps at once, and survives a failing one', async () => {
    let finish: (sent: number) => void = () => undefined;
    const sendDue = jest
      .fn<Promise<number>, [Date?]>()
      .mockImplementationOnce(() => new Promise<number>((resolve) => (finish = resolve)))
      .mockRejectedValueOnce(new Error('db down'));
    const sender = new PlatformMailSender({ sendDue } as unknown as PlatformMailService);

    const first = sender.sendDue();
    await expect(sender.sendDue()).resolves.toBe(0);
    finish(2);
    await expect(first).resolves.toBe(2);
    await expect(sender.sendDue()).resolves.toBe(0);
    expect(sendDue).toHaveBeenCalledTimes(2);
  });
});
