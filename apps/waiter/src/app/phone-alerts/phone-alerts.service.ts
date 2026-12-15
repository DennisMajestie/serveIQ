import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService, PushApiService } from '@serveiq/shared/data-access';
import { firstValueFrom } from 'rxjs';

/**
 * `install`: iPhones only allow alerts once the app is on the home screen.
 * `blocked`: refused earlier, so only the phone's own settings can undo it.
 */
export type PhoneAlertState = 'checking' | 'unsupported' | 'install' | 'blocked' | 'off' | 'on';

const OFF_KEY = 'phone_alerts_off';
const LATER_KEY = 'phone_alerts_later';
const RECHECK_MS = 10 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const ROLES = ['waiter', 'supervisor', 'chef'];

/** Rings this phone for its owner's work, even with the app closed. */
@Injectable({ providedIn: 'root' })
export class PhoneAlertsService {
  private api = inject(PushApiService);
  private auth = inject(AuthService);
  private router = inject(Router);

  readonly state = signal<PhoneAlertState>('checking');
  readonly busy = signal(false);
  readonly failed = signal(false);
  private loggedIn = signal(false);
  /** Kept at hand: logout closes the page before anything can be looked up. */
  private endpoint: string | null = null;
  private savedAt = 0;
  private later = signal(Number(localStorage.getItem(LATER_KEY)) > Date.now());

  /** Ask once a day, and never someone who turned alerts off on purpose. */
  readonly shouldAsk = computed(
    () =>
      this.loggedIn() &&
      !this.later() &&
      (!this.busy() || Notification.permission !== 'granted') &&
      (this.state() === 'off' || this.state() === 'install') &&
      !localStorage.getItem(OFF_KEY),
  );

  start(): void {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('message', (event) => {
        if (event.data?.type === 'open') void this.router.navigateByUrl(event.data.url);
      });
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState !== 'visible') return;
        void this.clearShown();
        // In case the server lost this phone while the app was closed.
        if (this.state() === 'on' && Date.now() - this.savedAt > RECHECK_MS)
          void this.register().catch(() => undefined);
      });
      void this.clearShown();
    }
    this.auth.token$.subscribe((token) => {
      const was = this.loggedIn();
      this.loggedIn.set(!!token && ROLES.includes(this.auth.getTokenRole()));
      if (this.loggedIn() && !was) void this.resume();
      if (!token && was) this.forgetPhone();
    });
  }

  /** Must run from a tap: phones ignore the permission question otherwise. */
  async turnOn(): Promise<void> {
    this.busy.set(true);
    this.failed.set(false);
    try {
      const answer = await Notification.requestPermission();
      if (answer !== 'granted') {
        this.state.set(answer === 'denied' ? 'blocked' : 'off');
        return;
      }
      localStorage.removeItem(OFF_KEY);
      await this.register();
    } catch {
      this.failed.set(true);
      this.state.set('off');
    } finally {
      this.busy.set(false);
    }
  }

  async turnOff(): Promise<void> {
    localStorage.setItem(OFF_KEY, '1');
    this.endpoint ??= (await this.subscription().catch(() => null))?.endpoint ?? null;
    this.forgetPhone();
    this.state.set('off');
  }

  /** Resolves to how many seconds there are to lock the phone, or 0 if it failed. */
  async test(): Promise<number> {
    this.failed.set(false);
    try {
      const phone = await this.subscription();
      if (!phone) throw new Error('No subscription');
      return (await firstValueFrom(this.api.test(phone.endpoint))).seconds;
    } catch {
      this.failed.set(true);
      return 0;
    }
  }

  askLater(): void {
    localStorage.setItem(LATER_KEY, String(Date.now() + DAY_MS));
    this.later.set(true);
  }

  /** On login. A phone that already said yes just starts working again. */
  private async resume(): Promise<void> {
    this.state.set(this.look());
    if (this.state() !== 'off') return;
    if (Notification.permission !== 'granted' || localStorage.getItem(OFF_KEY)) return;
    // The first registration on a phone can take several seconds.
    this.busy.set(true);
    await this.register().catch(() => this.failed.set(true));
    this.busy.set(false);
  }

  private look(): PhoneAlertState {
    const onIphone =
      /iPhone|iPad/.test(navigator.userAgent) ||
      (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
    const installed =
      window.matchMedia?.('(display-mode: standalone)').matches ||
      (navigator as { standalone?: boolean }).standalone === true;
    if (onIphone && !installed) return 'install';
    if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window))
      return 'unsupported';
    return Notification.permission === 'denied' ? 'blocked' : 'off';
  }

  private async register(): Promise<void> {
    const { publicKey } = await firstValueFrom(this.api.key());
    const key = bytes(publicKey);
    const worker = await navigator.serviceWorker.ready;
    let phone = await worker.pushManager.getSubscription();
    if (phone && !sameBytes(phone.options.applicationServerKey, key)) {
      // Made for an older server key, so it would never ring.
      await phone.unsubscribe();
      phone = null;
    }
    phone ??= await worker.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: key,
    });
    await firstValueFrom(this.api.subscribe(phone.toJSON()));
    this.endpoint = phone.endpoint;
    this.savedAt = Date.now();
    // Logged out while this was on its way.
    if (!this.loggedIn()) return this.forgetPhone();
    this.state.set('on');
  }

  /** Logged out: the next person to pick up this phone is not this waiter. */
  private forgetPhone(): void {
    if (this.endpoint) this.api.unsubscribe(this.endpoint);
    this.endpoint = null;
  }

  private async subscription(): Promise<PushSubscription | null> {
    if (!('serviceWorker' in navigator)) return null;
    const worker = await navigator.serviceWorker.getRegistration();
    return (await worker?.pushManager?.getSubscription()) ?? null;
  }

  /** Once the app is open, old alerts on the lock screen only confuse. */
  private async clearShown(): Promise<void> {
    if (document.visibilityState !== 'visible') return;
    const worker = await navigator.serviceWorker.getRegistration();
    (await worker?.getNotifications?.())?.forEach((n) => n.close());
  }
}

function bytes(base64url: string): Uint8Array<ArrayBuffer> {
  const text = atob(base64url.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(text, (c) => c.charCodeAt(0));
}

function sameBytes(a: ArrayBuffer | null, b: Uint8Array): boolean {
  if (!a || a.byteLength !== b.length) return false;
  return new Uint8Array(a).every((value, i) => value === b[i]);
}
