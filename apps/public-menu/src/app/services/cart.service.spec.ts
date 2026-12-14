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
    cart.updateQuantity('m-1', 900);
    cart.addItem('m-1', 'Jollof', 350000);
    expect(cart.items()[0].quantity).toBe(MAX_ITEM_QUANTITY);
  });

  it('shows both decimals unless the amount is whole', () => {
    expect(cart.formatKobo(57750)).toBe('₦577.50');
    expect(cart.formatKobo(770000)).toBe('₦7,700');
  });
});
