import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  DOCUMENT,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Observable, finalize } from 'rxjs';
import { savedGuest } from '../join-table/table-guest';
import { CartService } from '../services/cart.service';
import {
  CheckoutState,
  CustomerApiService,
} from '../services/customer-api.service';
import { friendlyError, httpStatus } from '../shared/guest';
import { justReturned, markLeft, payerKey } from './payer-key';

/** After coming back, how often and how long to ask whether the money arrived. */
const CHECK_MS = 4000;
const CHECKS = 15;

/**
 * Paying the bill. Online payment happens on the provider's own page, and only
 * the server, after asking the provider, says it is paid. Card and cash are
 * taken by staff: here the guest only lets them know.
 */
@Component({
  selector: 'app-pay-bill',
  standalone: true,
  templateUrl: './pay-bill.component.html',
  styleUrl: './pay-bill.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PayBillComponent {
  private readonly api = inject(CustomerApiService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly window = inject(DOCUMENT).defaultView;
  protected readonly cart = inject(CartService);

  readonly tabId = input.required<string>();
  readonly code = input.required<string>();
  /** Goes up when the page refreshes or the live channel reports a change. */
  readonly refresh = input(0);
  readonly paid = output<void>();

  readonly state = signal<CheckoutState | null>(null);
  /** What is being sent: a provider id, 'card', 'cash' or 'cancel'. */
  readonly busy = signal('');
  readonly confirming = signal(false);
  readonly changing = signal(false);
  readonly error = signal('');
  private checksLeft = 0;
  private timer?: ReturnType<typeof setTimeout>;

  readonly view = computed(() => {
    const s = this.state();
    if (!s) return this.error() ? 'unreachable' : 'loading';
    if (s.paid) return 'paid';
    if (this.confirming() && s.live?.mine !== false) return 'confirming';
    if (s.myLast?.status === 'review') return 'review';
    if (s.live) return s.live.mine ? 'mine' : 'someone';
    if (s.requested && !this.changing()) return 'requested';
    return 'choose';
  });

  readonly lastFailed = computed(() => {
    const last = this.state()?.myLast;
    // Old news is not worth repeating.
    return (
      last?.status === 'failed' &&
      Date.now() - Date.parse(last.at) < 10 * 60 * 1000
    );
  });

  readonly nothingOffered = computed(() => {
    const m = this.state()?.methods;
    return !!m && !m.online.length && !m.card && !m.cash;
  });

  constructor() {
    effect(() => {
      this.refresh();
      const code = this.code();
      untracked(() => {
        if (justReturned(code)) this.startChecking();
        else if (!this.confirming() && !this.busy()) this.load();
      });
    });
    this.destroyRef.onDestroy(() => clearTimeout(this.timer));
  }

  payOnline(provider: string): void {
    this.send(
      provider,
      () =>
        this.api.startCheckout(
          this.tabId(),
          this.code(),
          payerKey(),
          provider,
          savedGuest(this.code())?.token,
        ),
      (started) => this.leaveFor(started.checkoutUrl),
    );
  }

  /** Back to the page that is already open, with the same payment. */
  continuePayment(): void {
    const url = this.state()?.live?.checkoutUrl;
    if (url) this.leaveFor(url);
  }

  cancel(): void {
    this.send(
      'cancel',
      () => this.api.cancelCheckout(this.tabId(), this.code(), payerKey()),
      (s) => this.show(s),
    );
  }

  askStaff(method: 'card' | 'cash'): void {
    const guest = savedGuest(this.code());
    if (guest)
      this.api
        .markPaying(this.code(), guest.token)
        .subscribe({ error: () => undefined });
    this.send(
      method,
      () => this.api.requestPayment(this.tabId(), this.code(), method),
      () => {
        this.changing.set(false);
        this.load();
      },
    );
  }

  checkNow(): void {
    this.error.set('');
    this.startChecking(3);
  }

  load(): void {
    this.api
      .getCheckout(this.tabId(), this.code(), payerKey())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (s) => this.show(s),
        // Keep what is on screen. The page already says when it is offline.
        error: (err) => {
          if (!this.state()) this.error.set(message(err));
        },
      });
  }

  private show(s: CheckoutState): void {
    this.state.set(s);
    this.cart.setCurrency(s.currency);
    if (s.paid) {
      this.confirming.set(false);
      this.paid.emit();
    }
  }

  private startChecking(times = CHECKS): void {
    this.checksLeft = times;
    this.confirming.set(true);
    this.check();
  }

  private check(): void {
    clearTimeout(this.timer);
    this.checksLeft--;
    this.api
      .checkCheckout(this.tabId(), this.code(), payerKey())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (s) => {
          this.show(s);
          // Paid, stopped, or handed to staff: nothing left to wait for.
          if (s.paid || !s.live?.mine) this.confirming.set(false);
          else this.checkAgain();
        },
        error: () => this.checkAgain(),
      });
  }

  private checkAgain(): void {
    if (this.checksLeft > 0) {
      this.timer = setTimeout(() => this.check(), CHECK_MS);
      return;
    }
    this.confirming.set(false);
    if (!this.state()) this.load();
  }

  private send<T>(
    what: string,
    request: () => Observable<T>,
    done: (value: T) => void,
  ): void {
    if (this.busy()) return;
    this.busy.set(what);
    this.error.set('');
    request()
      .pipe(
        finalize(() => this.busy.set('')),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: done,
        error: (err) => {
          this.error.set(message(err));
          // Someone else may have started, or the bill may have changed.
          this.load();
        },
      });
  }

  private leaveFor(url: string): void {
    if (!url.startsWith('https://')) return;
    markLeft(this.code());
    this.window?.location.assign(url);
  }
}

/** The server's own words when it has any, since they say what to do next. */
function message(err: unknown): string {
  const meta = (
    err as { error?: { meta?: { code?: string; message?: string | string[] } } }
  )?.error?.meta;
  const own = Array.isArray(meta?.message) ? meta.message[0] : meta?.message;
  if (own && (httpStatus(err) < 500 || meta?.code === 'PROVIDER_UNAVAILABLE'))
    return own;
  return (
    (friendlyError(err) as { message?: string })?.message ??
    'Something went wrong. Please try again.'
  );
}
