import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ENVIRONMENT_CONFIG, PublicAdsApiService } from '@serveiq/shared/data-access';
import { NEVER, of, throwError } from 'rxjs';
import { CustomerApiService } from '../services/customer-api.service';
import { StatusPageComponent } from './status-page.component';

vi.mock('socket.io-client', () => ({
  io: () => ({ on: vi.fn(), emit: vi.fn(), removeAllListeners: vi.fn(), disconnect: vi.fn() }),
}));

const CODE = 'SVQ-A7KM-3PX';

const tab = (status: string, ...orderStatuses: string[]) => ({
  id: CODE,
  status,
  tabType: 'takeaway',
  pickupMode: 'self',
  trackingCode: CODE,
  currency: 'NGN',
  totalKobo: 100000,
  subtotalKobo: 100000,
  orders: orderStatuses.map((orderStatus, i) => ({
    id: `o-${i}`,
    menuItemName: 'Jollof',
    quantity: 1,
    subtotalKobo: 100000,
    orderStatus,
  })),
});

const bill = (over: object) => ({
  amountKobo: 100000,
  currency: 'NGN',
  paid: false,
  ready: true,
  requested: null,
  methods: { online: [], card: true, cash: true },
  live: null,
  myLast: null,
  ...over,
});

describe('StatusPageComponent', () => {
  const api = { getTabStatus: vi.fn(), getCheckout: vi.fn(), getReceipt: vi.fn() };

  const open = () => {
    const fixture = TestBed.createComponent(StatusPageComponent);
    fixture.detectChanges();
    return fixture;
  };

  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
    sessionStorage.clear();
    sessionStorage.setItem('serveiq_tab_id', CODE);
    sessionStorage.setItem('serveiq_tracking_code', CODE);
    api.getTabStatus.mockReset();
    api.getCheckout.mockReset().mockReturnValue(NEVER);
    api.getReceipt.mockReset().mockReturnValue(NEVER);
    HTMLDialogElement.prototype.showModal ??= vi.fn();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: CustomerApiService, useValue: api },
        { provide: PublicAdsApiService, useValue: { getAds: () => of([]) } },
        { provide: ENVIRONMENT_CONFIG, useValue: { apiUrl: 'http://test' } },
      ],
    });
  });

  afterEach(() => vi.useRealTimers());

  it('keeps refreshing after a failure, waiting longer each time', () => {
    api.getTabStatus.mockReturnValue(throwError(() => ({ status: 0 })));
    const page = open().componentInstance;
    expect(page.offline()).toBe(true);

    vi.advanceTimersByTime(15000);
    expect(api.getTabStatus).toHaveBeenCalledTimes(1);
    api.getTabStatus.mockReturnValue(of(tab('open', 'preparing')));
    vi.advanceTimersByTime(1000);

    expect(page.offline()).toBe(false);
    expect(page.step()).toBe('preparing');
  });

  it('notices a payment without the live channel, and never asks to pay twice', () => {
    api.getTabStatus.mockReturnValue(of(tab('open', 'pending_payment_approval', 'pending_payment_approval')));
    const page = open().componentInstance;
    expect(page.step()).toBe('payment');

    // Paid, with one dish already handed over and one still cooking.
    api.getTabStatus.mockReturnValue(of(tab('paid', 'delivered', 'preparing')));
    vi.advanceTimersByTime(8000);
    expect(page.moneyTaken()).toBe(true);
    expect(page.step()).toBe('preparing');
  });

  it('asks for a review once, after the food has arrived', () => {
    api.getTabStatus.mockReturnValue(of(tab('paid', 'preparing')));
    const fixture = open();
    vi.advanceTimersByTime(5000);
    expect(fixture.componentInstance.showReviewModal()).toBe(false);

    api.getTabStatus.mockReturnValue(of(tab('paid', 'delivered')));
    vi.advanceTimersByTime(8000);
    fixture.detectChanges();
    vi.advanceTimersByTime(3000);
    expect(fixture.componentInstance.showReviewModal()).toBe(true);
    fixture.destroy();

    const again = open();
    vi.advanceTimersByTime(5000);
    expect(again.componentInstance.showReviewModal()).toBe(false);
  });

  it('remembers a cash request after a reload', () => {
    api.getTabStatus.mockReturnValue(of(tab('open', 'delivered')));
    api.getCheckout.mockReturnValue(of(bill({ requested: 'cash' })));
    const fixture = open();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('They know you want to pay by cash');
  });

  it('says the money arrived while takeaway is still being made', () => {
    api.getTabStatus.mockReturnValue(of(tab('open', 'pending_payment_approval')));
    api.getCheckout.mockReturnValue(of(bill({ paid: true })));
    const fixture = open();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('There is nothing more to pay');
    expect(fixture.nativeElement.querySelector('app-pay-bill')).toBeNull();
  });

  it('opens the receipt when the payment lands, and asks for a review after it', () => {
    api.getTabStatus.mockReturnValue(of(tab('open', 'delivered')));
    const fixture = open();
    api.getTabStatus.mockReturnValue(of(tab('paid', 'delivered')));
    vi.advanceTimersByTime(8000);
    fixture.detectChanges();
    const page = fixture.componentInstance;
    expect(fixture.nativeElement.querySelector('app-receipt')).not.toBeNull();
    vi.advanceTimersByTime(5000);
    expect(page.showReviewModal()).toBe(false);

    page.receiptOpen.set(false);
    fixture.detectChanges();
    vi.advanceTimersByTime(3000);
    expect(page.showReviewModal()).toBe(true);
    expect(fixture.nativeElement.textContent).toContain('View receipt');
  });

  it('opens the receipt for a guest whose payment was confirmed before they got back', () => {
    localStorage.setItem(`serveiq_paying_${CODE}`, String(Date.now() - 60000));
    api.getTabStatus.mockReturnValue(of(tab('paid', 'preparing')));
    expect(open().componentInstance.receiptOpen()).toBe(true);
    // Opening an old order again is not news.
    expect(open().componentInstance.receiptOpen()).toBe(false);
  });

  it('asks for no money when the restaurant turned down everything', () => {
    api.getTabStatus.mockReturnValue(of(tab('open', 'declined')));
    const fixture = open();
    fixture.detectChanges();
    expect(fixture.componentInstance.step()).toBe('declined');
    expect(fixture.nativeElement.querySelector('app-pay-bill')).toBeNull();
  });
});
