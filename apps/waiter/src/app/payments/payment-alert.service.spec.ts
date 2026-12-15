import { TestBed } from '@angular/core/testing';
import {
  AuthService,
  BusinessApiService,
  CheckoutApiService,
} from '@serveiq/shared/data-access';
import { of } from 'rxjs';
import { Router } from '@angular/router';
import { WaiterCallAlertService } from '../waiter-calls/waiter-call-alert.service';
import { PaymentAlertComponent } from './payment-alert.component';
import { PaymentAlertService } from './payment-alert.service';
import { PaymentCheckService } from './payment-check.service';

describe('Payment alerts', () => {
  const requests = vi.fn();
  const completeOrder = vi.fn();
  const router = { url: '/tables', navigate: vi.fn() };
  const ask = (over: object = {}) =>
    ({
      kind: 'requested',
      groupKey: 'tab-5',
      tabId: 'tab-5',
      place: 'Table 5',
      method: 'card',
      amountKobo: 500000,
      waiterId: 'me',
      ...over,
    }) as any;
  let role = 'waiter';
  let service: PaymentAlertService;
  const places = () => service.requests().map((r) => r.place);
  const screen = () => {
    const fixture = TestBed.createComponent(PaymentAlertComponent);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  };

  beforeEach(() => {
    vi.useFakeTimers();
    [requests, completeOrder, router.navigate].forEach((m) => m.mockReset());
    role = 'waiter';
    router.url = '/tables';
    requests.mockReturnValue(of([]));
    TestBed.configureTestingModule({
      providers: [
        { provide: CheckoutApiService, useValue: { requests } },
        { provide: AuthService, useValue: { getTokenRole: () => role } },
        {
          provide: BusinessApiService,
          useValue: { getBusiness: () => of({ currency: 'NGN' }) },
        },
        { provide: PaymentCheckService, useValue: { completeOrder } },
        {
          provide: WaiterCallAlertService,
          useValue: { alertVisible: () => false },
        },
        { provide: Router, useValue: router },
      ],
    });
    service = TestBed.inject(PaymentAlertService);
  });
  afterEach(() => vi.useRealTimers());

  it('finds requests made while the app was closed, for this waiter only', () => {
    requests.mockReturnValue(
      of([
        ask(),
        ask({ groupKey: 'tab-6', place: 'Table 6', waiterId: 'someone' }),
        ask({
          groupKey: 'SVQ',
          tabId: null,
          place: 'Order SVQ',
          waiterId: null,
        }),
      ]),
    );
    service.start('me');
    expect(places()).toEqual(['Table 5', 'Order SVQ']);
    role = 'supervisor';
    service.start('me');
    expect(places()).toContain('Table 6');
  });

  it('never asks the kitchen', () => {
    role = 'chef';
    service.start('me');
    service.onUpdate(ask());
    expect(requests).not.toHaveBeenCalled();
    expect(places()).toEqual([]);
  });

  it('shows one alert per table, and opens the right payment', () => {
    service.start('me');
    service.onUpdate(ask({ method: 'cash' }));
    service.onUpdate(ask());
    const host = screen();
    expect(host.querySelectorAll('[role=alert]')).toHaveLength(1);
    expect(host.textContent).toContain('Table 5 wants to pay by card');
    expect(host.textContent).toContain('5,000');
    host.querySelector<HTMLButtonElement>('.pa-go')?.click();
    expect(router.navigate).toHaveBeenCalledWith(['/tabs/payment', 'tab-5'], {
      queryParams: { method: 'card' },
    });

    router.url = '/tabs/payment/tab-5?method=card';
    expect(screen().querySelector('[role=alert]')).toBeNull();
  });

  it('completes an order without a table from the alert', async () => {
    service.start('me');
    service.onUpdate(ask({ groupKey: 'SVQ', tabId: null, waiterId: null }));
    completeOrder.mockResolvedValue(true);
    screen().querySelector<HTMLButtonElement>('.pa-go')?.click();
    await vi.waitFor(() => expect(places()).toEqual([]));
  });

  it('clears the request and says so when the guest pays online', () => {
    service.start('me');
    service.onUpdate(ask());
    service.onUpdate(ask({ kind: 'paid', method: 'online', payerName: 'Ada' }));
    expect(places()).toEqual([]);
    expect(screen().textContent).toContain('Table 5 has paid');
    screen().querySelector<HTMLButtonElement>('.pa-go')?.click();
    expect(router.navigate).toHaveBeenCalledWith(['/tabs/receipt', 'tab-5']);
    expect(service.notice()).toBeNull();

    service.onUpdate(ask({ kind: 'paid', method: 'online' }));
    vi.advanceTimersByTime(30000);
    expect(service.notice()).toBeNull();

    service.onUpdate(
      ask({ kind: 'paid', method: 'online', waiterId: 'someone' }),
    );
    expect(service.notice()).toBeNull();
    service.onUpdate(ask({ kind: 'review', method: 'online' }));
    expect(service.notice()?.warning).toBe(true);
  });

  it('stops asking once any member of staff has taken the money', () => {
    service.start('me');
    service.onUpdate(ask());
    service.onBill({ tabId: 'tab-5', status: 'pending' });
    expect(places()).toEqual(['Table 5']);
    service.onBill({ tabId: 'tab-5', status: 'paid' });
    expect(places()).toEqual([]);
  });

  it('brings a hidden request back while the guest still waits', () => {
    service.start('me');
    service.onUpdate(ask());
    requests.mockReturnValue(of([ask()]));
    service.snooze(service.requests()[0]);
    service.start('me');
    expect(places()).toEqual([]);
    vi.advanceTimersByTime(2 * 60 * 1000);
    expect(places()).toEqual(['Table 5']);
  });

  it('forgets everything on logout', () => {
    service.start('me');
    service.onUpdate(ask());
    service.stop();
    expect(places()).toEqual([]);
  });
});
