import { Prisma } from '@prisma/client';
import { CustomerNoticeService } from './customer-notice.service';

const raced = (code: string) =>
  new Prisma.PrismaClientKnownRequestError('conflict', { code, clientVersion: 'test' });
const sent = { conversationId: 'conversation-1', messageId: 'message-1' };

function setup() {
  const $transaction = jest.fn();
  const service = new CustomerNoticeService({ $transaction } as never);
  const posted = jest.fn();
  service.onPosted(posted);
  const warn = jest.spyOn((service as any).logger, 'warn').mockImplementation(() => undefined);
  const notify = () => service.notify('business-1', 'customer-1', 'key-1', 'Te devolvimos $ 100');
  return { $transaction, posted, warn, notify };
}

describe('CustomerNoticeService — two notices at the same moment', () => {
  it.each(['P2034', 'P2002'])('tries again after %s and tells the customer once', async (code) => {
    const { $transaction, posted, warn, notify } = setup();
    $transaction.mockRejectedValueOnce(raced(code)).mockResolvedValueOnce(sent);

    await notify();

    expect($transaction).toHaveBeenCalledTimes(2);
    expect(posted).toHaveBeenCalledTimes(1);
    expect(posted).toHaveBeenCalledWith(sent);
    expect(warn).not.toHaveBeenCalled();
  });

  it('gives up after five attempts, with a warning and without failing what triggered it', async () => {
    const { $transaction, posted, warn, notify } = setup();
    $transaction.mockRejectedValue(raced('P2034'));

    await expect(notify()).resolves.toBeUndefined();

    expect($transaction).toHaveBeenCalledTimes(5);
    expect(posted).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it('does not repeat any other failure', async () => {
    const { $transaction, warn, notify } = setup();
    $transaction.mockRejectedValue(new Error('database down'));

    await notify();

    expect($transaction).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledTimes(1);
  });
});
