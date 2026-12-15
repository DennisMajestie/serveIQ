import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Subject, of, throwError } from 'rxjs';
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
    TestBed.configureTestingModule({
      providers: [{ provide: CustomerApiService, useValue: api }],
    });
  });
  afterEach(() => {
    fixture.destroy();
    vi.useRealTimers();
  });

  it('shows the amount and every way this restaurant accepts', () => {
    open(bill());
    expect(text()).toContain('5,000');
    [
      'Pay online with Paystack',
      'Pay online with OPay',
      'Pay by card',
      'Pay with cash',
    ].forEach((way) => expect(text()).toContain(way));
    open(bill({ methods: { online: [], card: false, cash: false } }));
    expect(text()).toContain('Please contact them with your code A7KM3');
  });

  it('opens the payment page once, even when tapped twice', () => {
    open(bill());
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
    api.startCheckout.mockReturnValue(
      of({ checkoutUrl: 'javascript:alert(1)' }),
    );
    tap('Paystack');
    expect(leave).not.toHaveBeenCalled();
  });

  it('says who is paying when another phone got there first', () => {
    open(bill());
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
    expect(text()).toContain('Pay with cash');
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

  it('tells staff about card and cash, and allows a change of mind', () => {
    open(bill());
    api.requestPayment.mockReturnValue(of({}));
    api.getCheckout.mockReturnValue(of(bill({ requested: 'card' })));
    tap('Pay by card');
    expect(api.requestPayment).toHaveBeenCalledWith('tab-1', 'A7KM3', 'card');
    expect(text()).toContain('Staff know you want to pay by card');

    tap('Pay another way');
    expect(text()).toContain('Pay online with Paystack');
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
