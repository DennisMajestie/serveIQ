import { Injectable, inject, signal } from '@angular/core';
import {
  AuthService,
  CheckoutApiService,
  PaymentRequest,
  PaymentUpdate,
} from '@serveiq/shared/data-access';
import { CurrencyContextService } from '../services/currency-context.service';

/** A hidden request comes back while the guest is still waiting. */
const SNOOZE_MS = 2 * 60 * 1000;
const NOTICE_MS = 12 * 1000;
/** Longer, because there is a receipt to open. */
const PAID_NOTICE_MS = 30 * 1000;

export interface PaymentNotice {
  title: string;
  text: string;
  warning: boolean;
  /** Opens this receipt: a tab id, or the code of an order without one. */
  receiptKey?: string;
}

/**
 * Who is waiting to pay this waiter, and which tables have just paid online.
 * WaiterCallAlertService owns the live connection and passes the events on.
 */
@Injectable({ providedIn: 'root' })
export class PaymentAlertService {
  private api = inject(CheckoutApiService);
  private auth = inject(AuthService);
  private currency = inject(CurrencyContextService);

  readonly requests = signal<PaymentRequest[]>([]);
  readonly notice = signal<PaymentNotice | null>(null);
  private myId: string | null = null;
  private snoozed = new Map<string, ReturnType<typeof setTimeout>>();
  private noticeTimer?: ReturnType<typeof setTimeout>;

  /** On login and after every reconnect, for requests made meanwhile. */
  start(userId: string | null): void {
    this.myId = userId;
    if (!this.takesPayments()) return;
    this.api.requests().subscribe({
      next: (all) =>
        this.requests.set(
          (all ?? []).filter(
            (r) => this.isForMe(r) && !this.snoozed.has(r.groupKey),
          ),
        ),
      // The live channel still brings new ones.
      error: () => undefined,
    });
  }

  stop(): void {
    this.myId = null;
    this.requests.set([]);
    this.notice.set(null);
    this.snoozed.forEach((timer) => clearTimeout(timer));
    this.snoozed.clear();
  }

  onUpdate(p: PaymentUpdate): void {
    if (!p?.groupKey || !this.takesPayments()) return;
    if (p.kind === 'requested') {
      if (this.isForMe(p)) this.add(p as PaymentRequest);
      return;
    }
    // Paid, removed, or paying online instead: nobody is waiting any more.
    if (['paid', 'request_removed', 'started'].includes(p.kind))
      this.remove(p.groupKey);
    if (!this.isForMe(p)) return;

    const amount = this.currency.formatKobo(p.amountKobo);
    if (p.kind === 'paid' && p.method === 'online') {
      this.tell({
        title: `${p.place} has paid`,
        text: `${amount} online${p.payerName ? ` by ${p.payerName}` : ''}. Nothing to collect.`,
        warning: false,
        receiptKey: p.tabId ?? p.groupKey,
      });
    }
    if (p.kind === 'review') {
      this.tell({
        title: `Check the payment for ${p.place}`,
        text: `${amount} arrived but does not match the bill. Ask a manager before taking more money.`,
        warning: true,
      });
    }
  }

  /** Staff took the money, here or on another phone: nobody should ask again. */
  onBill(p: { tabId?: string | null; status?: string }): void {
    if (p?.status === 'paid' && p.tabId) this.remove(p.tabId);
  }

  snooze(r: PaymentRequest): void {
    this.remove(r.groupKey);
    this.snoozed.set(
      r.groupKey,
      setTimeout(() => {
        this.snoozed.delete(r.groupKey);
        this.start(this.myId);
      }, SNOOZE_MS),
    );
  }

  remove(groupKey: string): void {
    clearTimeout(this.snoozed.get(groupKey));
    this.snoozed.delete(groupKey);
    this.requests.update((list) => list.filter((r) => r.groupKey !== groupKey));
  }

  private add(r: PaymentRequest): void {
    this.remove(r.groupKey);
    this.requests.update((list) => [...list, r]);
    navigator.vibrate?.(300);
  }

  private tell(notice: PaymentNotice): void {
    clearTimeout(this.noticeTimer);
    this.notice.set(notice);
    this.noticeTimer = setTimeout(
      () => this.notice.set(null),
      notice.receiptKey ? PAID_NOTICE_MS : NOTICE_MS,
    );
  }

  private takesPayments(): boolean {
    return (
      !!this.myId && ['waiter', 'supervisor'].includes(this.auth.getTokenRole())
    );
  }

  /** Takeaway belongs to nobody, so everyone hears about it. */
  private isForMe(p: { waiterId?: string | null }): boolean {
    return (
      !p.waiterId ||
      p.waiterId === this.myId ||
      this.auth.getTokenRole() === 'supervisor'
    );
  }
}
