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

describe('StatusPageComponent', () => {
  const api = { getTabStatus: vi.fn(), getPaymentStatus: vi.fn() };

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
    api.getPaymentStatus.mockReset().mockReturnValue(NEVER);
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
    api.getPaymentStatus.mockReturnValue(of({ paymentStatus: 'pending_cash' }));
    const fixture = open();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Staff know you want to pay cash');
  });

  it('asks for no money when the restaurant turned down everything', () => {
    api.getTabStatus.mockReturnValue(of(tab('open', 'declined')));
    const fixture = open();
    fixture.detectChanges();
    expect(fixture.componentInstance.step()).toBe('declined');
    expect(fixture.nativeElement.querySelector('.pay-btn')).toBeNull();
  });
});
