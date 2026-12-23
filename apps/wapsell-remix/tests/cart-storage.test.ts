import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MAX_LINES, mergeCarts, type CartLine } from '~/utils/store';
import { stubBrowser } from './helpers/browser';

type Storage = typeof import('~/utils/cart-storage');

const bread = { productoId: 'pan', nombre: 'Pan', precio: '100', foto: null, tienda: 'Panadería' };
const line = (productoId: string, cantidad: number, more: Partial<CartLine> = {}): CartLine => ({ productoId, nombre: productoId, precio: '10', cantidad, ...more });

// OR-B4-063 — the cart as the browser keeps it, on top of what the account has saved.
describe('the cart in this browser', () => {
  let browser: ReturnType<typeof stubBrowser>;
  let cart: Storage;

  beforeEach(async () => {
    browser = stubBrowser();
    vi.resetModules();
    cart = await import('~/utils/cart-storage');
  });
  afterEach(() => vi.unstubAllGlobals());

  it('adds one with each «+», without entering the store', () => {
    expect(cart.addOne('panaderia', bread)).toBe(true);
    expect(cart.addOne('panaderia', { ...bread, precio: '120' })).toBe(true);
    expect(cart.addOne('panaderia', { ...bread, presentacionId: 'docena', presentacion: 'Docena', factor: 12 })).toBe(true);
    expect(cart.addOne('kiosco', line('agua', 0))).toBe(true);
    expect(cart.readStoredCart('panaderia')).toEqual([
      { ...bread, precio: '120', cantidad: 2, sumar: true },
      { ...bread, presentacionId: 'docena', presentacion: 'Docena', factor: 12, cantidad: 1, sumar: true },
    ]);
    expect(cart.storedCarts().map(({ slug }) => slug)).toEqual(['panaderia', 'kiosco']);
    expect(cart.cartSummary()).toEqual({ count: 4, byProduct: { pan: 3, agua: 1 } });
  });

  it('says so when it cannot keep one more', () => {
    cart.writeStoredCart('lleno', Array.from({ length: MAX_LINES }, (_, i) => line(`p${i}`, 1)));
    expect(cart.addOne('lleno', bread)).toBe(false);
    // One more of something that already is there still fits.
    expect(cart.addOne('lleno', line('p3', 0))).toBe(true);
    browser.blocked.writes = true;
    expect(cart.addOne('panaderia', bread)).toBe(false);
    expect(cart.readStoredCart('panaderia')).toEqual([]);
  });

  it('forgets what cannot be read', () => {
    browser.kept.set('wapsell-cart:rota', 'no json');
    browser.kept.set('wapsell-cart:rara', '[null,{"productoId":"a","cantidad":0},{"productoId":"b","cantidad":2}]');
    expect(cart.readStoredCart('rota')).toEqual([]);
    expect(cart.readStoredCart('rara')).toEqual([{ productoId: 'b', cantidad: 2 }]);
    browser.kept.set('wapsell-cart-cuenta', '"otra cosa"');
    expect(cart.cartSummary().count).toBe(2);
  });

  it('counts the account and this browser together, as they will be joined', () => {
    cart.setCartOwner('ana');
    expect(cart.knowsAccount()).toBe(false);
    cart.rememberAccount([
      { slug: 'panaderia', lineas: [{ productoId: 'pan', presentacionId: null, cantidad: 2 }, { productoId: 'pan', presentacionId: 'docena', cantidad: 1 }] },
      { slug: 'kiosco', lineas: [{ productoId: 'queso', cantidad: 0.25 }] },
    ]);
    expect(cart.knowsAccount()).toBe(true);
    // A quarter of a kilo is one product.
    expect(cart.cartSummary()).toEqual({ count: 4, byProduct: { pan: 3, queso: 1 } });

    // «+» adds to what the account has; a quantity chosen on a cart screen replaces it.
    cart.addOne('panaderia', bread);
    expect(cart.cartSummary().byProduct.pan).toBe(4);
    cart.writeStoredCart('panaderia', [line('pan', 1)]);
    expect(cart.cartSummary().byProduct.pan).toBe(2);
    expect(mergeCarts(cart.readStoredCart('panaderia'), [line('pan', 2)])).toEqual([line('pan', 1)]);
  });

  it('counts the account only for its owner', () => {
    cart.setCartOwner('ana');
    cart.rememberStore('panaderia', [line('pan', 5)]);
    cart.addOne('kiosco', line('agua', 0));
    expect(cart.cartSummary().count).toBe(6);
    cart.setCartOwner('beto');
    expect(cart.cartSummary()).toEqual({ count: 1, byProduct: { agua: 1 } });
    cart.setCartOwner(null);
    expect(cart.cartSummary().count).toBe(1);
    // Nobody signed in: nothing is remembered as an account's.
    cart.rememberStore('panaderia', [line('pan', 9)]);
    cart.setCartOwner('ana');
    expect(cart.cartSummary().byProduct.pan).toBe(5);
  });

  it('counts one more when it goes straight to the account', () => {
    cart.setCartOwner('ana');
    cart.rememberStore('panaderia', [line('pan', 2)]);
    cart.rememberAdded('panaderia', { productoId: 'pan', presentacionId: null });
    cart.rememberAdded('kiosco', { productoId: 'agua' });
    expect(cart.cartSummary()).toEqual({ count: 4, byProduct: { pan: 3, agua: 1 } });
    // A quantity this browser had not saved yet would undo it.
    cart.writeStoredCart('panaderia', [line('pan', 7), line('masa', 1, { sumar: true })]);
    cart.rememberAdded('panaderia', { productoId: 'pan' });
    cart.rememberAdded('panaderia', { productoId: 'masa' });
    expect(cart.readStoredCart('panaderia')).toEqual([line('pan', 8), line('masa', 1, { sumar: true })]);
    expect(cart.cartSummary().byProduct).toEqual({ pan: 8, masa: 2, agua: 1 });
  });

  it('does not let an answer undo what changed here while it was on its way', () => {
    cart.setCartOwner('ana');
    cart.rememberStore('kiosco', [line('agua', 1)]);
    const asked = cart.accountCounts();
    // The store's cart is saved right after the account was asked: the answer does not have it.
    cart.rememberStore('panaderia', [line('pan', 3)]);
    cart.rememberAccount([{ slug: 'kiosco', lineas: [line('agua', 2)] }, { slug: 'panaderia', lineas: [] }], asked);
    expect(cart.knowsAccount()).toBe(true);
    expect(cart.cartSummary().byProduct).toEqual({ agua: 2, pan: 3 });
    // Asked again with nothing changing meanwhile, the answer is the truth.
    cart.rememberAccount([{ slug: 'kiosco', lineas: [line('agua', 2)] }], cart.accountCounts());
    expect(cart.cartSummary().byProduct).toEqual({ agua: 2 });
  });

  it('drops what was saved, unless a «+» came in meanwhile', () => {
    const sent = [line('pan', 3)];
    cart.writeStoredCart('panaderia', sent);
    cart.settleStoredCart('panaderia', sent);
    expect(browser.kept.has('wapsell-cart:panaderia')).toBe(false);

    cart.writeStoredCart('panaderia', sent);
    cart.addOne('panaderia', line('pan', 0));
    cart.settleStoredCart('panaderia', sent);
    expect(cart.readStoredCart('panaderia')).toEqual([line('pan', 4)]);

    // A visitor's stays here, with the price of today.
    const now = cart.readStoredCart('panaderia');
    cart.settleStoredCart('panaderia', now, [line('pan', 4, { precio: '12' })]);
    expect(cart.readStoredCart('panaderia')).toEqual([line('pan', 4, { precio: '12' })]);
  });

  it('tells every screen, also of a change in another tab', () => {
    const seen = vi.fn();
    const stop = cart.onCartChange(seen);
    cart.addOne('panaderia', bread);
    expect(seen).toHaveBeenCalledTimes(1);
    const before = cart.cartSummary();
    expect(cart.cartSummary()).toBe(before);
    browser.kept.set('wapsell-cart:kiosco', JSON.stringify([line('agua', 2)]));
    browser.emit('storage');
    expect(seen).toHaveBeenCalledTimes(2);
    expect(cart.cartSummary().count).toBe(3);
    stop();
    browser.emit('storage');
    expect(seen).toHaveBeenCalledTimes(2);
  });
});
