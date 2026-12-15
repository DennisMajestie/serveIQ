import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { AuthService, PushApiService } from '@serveiq/shared/data-access';
import { BehaviorSubject, of, throwError } from 'rxjs';
import { PhoneAlertsCardComponent } from './phone-alerts-card.component';
import { PhoneAlertsPromptComponent } from './phone-alerts-prompt.component';
import { PhoneAlertsService } from './phone-alerts.service';

describe('Phone alerts', () => {
  const ENDPOINT = 'https://fcm.googleapis.com/fcm/send/phone';
  const api = { key: vi.fn(), subscribe: vi.fn(), unsubscribe: vi.fn(), test: vi.fn() };
  const token$ = new BehaviorSubject<string | null>(null);
  const navigateByUrl = vi.fn();
  const requestPermission = vi.fn();
  const subscribe = vi.fn();
  const unsubscribeOld = vi.fn();
  let role: string;
  let current: any;
  let onMessage: (e: any) => void;
  let service: PhoneAlertsService;

  const phone = (key: number[]) => ({
    endpoint: ENDPOINT,
    options: { applicationServerKey: Uint8Array.from(key).buffer },
    toJSON: () => ({ endpoint: ENDPOINT, keys: { p256dh: 'p', auth: 'a' } }),
    unsubscribe: unsubscribeOld,
  });
  const settle = () => new Promise((r) => setTimeout(r));
  const login = async () => {
    token$.next('t');
    await settle();
  };
  const render = (type: any) => {
    const fixture = TestBed.createComponent(type);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  };
  const browser = (permission: NotificationPermission, userAgent = 'Android Chrome') => {
    vi.stubGlobal('Notification', { permission, requestPermission });
    vi.stubGlobal('PushManager', class {});
    Object.defineProperty(navigator, 'userAgent', { value: userAgent, configurable: true });
  };

  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    token$.next(null);
    role = 'waiter';
    current = null;
    api.key.mockReturnValue(of({ publicKey: 'AQID' })); // 1, 2, 3
    api.subscribe.mockReturnValue(of({}));
    api.test.mockReturnValue(of({ seconds: 6 }));
    requestPermission.mockResolvedValue('granted');
    subscribe.mockImplementation(async () => (current = phone([1, 2, 3])));
    const worker = {
      pushManager: { getSubscription: async () => current, subscribe },
      getNotifications: async () => [],
    };
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: {
        ready: Promise.resolve(worker),
        getRegistration: async () => worker,
        addEventListener: (_: string, fn: any) => (onMessage = fn),
      },
    });
    browser('default');
    TestBed.configureTestingModule({
      providers: [
        { provide: PushApiService, useValue: api },
        { provide: AuthService, useValue: { token$, getTokenRole: () => role } },
        { provide: Router, useValue: { navigateByUrl } },
      ],
    });
    service = TestBed.inject(PhoneAlertsService);
    service.start();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    delete (navigator as any).serviceWorker;
    delete (navigator as any).userAgent;
  });

  it('asks after login, then turns on from the tap', async () => {
    expect(render(PhoneAlertsPromptComponent).textContent).toBe('');
    await login();
    expect(requestPermission).not.toHaveBeenCalled();
    expect(render(PhoneAlertsPromptComponent).textContent).toContain('Turn on');
    await service.turnOn();
    expect(api.subscribe).toHaveBeenCalledWith({ endpoint: ENDPOINT, keys: { p256dh: 'p', auth: 'a' } });
    expect(service.state()).toBe('on');
    expect(service.shouldAsk()).toBe(false);
  });

  it('does not ask again today after "Not now", or ever after turning off', async () => {
    await login();
    service.askLater();
    expect(service.shouldAsk()).toBe(false);
    await service.turnOff();
    localStorage.removeItem('phone_alerts_later');
    expect(service.state()).toBe('off');
    expect(service.shouldAsk()).toBe(false);
  });

  it('starts by itself at the next login on a phone that already said yes', async () => {
    browser('granted');
    current = phone([1, 2, 3]);
    await login();
    expect(subscribe).not.toHaveBeenCalled();
    expect(api.subscribe).toHaveBeenCalled();
    expect(service.state()).toBe('on');
  });

  it('replaces a subscription made for an old server key', async () => {
    browser('granted');
    current = phone([9, 9, 9]);
    await login();
    expect(unsubscribeOld).toHaveBeenCalled();
    expect(subscribe).toHaveBeenCalled();
  });

  it('stops this phone on logout', async () => {
    browser('granted');
    await login();
    token$.next(null);
    // At once: the page is about to close.
    expect(api.unsubscribe).toHaveBeenCalledWith(ENDPOINT);
  });

  it('explains what to do on an iPhone, and when alerts are blocked', async () => {
    browser('default', 'iPhone Safari');
    await login();
    expect(service.state()).toBe('install');
    expect(render(PhoneAlertsCardComponent).textContent).toContain('Add to Home Screen');
    token$.next(null);
    browser('denied');
    await login();
    expect(service.state()).toBe('blocked');
    expect(render(PhoneAlertsCardComponent).textContent).toContain('blocking alerts');
  });

  it('says so when it could not be turned on', async () => {
    await login();
    api.key.mockReturnValue(throwError(() => ({ statusCode: 0 })));
    await service.turnOn();
    expect(service.state()).toBe('off');
    expect(render(PhoneAlertsCardComponent).textContent).toContain('did not work');
  });

  it('opens the right screen when an alert is tapped', () => {
    onMessage({ data: { type: 'open', url: '/waiter-calls' } });
    expect(navigateByUrl).toHaveBeenCalledWith('/waiter-calls');
  });

  it('leaves other roles alone', async () => {
    role = 'owner';
    browser('granted');
    await login();
    expect(api.subscribe).not.toHaveBeenCalled();
    expect(service.shouldAsk()).toBe(false);
  });
});
