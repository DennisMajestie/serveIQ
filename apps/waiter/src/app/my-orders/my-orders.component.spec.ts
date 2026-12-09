import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import {
  OrdersApiService,
  TabsApiService,
  AuthService,
  RealtimeSocketService,
} from '@serveiq/shared/data-access';
import { CurrencyContextService } from '../services/currency-context.service';
import {
  MyOrdersComponent,
  isCurrentSession,
  ACTIVE_SESSION_WINDOW_MS,
} from './my-orders.component';

describe('MyOrdersComponent current-session filter', () => {
  const now = Date.now();
  const recent = new Date(now - 60_000).toISOString();
  const stale = new Date(now - 30 * 24 * 60 * 60 * 1000).toISOString();

  it('treats only recent, non-future timestamps as current', () => {
    expect(isCurrentSession(recent, now)).toBe(true);
    expect(isCurrentSession(stale, now)).toBe(false);
    expect(isCurrentSession('not-a-date', now)).toBe(false);
    expect(isCurrentSession(new Date(now + 60_000).toISOString(), now)).toBe(false);
    expect(ACTIVE_SESSION_WINDOW_MS).toBe(24 * 60 * 60 * 1000);
  });

  it('drops stale active groups and stale tabs from the list', async () => {
    const ordersApi = {
      getActiveOrders: vi.fn().mockReturnValue(
        of([
          { tabId: 'recent-group', createdAt: recent, items: [] },
          { tabId: 'stale-group', createdAt: stale, items: [] },
        ]),
      ),
    };
    const tabsApi = {
      getAllTabs: vi.fn().mockReturnValue(
        of([
          { id: 'recent-tab', waiterId: 'w-1', opened_at: recent, status: 'open' },
          { id: 'stale-tab', waiterId: 'w-1', opened_at: stale, status: 'billed' },
          { id: 'other-waiter', waiterId: 'w-2', opened_at: recent, status: 'open' },
        ]),
      ),
    };
    const token = `x.${btoa(JSON.stringify({ userId: 'w-1' }))}.y`;
    const authService = { getToken: vi.fn().mockReturnValue(token) };
    const socket = { emit: vi.fn(), on: vi.fn(), off: vi.fn() };
    const realtime = {
      connect: vi.fn().mockResolvedValue(socket),
      disconnect: vi.fn(),
    };
    const currency = { formatKobo: vi.fn((n: number) => String(n)) };

    await TestBed.configureTestingModule({
      imports: [MyOrdersComponent],
      providers: [
        { provide: OrdersApiService, useValue: ordersApi },
        { provide: TabsApiService, useValue: tabsApi },
        { provide: AuthService, useValue: authService },
        { provide: RealtimeSocketService, useValue: realtime },
        { provide: CurrencyContextService, useValue: currency },
        provideRouter([]),
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(MyOrdersComponent);
    const component = fixture.componentInstance;
    component.loadOrders();

    expect(component.orders().map((group) => group.tabId)).toEqual([
      'recent-group',
      'recent-tab',
    ]);

    const item = {
      id: 'i-1',
      menuItemId: 'm-1',
      menuItemName: 'Item',
      quantity: 1,
      unitPriceKobo: 100,
      subtotalKobo: 100,
      orderStatus: 'out_for_delivery',
      timerEndsAt: new Date(Date.now() + 125000).toISOString(),
    } as any;
    expect(component.itemRemainingSeconds(item)).toBeGreaterThan(0);
    expect(component.itemCountdownLabel(item)).toMatch(/^\d{2}:\d{2}$/);
  });
});
