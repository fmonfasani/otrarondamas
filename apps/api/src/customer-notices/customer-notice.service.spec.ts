import { Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { CustomerNoticeService } from './customer-notice.service';

const lost = (code: string) =>
  new Prisma.PrismaClientKnownRequestError('conflict', { code, clientVersion: 'test' });

describe('CustomerNoticeService: two notices at the same moment', () => {
  const sent = { conversationId: 'c1', messageId: 'm1' };
  const $transaction = jest.fn();
  const posted = jest.fn();
  let warn: jest.SpyInstance;
  let service: CustomerNoticeService;

  beforeEach(() => {
    jest.resetAllMocks();
    warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    service = new CustomerNoticeService({ $transaction } as never);
    service.onPosted(posted);
  });
  afterEach(() => warn.mockRestore());

  const notify = () => service.notify('shop', 'ana', 'pedido-1-reembolso-1', 'Te devolvimos $ 10.');

  it.each(['P2034', 'P2002'])('the one that lost (%s) is sent on another try', async (code) => {
    $transaction.mockRejectedValueOnce(lost(code)).mockResolvedValueOnce(sent);
    await notify();
    expect($transaction).toHaveBeenCalledTimes(2);
    expect(posted).toHaveBeenCalledTimes(1);
    expect(warn).not.toHaveBeenCalled();
  });

  it('gives up after some tries, and never undoes what triggered it', async () => {
    $transaction.mockRejectedValue(lost('P2034'));
    await expect(notify()).resolves.toBeUndefined();
    expect($transaction).toHaveBeenCalledTimes(6);
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it('does not insist on any other failure', async () => {
    $transaction.mockRejectedValue(new Error('down'));
    await notify();
    expect($transaction).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledTimes(1);
  });
});
