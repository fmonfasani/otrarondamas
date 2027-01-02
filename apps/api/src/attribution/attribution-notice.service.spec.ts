import { jest } from '@jest/globals';
import { AttributionNoticeService } from './attribution-notice.service';

describe('AttributionNoticeService (SSD-ATR-001 PR D)', () => {
  const account = {
    id: 'buyer',
    nombre: 'Juana <b>',
    email: 'juana@example.test',
    emailVerificadoAt: new Date() as Date | null,
  };
  const db = {
    attributionCode: { count: jest.fn<(args: unknown) => Promise<number>>() },
    empresa: { findUnique: jest.fn<() => Promise<{ nombre: string } | null>>() },
  };
  const people = { accountOf: jest.fn<() => Promise<typeof account | null>>() };
  const email = {
    send: jest.fn<(to: string, subject: string, html: string) => Promise<boolean>>(),
  };
  const alerts = { pushToBuyer: jest.fn<(id: string, notice: object) => Promise<number>>() };
  const service = new AttributionNoticeService(
    { forCompany: () => db } as never,
    people as never,
    email as never,
    alerts as never,
  );
  const tell = () => service.proposed('shop', 'creator', { id: 'k1', codigo: 'JUANA10' });

  beforeEach(() => {
    jest.resetAllMocks();
    db.attributionCode.count.mockResolvedValue(0);
    db.empresa.findUnique.mockResolvedValue({ nombre: 'Kiosco & Más' });
    people.accountOf.mockResolvedValue(account);
    email.send.mockResolvedValue(true);
    alerts.pushToBuyer.mockResolvedValue(1);
  });

  it('writes to the account and its browsers, with the link to answer and the text escaped', async () => {
    expect(await tell()).toBe(true);
    const [to, subject, html] = email.send.mock.calls[0];
    expect(to).toBe('juana@example.test');
    expect(subject).toBe('Kiosco & Más te propone un código');
    expect(html).toContain('Juana &lt;b&gt;');
    expect(html).toContain('Kiosco &amp; Más');
    expect(html).toContain('/cuenta/red/codigos"');
    expect(alerts.pushToBuyer).toHaveBeenCalledWith(
      'buyer',
      expect.objectContaining({ url: '/cuenta/red/codigos' }),
    );
  });

  it('once a day at most from the same business', async () => {
    db.attributionCode.count.mockResolvedValue(1);
    expect(await tell()).toBe(false);
    expect(email.send).not.toHaveBeenCalled();
    expect(alerts.pushToBuyer).not.toHaveBeenCalled();
  });

  it('never e-mails an address nobody confirmed', async () => {
    people.accountOf.mockResolvedValue({ ...account, emailVerificadoAt: null });
    expect(await tell()).toBe(true);
    expect(email.send).not.toHaveBeenCalled();
    expect(alerts.pushToBuyer).toHaveBeenCalled();
  });

  it('one channel failing leaves the other, and nothing ever throws', async () => {
    alerts.pushToBuyer.mockRejectedValue(new Error('push'));
    expect(await tell()).toBe(true);
    expect(email.send).toHaveBeenCalled();
    people.accountOf.mockRejectedValue(new Error('db'));
    expect(await tell()).toBe(false);
    people.accountOf.mockResolvedValue(null);
    expect(await tell()).toBe(false);
  });
});
