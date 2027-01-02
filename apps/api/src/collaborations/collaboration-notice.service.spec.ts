import { jest } from '@jest/globals';
import { CollaborationNoticeService } from './collaboration-notice.service';

describe('CollaborationNoticeService (SSD-COL-001 §25)', () => {
  type Fn<T> = jest.Mock<(...args: never[]) => Promise<T>>;
  const fn = <T>() => jest.fn() as unknown as Fn<T>;
  const account = {
    id: 'buyer',
    nombre: 'Juana <b>',
    email: 'juana@example.test',
    emailVerificadoAt: new Date() as Date | null,
  };
  const member = (key: string) => ({
    userId: `user-${key}`,
    usuarioId: key as string | null,
    nombre: key,
    email: `${key}@example.test`,
  });
  const db = { campaignAgreement: { findFirst: fn<unknown>(), count: fn<number>() } };
  const people = {
    accountOf: fn<typeof account | null>(),
    aliasesOf: fn<Map<string, string | null>>(),
  };
  const reader = { teamWith: fn<ReturnType<typeof member>[]>() };
  const email = {
    send: jest.fn<(to: string, subject: string, html: string) => Promise<boolean>>(),
  };
  const alerts = { pushToBuyer: fn<number>(), pushToTeam: fn<number>() };
  const service = new CollaborationNoticeService(
    { forCompany: () => db } as never,
    people as never,
    reader as never,
    email as never,
    alerts as never,
  );
  const mailedTo = () => email.send.mock.calls.map(([to]) => to);

  beforeEach(() => {
    jest.resetAllMocks();
    db.campaignAgreement.count.mockResolvedValue(0);
    db.campaignAgreement.findFirst.mockResolvedValue({
      creadorUserId: 'creator',
      campaignId: 'c1',
      createdAt: new Date(),
      Campaign: { nombre: 'Verano <3', creadoPorUsuarioId: 'ana' },
      Empresa: { nombre: 'Kiosco & Más' },
    });
    people.accountOf.mockResolvedValue(account);
    people.aliasesOf.mockResolvedValue(new Map([['creator', 'juana']]));
    reader.teamWith.mockResolvedValue([member('ana'), member('beto')]);
    email.send.mockResolvedValue(true);
  });

  it('tells the creator on their app, with the link to the agreement and the text escaped', async () => {
    expect(await service.tell('shop', 'a1', 'PROPUESTA', 'CREADOR')).toBe(true);
    const [to, subject, html] = email.send.mock.calls[0];
    expect(to).toBe('juana@example.test');
    expect(subject).toBe('Kiosco & Más te propone una campaña');
    expect(html).toContain('Juana &lt;b&gt;');
    expect(html).toContain('Verano &lt;3');
    expect(html).toContain('/cuenta/red/colaboraciones/a1"');
    expect(alerts.pushToBuyer).toHaveBeenCalledWith(
      'buyer',
      expect.objectContaining({ url: '/cuenta/red/colaboraciones/a1', tag: 'colaboracion-a1' }),
    );
    expect(alerts.pushToTeam).not.toHaveBeenCalled();
  });

  it('one proposal a day from the same business; what follows is always told', async () => {
    db.campaignAgreement.count.mockResolvedValue(1);
    expect(await service.tell('shop', 'a1', 'PROPUESTA', 'CREADOR')).toBe(false);
    expect(email.send).not.toHaveBeenCalled();
    expect(await service.tell('shop', 'a1', 'CAMBIOS', 'CREADOR')).toBe(true);
    expect(email.send).toHaveBeenCalledTimes(1);
  });

  it('never e-mails an address nobody confirmed', async () => {
    people.accountOf.mockResolvedValue({ ...account, emailVerificadoAt: null });
    expect(await service.tell('shop', 'a1', 'ACEPTADO', 'CREADOR')).toBe(true);
    expect(email.send).not.toHaveBeenCalled();
    expect(alerts.pushToBuyer).toHaveBeenCalled();
  });

  it('pushes to everyone who may act in the business and mails who made the campaign', async () => {
    expect(await service.tell('shop', 'a1', 'ENVIADO', 'COMERCIO')).toBe(true);
    expect(reader.teamWith).toHaveBeenCalledWith('shop', 'CAMPAIGNS_APPROVE_DELIVERABLES');
    expect(alerts.pushToTeam).toHaveBeenCalledWith(
      'shop',
      ['user-ana', 'user-beto'],
      expect.objectContaining({
        title: '@juana mandó una publicación',
        url: '/panel/campanas/c1?a=a1',
      }),
    );
    expect(mailedTo()).toEqual(['ana@example.test']);
  });

  it('mails the others when who made the campaign is no longer there, and nobody if there is no one', async () => {
    reader.teamWith.mockResolvedValue([member('beto'), member('caro')]);
    await service.tell('shop', 'a1', 'ACEPTADO', 'COMERCIO');
    expect(mailedTo()).toEqual(['beto@example.test', 'caro@example.test']);
    reader.teamWith.mockResolvedValue([]);
    expect(await service.tell('shop', 'a1', 'ACEPTADO', 'COMERCIO')).toBe(false);
  });

  it('one channel failing leaves the other, and nothing ever throws', async () => {
    alerts.pushToTeam.mockRejectedValue(new Error('push'));
    expect(await service.tell('shop', 'a1', 'CANCELADO', 'COMERCIO')).toBe(true);
    expect(email.send).toHaveBeenCalled();
    db.campaignAgreement.findFirst.mockRejectedValue(new Error('db'));
    expect(await service.tell('shop', 'a1', 'CANCELADO', 'COMERCIO')).toBe(false);
  });
});
