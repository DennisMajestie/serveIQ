import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import {
  AuthService,
  BranchesApiService,
  MenuApiService,
  OrdersApiService,
  RealtimeSocketService,
  StaffAwardsApiService,
} from '@serveiq/shared/data-access';
import { of, throwError } from 'rxjs';
import { ChefComponent } from './chef.component';
import { KitchenSoundService } from './kitchen-sound.service';

describe('Chef screen', () => {
  const api = {
    getPreparing: vi.fn(),
    getReadyForPickup: vi.fn(),
    getKitchenCrew: vi.fn(),
    getChefHistory: vi.fn(),
    acceptOrder: vi.fn(),
    bumpOrder: vi.fn(),
  };
  const getMenuItem = vi.fn();
  const getFeatureFlags = vi.fn();
  const sound = {
    muted: () => false,
    blocked: () => false,
    canSpeak: true,
    newOrder: vi.fn(),
    hurry: vi.fn(),
    say: vi.fn(),
    unlock: vi.fn(),
    close: vi.fn(),
  };
  let fixture: ComponentFixture<ChefComponent>;
  let el: HTMLElement;

  const dish = (over: object = {}) => ({
    id: 'a',
    menuItemId: 'jollof',
    menuItemName: 'Jollof',
    quantity: 2,
    orderStatus: 'assigned_to_department',
    createdAt: new Date().toISOString(),
    ...over,
  });
  const cooking = (over: object = {}) =>
    dish({
      orderStatus: 'preparing',
      timerStartedAt: new Date().toISOString(),
      timerEndsAt: new Date(Date.now() + 600_000).toISOString(),
      ...over,
    });
  const group = (items: object[], over: object = {}) => ({
    tabId: 'tab-1',
    tabType: 'dine_in',
    tableNumber: '5',
    items,
    ...over,
  });
  const lane = (name: string) => el.querySelector<HTMLElement>(`.lane.${name}`)!;
  const tap = (selector: string, root: Element = el) => {
    root.querySelector<HTMLElement>(selector)!.click();
    fixture.detectChanges();
  };
  const open = (groups: object[]) => {
    api.getPreparing.mockReturnValue(of(groups));
    fixture = TestBed.createComponent(ChefComponent);
    el = fixture.nativeElement;
    fixture.detectChanges();
  };
  const wait = (ms: number) => {
    vi.advanceTimersByTime(ms);
    fixture.detectChanges();
  };

  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    localStorage.setItem('branchId', 'b1');
    api.getReadyForPickup.mockReturnValue(of([]));
    api.getKitchenCrew.mockReturnValue(of([]));
    api.getChefHistory.mockReturnValue(of([]));
    api.acceptOrder.mockReturnValue(of({}));
    api.bumpOrder.mockReturnValue(of({}));
    getMenuItem.mockReturnValue(of({ imageUrl: 'https://img.example/jollof.jpg' }));
    getFeatureFlags.mockReturnValue(of({ kds_enabled: true }));
    TestBed.configureTestingModule({
      providers: [
        { provide: StaffAwardsApiService, useValue: { mine: () => of({ shared: false }) } },
        { provide: OrdersApiService, useValue: api },
        { provide: MenuApiService, useValue: { getMenuItem } },
        { provide: BranchesApiService, useValue: { getFeatureFlags } },
        {
          provide: AuthService,
          useValue: { getMe: () => of({ id: 'me', fullName: 'Musa' }), getToken: () => 't', logout: vi.fn() },
        },
        {
          provide: RealtimeSocketService,
          useValue: {
            connect: async () => ({ on: vi.fn(), off: vi.fn(), emit: vi.fn() }),
            disconnect: vi.fn(),
          },
        },
        { provide: Router, useValue: { navigate: vi.fn() } },
      ],
    });
    TestBed.overrideComponent(ChefComponent, {
      set: { providers: [{ provide: KitchenSoundService, useValue: sound }] },
    });
  });

  afterEach(() => {
    fixture.destroy();
    vi.useRealTimers();
    localStorage.clear();
  });

  it('shows the table, photo, number, paid extras and note, and sorts by step', () => {
    open([
      group([
        dish({ notes: 'No pepper', modifiers: [{ name: 'Plantain', qty: 2 }] }),
        cooking({ id: 'b', menuItemName: 'Egusi' }),
      ]),
    ]);
    const text = lane('new').textContent!;
    for (const part of ['Table', '5', '2', 'Jollof', '2 Plantain', 'No pepper']) {
      expect(text).toContain(part);
    }
    expect(text).not.toContain('Egusi');
    expect(lane('cooking').textContent).toContain('Egusi');
    expect(lane('cooking').textContent).toContain('10:00');
    expect(lane('new').querySelector('img')!.getAttribute('src')).toContain('jollof.jpg');
  });

  it('falls back to an icon when a photo does not load', () => {
    open([group([dish()])]);
    lane('new').querySelector('img')!.dispatchEvent(new Event('error'));
    fixture.detectChanges();
    expect(lane('new').querySelector('img')).toBeNull();
    expect(lane('new').querySelector('span.photo')).not.toBeNull();
  });

  it('starts cooking with two taps', () => {
    open([group([dish()])]);
    tap('.go', lane('new'));
    const ten = [...el.querySelectorAll<HTMLElement>('.clocks button')].find(
      (b) => b.textContent!.trim() === '10',
    )!;
    ten.click();
    expect(api.acceptOrder).toHaveBeenCalledWith('a', { estimatedPreparationTimeSeconds: 600 });
  });

  it('offers and marks the time set for the dish', () => {
    open([group([dish({ estimatedPreparationTimeSeconds: 720 })])]);
    tap('.go', lane('new'));
    expect(el.querySelectorAll('.clocks button').length).toBe(6);
    expect(el.querySelector('.clocks .usual')!.textContent!.trim()).toBe('12');
  });

  it('says so when a dish could not be started', () => {
    api.acceptOrder.mockReturnValue(throwError(() => ({ statusCode: 0 })));
    open([group([dish()])]);
    tap('.go', lane('new'));
    tap('.clocks button');
    expect(el.querySelector('.problem')!.textContent).toContain('Not started');
  });

  it('sends Done once, after the undo window', () => {
    open([group([cooking()])]);
    tap('.go', lane('cooking'));
    wait(4900);
    expect(api.bumpOrder).not.toHaveBeenCalled();
    wait(200);
    expect(api.bumpOrder).toHaveBeenCalledTimes(1);
    expect(api.bumpOrder).toHaveBeenCalledWith('a');
  });

  it('sends nothing when Done is undone', () => {
    open([group([cooking()])]);
    tap('.go', lane('cooking'));
    tap('.undo', lane('cooking'));
    wait(6000);
    expect(api.bumpOrder).not.toHaveBeenCalled();
    expect(lane('cooking').textContent).toContain('Done');
  });

  it('still sends Done when the cook leaves the screen straight away', () => {
    open([group([cooking()])]);
    tap('.go', lane('cooking'));
    fixture.destroy();
    expect(api.bumpOrder).toHaveBeenCalledWith('a');
  });

  it('stays quiet when the dish already left the kitchen, but reports a lost network', () => {
    api.bumpOrder.mockReturnValue(throwError(() => ({ statusCode: 400 })));
    open([group([cooking()])]);
    tap('.go', lane('cooking'));
    wait(5100);
    expect(el.querySelector('.problem')).toBeNull();

    api.bumpOrder.mockReturnValue(throwError(() => ({ statusCode: 0 })));
    tap('.go', lane('cooking'));
    wait(5100);
    expect(el.querySelector('.problem')!.textContent).toContain('Not sent');
  });

  it('speaks an order that arrives, not the ones already there', () => {
    open([group([dish()])]);
    expect(sound.say).not.toHaveBeenCalled();
    api.getPreparing.mockReturnValue(
      of([group([dish(), dish({ id: 'n', menuItemName: 'Suya', quantity: 3, notes: 'No onion' })])]),
    );
    wait(15_000);
    expect(sound.newOrder).toHaveBeenCalledTimes(1);
    expect(sound.say).toHaveBeenCalledWith('New order. Table 5. 3 Suya, No onion');
  });

  it('keeps the screen on, again after the app was hidden, and lets go on leaving', async () => {
    const release = vi.fn().mockResolvedValue(undefined);
    const request = vi.fn().mockResolvedValue({ release });
    Object.defineProperty(navigator, 'wakeLock', { value: { request }, configurable: true });
    open([group([dish()])]);
    await Promise.resolve();
    expect(request).toHaveBeenCalledTimes(1);
    document.dispatchEvent(new Event('visibilitychange'));
    await Promise.resolve();
    expect(request).toHaveBeenCalledTimes(2);
    fixture.destroy();
    expect(release).toHaveBeenCalled();
    delete (navigator as any).wakeLock;
  });

  it('warns once in the last minute', () => {
    open([group([cooking({ timerEndsAt: new Date(Date.now() + 70_000).toISOString() })])]);
    wait(5000);
    expect(sound.hurry).not.toHaveBeenCalled();
    wait(8000);
    expect(sound.hurry).toHaveBeenCalledTimes(1);
    expect(el.querySelector('.stage.cooking')!.classList).toContain('late');
  });

  it('counts up and keeps ringing after the time is over, until Done', () => {
    open([group([cooking({ timerEndsAt: new Date(Date.now() + 5000).toISOString() })])]);
    wait(1000);
    expect(sound.hurry).toHaveBeenCalledTimes(1);
    wait(9000);
    expect(lane('cooking').querySelector('.timer.over')!.textContent).toContain('+0:05');
    expect(lane('cooking').textContent).toContain('Done');
    wait(60_000);
    expect(sound.hurry).toHaveBeenCalledTimes(2);
  });

  it('keeps the food on screen and shows a warning when the network drops', () => {
    open([group([dish()])]);
    api.getPreparing.mockReturnValue(throwError(() => ({ statusCode: 0 })));
    wait(15_000);
    expect(el.querySelector('[role=alert]')!.textContent).toContain('No network');
    expect(lane('new').textContent).toContain('Jollof');
    api.getPreparing.mockReturnValue(of([group([dish()])]));
    wait(15_000);
    expect(el.querySelector('[role=alert]')).toBeNull();
  });

  it('only says the kitchen screen is off when the server says so', () => {
    getFeatureFlags.mockReturnValue(throwError(() => ({ statusCode: 0 })));
    open([]);
    expect(el.textContent).not.toContain('Kitchen screen is off');
    fixture.destroy();
    getFeatureFlags.mockReturnValue(of({ kds_enabled: false }));
    open([]);
    expect(el.textContent).toContain('Kitchen screen is off');
  });
});
