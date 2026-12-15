import { TestBed } from '@angular/core/testing';
import { CartService, MAX_ITEM_QUANTITY } from './cart.service';

describe('CartService', () => {
  let cart: CartService;

  beforeEach(() => {
    sessionStorage.clear();
    cart = TestBed.inject(CartService);
  });

  it('keeps one key for a retried checkout and starts a new one when the cart changes', () => {
    cart.addItem('m-1', 'Jollof', 350000);
    const first = cart.orderAttemptKey();
    expect(first).toMatch(/^[0-9a-f]{32}$/);
    expect(cart.orderAttemptKey()).toBe(first);

    cart.addItem('m-1', 'Jollof', 350000);
    expect(cart.orderAttemptKey()).not.toBe(first);
  });

  it('treats the same dishes ordered again after a success as a new order', () => {
    cart.addItem('m-1', 'Jollof', 350000);
    const first = cart.orderAttemptKey();
    cart.clearCart();
    cart.addItem('m-1', 'Jollof', 350000);
    expect(cart.orderAttemptKey()).not.toBe(first);
  });

  it('stops at the largest quantity the backend accepts', () => {
    cart.addItem('m-1', 'Jollof', 350000);
    cart.updateQuantity(cart.items()[0].lineId, 900);
    cart.addItem('m-1', 'Jollof', 350000);
    expect(cart.items()[0].quantity).toBe(MAX_ITEM_QUANTITY);
  });

  it('shows both decimals unless the amount is whole', () => {
    expect(cart.formatKobo(57750)).toBe('₦577.50');
    expect(cart.formatKobo(770000)).toBe('₦7,700');
  });

  describe('special requests', () => {
    const plates = () => cart.items().map(i => [i.quantity, i.notes ?? '']);

    it('puts a request on one plate and leaves the others plain', () => {
      for (let i = 0; i < 3; i++) cart.addItem('m-1', 'Jollof', 350000);
      const { lineId } = cart.items()[0];
      cart.setNotes(lineId, 'No onions');
      cart.setPlates(lineId, 1);
      expect(plates()).toEqual([[1, 'No onions'], [2, '']]);
      expect(cart.maxPlates(lineId)).toBe(3);
      expect(cart.totalKobo()).toBe(1050000);

      cart.setPlates(lineId, 3);
      expect(plates()).toEqual([[3, 'No onions']]);
    });

    it('does not put an earlier request on a plate added later', () => {
      cart.addItem('m-1', 'Jollof', 350000);
      cart.setNotes(cart.items()[0].lineId, 'No onions');
      cart.addItem('m-1', 'Jollof', 350000);
      expect(plates()).toEqual([[1, 'No onions'], [1, '']]);
    });

    it('joins lines again once their requests match', () => {
      cart.addItem('m-1', 'Jollof', 350000);
      const { lineId } = cart.items()[0];
      cart.setNotes(lineId, 'No onions');
      cart.addItem('m-1', 'Jollof', 350000);
      cart.setNotes(lineId, '');
      cart.tidyLines();
      expect(plates()).toEqual([[2, '']]);
    });

    it('treats a changed request as a new order attempt', () => {
      cart.addItem('m-1', 'Jollof', 350000);
      const first = cart.orderAttemptKey();
      cart.setNotes(cart.items()[0].lineId, 'No onions');
      expect(cart.orderAttemptKey()).not.toBe(first);
    });

    it('opens a cart saved before requests existed', () => {
      sessionStorage.setItem('serveiq_cart_items', JSON.stringify([{ menuItemId: 'm-1', name: 'Jollof', priceKobo: 100, quantity: 2 }]));
      TestBed.resetTestingModule();
      const reopened = TestBed.inject(CartService);
      reopened.updateQuantity(reopened.items()[0].lineId, 3);
      expect(reopened.itemCount()).toBe(3);
    });
  });
});
