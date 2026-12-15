import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Subject, of, throwError } from 'rxjs';
import { CartService } from '../services/cart.service';
import {
  CheckoutState,
  CustomerApiService,
} from '../services/customer-api.service';
import { PayBillComponent } from './pay-bill.component';
import { markLeft, payerKey } from './payer-key';

const PAGE = 'https://checkout.example/pay';
const live = {
  providerLabel: 'Paystack',
  payerName: 'Ada',
  mine: true,
  checkoutUrl: PAGE,
  expiresAt: '',
};

const line = (id: string, over = {}) => ({
  id,
  menuItemName: 'Jollof',
  quantity: 2,
  subtotalKobo: 400000,
  orderStatus: 'delivered',
  ...over,
});
const tab = (...orders: object[]) => ({
  subtotalKobo: 400000,
  serviceChargeKobo: 70000,
  taxKobo: 30000,
  orders,
});

const bill = (over: Partial<CheckoutState> = {}): CheckoutState => ({
  amountKobo: 500000,
  currency: 'NGN',
  paid: false,
  ready: true,
  requested: null,
  methods: {
    online: [
      { id: 'paystack', label: 'Paystack' },
      { id: 'opay', label: 'OPay' },
    ],
    card: true,
    cash: true,
  },
  live: null,
  myLast: null,
  ...over,
});

describe('PayBillComponent', () => {
  const api = {
    getCheckout: vi.fn(),
    startCheckout: vi.fn(),
    checkCheckout: vi.fn(),
    cancelCheckout: vi.fn(),
    requestPayment: vi.fn(),
    markPaying: vi.fn(),
    getTabStatus: vi.fn(),
    callWaiter: vi.fn(),
  };
  let fixture: ComponentFixture<PayBillComponent>;
  let leave: ReturnType<typeof vi.fn>;
  const text = () => {
    fixture.detectChanges();
    return (fixture.nativeElement as HTMLElement).textContent ?? '';
  };
  const tap = (label: string) => {
    fixture.detectChanges();
    const buttons = Array.from<HTMLButtonElement>(
      fixture.nativeElement.querySelectorAll('button'),
    );
    const button = buttons.find((b) => b.textContent?.includes(label));
    if (!button) throw new Error(`No "${label}" button`);
    button.click();
    fixture.detectChanges();
  };
  const toMethods = () => {
    tap('Pay now');
    tap('Confirm bill');
  };
  const open = (state: CheckoutState) => {
    api.getCheckout.mockReturnValue(of(state));
    fixture = TestBed.createComponent(PayBillComponent);
    leave = vi.fn();
    Object.assign(fixture.componentInstance, {
      window: { location: { assign: leave } },
    });
    fixture.componentRef.setInput('tabId', 'tab-1');
    fixture.componentRef.setInput('code', 'A7KM3');
    fixture.detectChanges();
  };

  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
    sessionStorage.clear();
    Object.values(api).forEach((fn) => fn.mockReset());
    api.getTabStatus.mockReturnValue(of(tab(line('o-1'))));
    TestBed.configureTestingModule({
      providers: [{ provide: CustomerApiService, useValue: api }],
    });
  });
  afterEach(() => {
    fixture.destroy();
    vi.useRealTimers();
  });

  it('shows the bill first, then every way this restaurant accepts', () => {
    open(bill());
    expect(text()).not.toContain('Transfer');
    api.getTabStatus.mockReturnValue(
      of(
        tab(
          line('o-1'),
          line('o-2', { menuItemName: 'Suya', orderStatus: 'declined' }),
        ),
      ),
    );
    tap('Pay now');
    ['2 × Jollof', 'Service charge', 'VAT', 'Total to pay', '5,000'].forEach(
      (part) => expect(text()).toContain(part),
    );
    expect(text()).not.toContain('Suya');
    expect(text()).not.toContain('Transfer');

    tap('Confirm bill');
    ['Transfer / pay online', 'With Paystack, OPay', 'Card', 'Cash'].forEach(
      (way) => expect(text()).toContain(way),
    );
    open(bill({ methods: { online: [], card: false, cash: false } }));
    expect(text()).toContain('Please contact them with your code A7KM3');
  });

  it('asks for a second look when the bill changed while it was open', () => {
    open(bill());
    tap('Pay now');
    api.getCheckout.mockReturnValue(of(bill({ amountKobo: 620000 })));
    api.getTabStatus.mockReturnValue(of(tab(line('o-1'), line('o-2'))));
    tap('Confirm bill');
    expect(text()).toContain('Your bill has changed');
    expect(text()).toContain('6,200');
    expect(text()).not.toContain('Transfer');
    tap('Confirm bill');
    expect(text()).toContain('Transfer / pay online');
  });

  it('goes back to the bill when the total moves after it was confirmed', () => {
    open(bill());
    toMethods();
    tap('Card');
    api.getCheckout.mockReturnValue(of(bill({ amountKobo: 620000 })));
    fixture.componentRef.setInput('refresh', 1);
    expect(text()).toContain('Your bill has changed');
    expect(text()).toContain('6,200');
  });

  it('calls the waiter to the table when the bill is wrong', () => {
    const called = vi.fn();
    const cart = TestBed.inject(CartService);
    cart.setTableId('t-1');
    vi.spyOn(cart, 'branchId').mockReturnValue('b-1');
    api.callWaiter.mockReturnValue(of({}));
    open(bill());
    fixture.componentInstance.waiterCalled.subscribe(called);
    tap('Pay now');
    tap('Something is wrong');
    expect(api.callWaiter).toHaveBeenCalledWith('b-1', 't-1');
    expect(called).toHaveBeenCalledTimes(1);
    expect(text()).toContain('We have called your waiter');
  });

  it('gives a code instead of calling a waiter when there is no table', () => {
    open(bill());
    fixture.componentRef.setInput('takeaway', true);
    tap('Pay now');
    tap('Something is wrong');
    expect(api.callWaiter).not.toHaveBeenCalled();
    expect(text()).toContain('Give them your code A7KM3');
  });

  it('skips the list when there is only one gateway', () => {
    open(
      bill({
        methods: {
          online: [{ id: 'opay', label: 'OPay' }],
          card: true,
          cash: true,
        },
      }),
    );
    api.startCheckout.mockReturnValue(of({ checkoutUrl: PAGE }));
    toMethods();
    tap('Transfer');
    expect(api.startCheckout.mock.calls[0][3]).toBe('opay');
    expect(leave).toHaveBeenCalledWith(PAGE);
  });

  it('opens the payment page once, even when tapped twice', () => {
    open(bill());
    toMethods();
    tap('Transfer');
    const reply = new Subject<{ checkoutUrl: string }>();
    api.startCheckout.mockReturnValue(reply);
    tap('Paystack');
    fixture.componentInstance.payOnline('opay');
    reply.next({ checkoutUrl: PAGE });
    reply.complete();

    expect(api.startCheckout).toHaveBeenCalledTimes(1);
    expect(api.startCheckout).toHaveBeenCalledWith(
      'tab-1',
      'A7KM3',
      payerKey(),
      'paystack',
      undefined,
    );
    expect(leave).toHaveBeenCalledWith(PAGE);
  });

  it('never leaves for an address that is not secure', () => {
    open(bill());
    toMethods();
    tap('Transfer');
    api.startCheckout.mockReturnValue(
      of({ checkoutUrl: 'javascript:alert(1)' }),
    );
    tap('Paystack');
    expect(leave).not.toHaveBeenCalled();
  });

  it('says who is paying when another phone got there first', () => {
    open(bill());
    toMethods();
    tap('Transfer');
    api.startCheckout.mockReturnValue(
      throwError(() => ({
        status: 409,
        error: {
          meta: {
            code: 'PAYMENT_IN_PROGRESS',
            message: ['Ada is paying this bill.'],
          },
        },
      })),
    );
    api.getCheckout.mockReturnValue(
      of(bill({ live: { ...live, mine: false, checkoutUrl: null } })),
    );
    tap('OPay');
    expect(text()).toContain('Ada is paying this bill');
    expect(fixture.nativeElement.querySelector('button')).toBeNull();
  });

  it('checks by itself after coming back, and reports the payment once confirmed', () => {
    const paid = vi.fn();
    markLeft('A7KM3');
    vi.advanceTimersByTime(60000);
    api.checkCheckout.mockReturnValue(of(bill({ live })));
    open(bill({ live }));
    fixture.componentInstance.paid.subscribe(paid);
    expect(text()).toContain('Please do not pay again');

    api.checkCheckout.mockReturnValue(of(bill({ paid: true })));
    vi.advanceTimersByTime(4000);
    expect(paid).toHaveBeenCalledTimes(1);
    expect(text()).toContain('Payment received');
    vi.advanceTimersByTime(60000);
    expect(api.checkCheckout).toHaveBeenCalledTimes(2);
  });

  it('stops waiting after a minute and lets the guest continue or stop', () => {
    markLeft('A7KM3');
    vi.advanceTimersByTime(60000);
    api.checkCheckout.mockReturnValue(of(bill({ live })));
    open(bill({ live }));
    vi.advanceTimersByTime(70000);
    expect(text()).toContain('Your payment is not finished yet');

    tap('Continue payment');
    expect(leave).toHaveBeenCalledWith(PAGE);
    api.cancelCheckout.mockReturnValue(of(bill()));
    tap('Stop and choose another way');
    expect(text()).toContain('Pay now');
  });

  it('keeps the bill held and says why when a payment cannot be stopped', () => {
    open(bill({ live }));
    api.cancelCheckout.mockReturnValue(
      throwError(() => ({
        status: 503,
        error: {
          meta: {
            code: 'PROVIDER_UNAVAILABLE',
            message: ['We could not reach Paystack.'],
          },
        },
      })),
    );
    tap('Stop and choose another way');
    expect(text()).toContain('We could not reach Paystack.');
    expect(text()).toContain('Continue payment');
  });

  it('tells staff about card only once confirmed, and allows a change of mind', () => {
    open(bill());
    toMethods();
    tap('Card');
    expect(api.requestPayment).not.toHaveBeenCalled();
    api.requestPayment.mockReturnValue(of({}));
    api.getCheckout.mockReturnValue(of(bill({ requested: 'card' })));
    tap('Confirm');
    expect(api.requestPayment).toHaveBeenCalledWith('tab-1', 'A7KM3', 'card');
    expect(text()).toContain(
      'Please wait for your waiter to confirm your payment',
    );

    tap('Pay another way');
    expect(text()).toContain('Transfer / pay online');
    tap('Close');
    expect(text()).toContain('Please wait for your waiter');
  });

  it('never invites a second payment when staff must sort out the first', () => {
    open(
      bill({
        myLast: {
          status: 'review',
          amountKobo: 400000,
          at: new Date().toISOString(),
        },
      }),
    );
    expect(text()).toContain('4,000');
    expect(text()).toContain('Please do not pay again');
    expect(fixture.nativeElement.querySelector('button')).toBeNull();
  });

  it('looks again when told something changed', () => {
    open(bill());
    api.getCheckout.mockReturnValue(
      of(bill({ live: { ...live, mine: false } })),
    );
    fixture.componentRef.setInput('refresh', 1);
    fixture.detectChanges();
    expect(text()).toContain('Ada is paying this bill');
  });
});
