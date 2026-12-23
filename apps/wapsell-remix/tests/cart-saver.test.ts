import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { stubBrowser } from './helpers/browser';

type Saver = typeof import('~/utils/cart-saver');

/** A save that ends when the test says. */
function slow() {
  let end = () => {};
  const save = vi.fn(() => new Promise<void>((done) => (end = done)));
  return { save, end: () => end() };
}

// OR-B4-063 — the newest cart is the one that stays saved, whatever the connection does.
describe('saving the carts', () => {
  let browser: ReturnType<typeof stubBrowser>;
  let saver: Saver;

  beforeEach(async () => {
    vi.useFakeTimers();
    browser = stubBrowser();
    vi.resetModules();
    saver = await import('~/utils/cart-saver');
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('waits until the cart stops changing and sends only the newest', async () => {
    const [first, second] = [vi.fn(async () => {}), vi.fn(async () => {})];
    saver.saveSoon('pan', first);
    await vi.advanceTimersByTimeAsync(300);
    saver.saveSoon('pan', second);
    expect(saver.isSaving('pan')).toBe(true);
    await vi.advanceTimersByTimeAsync(300);
    expect(second).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(100);
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
    expect(saver.isSaving('pan')).toBe(false);
  });

  it('never has two of the same store on their way', async () => {
    const [first, second] = [slow(), slow()];
    saver.saveSoon('pan', first.save, 0);
    await vi.advanceTimersByTimeAsync(0);
    saver.saveSoon('pan', second.save, 0);
    await vi.advanceTimersByTimeAsync(50);
    expect(first.save).toHaveBeenCalledTimes(1);
    expect(second.save).not.toHaveBeenCalled();
    first.end();
    await vi.advanceTimersByTimeAsync(0);
    expect(second.save).toHaveBeenCalledTimes(1);
    expect(saver.isSaving('pan')).toBe(true);
    second.end();
    await vi.advanceTimersByTimeAsync(0);
    expect(saver.isSaving('pan')).toBe(false);
  });

  it('goes on after one that failed', async () => {
    const good = vi.fn(async () => {});
    saver.saveSoon('pan', () => Promise.reject(new Error('sin señal')), 0);
    await saver.saveNow('pan');
    saver.saveSoon('pan', good, 0);
    await saver.saveNow('pan');
    expect(good).toHaveBeenCalledTimes(1);
    await expect(saver.saveNow('otra')).resolves.toBeUndefined();
  });

  it('lets the next screen wait for all of them, but not forever', async () => {
    const stuck = slow();
    const quick = vi.fn(async () => {});
    saver.saveSoon('pan', stuck.save);
    saver.saveSoon('agua', quick);
    const waited = vi.fn();
    void saver.saveAll().then(waited);
    await vi.advanceTimersByTimeAsync(3900);
    expect(quick).toHaveBeenCalledTimes(1);
    expect(waited).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(200);
    expect(waited).toHaveBeenCalledTimes(1);
  });

  it('does not make anyone wait with nothing to save', async () => {
    await expect(saver.saveAll()).resolves.toBeUndefined();
  });

  it('sends what was waiting when the app closes', async () => {
    const save = vi.fn(async () => {});
    saver.saveSoon('pan', save);
    browser.emit('pagehide');
    expect(save).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1000);
    expect(save).toHaveBeenCalledTimes(1);
  });
});
