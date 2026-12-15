import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  DOCUMENT,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Observable, finalize, forkJoin } from 'rxjs';
import { savedGuest } from '../join-table/table-guest';
import { CartService } from '../services/cart.service';
import {
  CheckoutState,
  CustomerApiService,
  TabStatusResponse,
} from '../services/customer-api.service';
import { DROPPED, friendlyError, httpStatus } from '../shared/guest';
import { justReturned, markLeft, payerKey } from './payer-key';

/** After coming back, how often and how long to ask whether the money arrived. */
const CHECK_MS = 4000;
const CHECKS = 15;

/** The bill exactly as the guest read it, so it cannot move under their eyes. */
interface ReadBill {
  amountKobo: number;
  tab: TabStatusResponse;
}

/** Where the guest is in the pop-up. Null means it is closed. */
type Step = 'bill' | 'method' | 'gateway' | 'card' | 'cash' | 'help';

/**
 * Paying the bill: read it, confirm it, choose a way, pay. Online payment happens on the provider's own page, and only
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
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private readonly window = inject(DOCUMENT).defaultView;
  protected readonly cart = inject(CartService);

  readonly tabId = input.required<string>();
  readonly code = input.required<string>();
  /** Goes up when the page refreshes or the live channel reports a change. */
  readonly refresh = input(0);
  /** Takeaway has no table, so no waiter to send to it. */
  readonly takeaway = input(false);
  readonly paid = output<void>();
  readonly waiterCalled = output<void>();

  readonly state = signal<CheckoutState | null>(null);
  /** What is being sent: a provider id, 'bill', 'card', 'cash', 'help' or 'cancel'. */
  readonly busy = signal('');
  readonly confirming = signal(false);
  readonly changing = signal(false);
  readonly error = signal('');
  readonly step = signal<Step | null>(null);
  readonly bill = signal<ReadBill | null>(null);
  readonly billChanged = signal(false);
  private billConfirmed = false;
  private readonly sheet = viewChild<ElementRef<HTMLDialogElement>>('sheet');
  private readonly opener = viewChild<ElementRef<HTMLElement>>('opener');
  private readonly title = viewChild<ElementRef<HTMLElement>>('title');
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

  readonly billLines = computed(() =>
    (this.bill()?.tab.orders ?? []).filter(
      (o) => !DROPPED.includes((o.orderStatus || '').toLowerCase()),
    ),
  );

  readonly gateways = computed(() =>
    (this.state()?.methods.online ?? []).map((p) => p.label).join(', '),
  );

  readonly canCallWaiter = computed(
    () => !this.takeaway() && !!this.cart.tableId() && !!this.cart.branchId(),
  );

  constructor() {
    // Each step has its own heading. Moving there tells screen readers.
    effect(() => {
      const sheet = this.sheet()?.nativeElement;
      const title = this.title()?.nativeElement;
      if (sheet && !sheet.open) sheet.showModal?.();
      title?.focus();
    });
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

  /** Opens the bill, with the figures the server has right now. */
  openBill(): void {
    this.fetchBill((bill) => {
      this.billChanged.set(false);
      this.showBill(bill);
    });
  }

  /** Someone may have ordered while the guest was reading, so look once more. */
  confirmBill(): void {
    this.fetchBill((bill) => {
      const read = this.bill();
      if (!this.step() || !read) return;
      if (fingerprint(bill) !== fingerprint(read)) {
        this.billChanged.set(true);
        this.showBill(bill);
        return;
      }
      this.billConfirmed = true;
      this.go('method');
    });
  }

  /** With one gateway there is nothing to choose. */
  chooseOnline(): void {
    const online = this.state()?.methods.online ?? [];
    if (online.length === 1) this.payOnline(online[0].id);
    else this.go('gateway');
  }

  payAnotherWay(): void {
    this.changing.set(true);
    if (this.billConfirmed && this.bill()?.amountKobo === this.state()?.amountKobo)
      this.go('method');
    else this.openBill();
  }

  go(step: Step): void {
    this.error.set('');
    this.step.set(step);
  }

  close(): void {
    this.step.set(null);
    this.changing.set(false);
    // The browser cannot do this itself: the button was disabled meanwhile.
    afterNextRender(() => this.opener()?.nativeElement.focus(), {
      injector: this.injector,
    });
  }

  callWaiter(): void {
    const branchId = this.cart.branchId();
    const tableId = this.cart.tableId();
    if (!this.canCallWaiter() || !branchId || !tableId) {
      this.go('help');
      return;
    }
    this.send(
      'help',
      () => this.api.callWaiter(branchId, tableId),
      () => {
        this.waiterCalled.emit();
        if (this.step()) this.go('help');
      },
    );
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
        this.close();
        // Say so at once, even if the next answer is slow or never comes.
        this.state.update((s) => s && { ...s, requested: method });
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
        next: (s) => {
          this.show(s);
          this.recheckBill();
        },
        // Keep what is on screen. The page already says when it is offline.
        error: (err) => {
          if (!this.state()) this.error.set(message(err));
        },
      });
  }

  private fetchBill(done: (bill: ReadBill) => void): void {
    this.send(
      'bill',
      () =>
        forkJoin({
          state: this.api.getCheckout(this.tabId(), this.code(), payerKey()),
          tab: this.api.getTabStatus(this.tabId(), this.code()),
        }),
      ({ state, tab }) => {
        this.show(state);
        // Paid, or being paid by someone else: there is no bill to go through.
        if (this.view() === 'choose')
          done({ amountKobo: state.amountKobo, tab });
      },
    );
  }

  /** The total moved after the guest confirmed it, so it needs a new look. */
  private recheckBill(): void {
    const step = this.step();
    if (!step || step === 'bill' || step === 'help') return;
    if (this.bill()?.amountKobo === this.state()?.amountKobo) return;
    this.fetchBill((bill) => {
      if (!this.step()) return;
      this.billChanged.set(true);
      this.showBill(bill);
    });
  }

  private showBill(bill: ReadBill): void {
    this.billConfirmed = false;
    this.bill.set(bill);
    this.go('bill');
  }

  private show(s: CheckoutState): void {
    this.state.set(s);
    if (this.view() !== 'choose') this.step.set(null);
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

function fingerprint({ amountKobo, tab }: ReadBill): string {
  const lines = tab.orders
    .filter((o) => !DROPPED.includes((o.orderStatus || '').toLowerCase()))
    .map((o) => `${o.id}:${o.quantity}:${o.subtotalKobo}`)
    .sort();
  return [amountKobo, ...lines].join('|');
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
