import {
  Component,
  Injector,
  inject,
  ChangeDetectionStrategy,
} from '@angular/core';
import { Router } from '@angular/router';
import { PaymentRequest } from '@serveiq/shared/data-access';
import { CurrencyContextService } from '../services/currency-context.service';
import { WaiterCallAlertService } from '../waiter-calls/waiter-call-alert.service';
import { PaymentAlertService } from './payment-alert.service';

/** Shown over every screen, under the waiter call alert when there is one. */
@Component({
  selector: 'app-payment-alert',
  standalone: true,
  template: `
    <div class="pa-stack" [class.lower]="calls.alertVisible()">
      @if (alerts.notice(); as n) {
        <div class="pa" [class.warning]="n.warning" role="status">
          <span class="material-symbols-outlined" aria-hidden="true">{{
            n.warning ? 'warning' : 'check_circle'
          }}</span>
          <div class="pa-body">
            <strong>{{ n.title }}</strong>
            <span>{{ n.text }}</span>
          </div>
          @if (n.receiptKey; as key) {
            <button type="button" class="pa-go" (click)="openReceipt(key)">
              View receipt
            </button>
          }
          <button
            type="button"
            class="pa-hide"
            aria-label="Close"
            (click)="alerts.notice.set(null)"
          >
            ✕
          </button>
        </div>
      }
      @for (r of waiting(); track r.groupKey) {
        <div class="pa" role="alert">
          <span class="material-symbols-outlined" aria-hidden="true">{{
            r.method === 'card' ? 'credit_card' : 'payments'
          }}</span>
          <div class="pa-body">
            <strong>{{ r.place }} wants to pay by {{ r.method }}</strong>
            <span>{{ currency.formatKobo(r.amountKobo) }}</span>
          </div>
          <button type="button" class="pa-go" (click)="take(r)">
            Take payment
          </button>
          <button
            type="button"
            class="pa-hide"
            [attr.aria-label]="'Remind me later about ' + r.place"
            (click)="alerts.snooze(r)"
          >
            ✕
          </button>
        </div>
      }
      @if (more(); as n) {
        <p class="pa-more">{{ n }} more waiting to pay</p>
      }
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.Eager,
  styles: [
    `
      .pa-stack {
        position: fixed;
        top: calc(12px + env(safe-area-inset-top, 0px));
        left: 12px;
        right: 12px;
        z-index: 4900;
        display: grid;
        gap: 8px;
        max-width: 520px;
        margin: 0 auto;
        pointer-events: none;
      }
      .pa-stack.lower {
        top: calc(96px + env(safe-area-inset-top, 0px));
      }
      .pa {
        display: flex;
        align-items: center;
        gap: 10px;
        padding: 8px 8px 8px 14px;
        border: 1px solid #4be277;
        border-radius: 16px;
        background: #0c1324;
        color: #dce1fb;
        box-shadow: 0 10px 30px rgba(0, 0, 0, 0.5);
        pointer-events: auto;
      }
      .pa .material-symbols-outlined {
        color: #4be277;
      }
      .pa.warning {
        border-color: #f97316;
      }
      .pa.warning .material-symbols-outlined {
        color: #f97316;
      }
      .pa-body {
        flex: 1;
        min-width: 0;
        display: grid;
        gap: 2px;
        font-size: 14px;
      }
      .pa-body span {
        color: #bccbb9;
        font-size: 13px;
      }
      .pa button {
        min-height: 56px;
        border: none;
        border-radius: 12px;
        font-weight: 700;
        cursor: pointer;
      }
      .pa-go {
        padding: 0 14px;
        background: #4be277;
        color: #020617;
      }
      .pa-hide {
        width: 56px;
        flex: none;
        background: transparent;
        color: #bccbb9;
      }
      .pa-more {
        justify-self: center;
        margin: 0;
        padding: 6px 14px;
        border-radius: 999px;
        background: #0c1324;
        color: #bccbb9;
        font-size: 13px;
      }
    `,
  ],
})
export class PaymentAlertComponent {
  protected alerts = inject(PaymentAlertService);
  protected calls = inject(WaiterCallAlertService);
  protected currency = inject(CurrencyContextService);
  private injector = inject(Injector);
  private router = inject(Router);

  /** Two at most, so the screen underneath stays usable. */
  protected waiting(): PaymentRequest[] {
    return this.elsewhere().slice(0, 2);
  }

  protected more(): number {
    return Math.max(0, this.elsewhere().length - 2);
  }

  /** No need to point at the payment that is already open. */
  private elsewhere(): PaymentRequest[] {
    return this.alerts
      .requests()
      .filter(
        (r) =>
          !r.tabId || !this.router.url?.includes(`/tabs/payment/${r.tabId}`),
      );
  }

  openReceipt(key: string): void {
    this.alerts.notice.set(null);
    this.router.navigate(['/tabs/receipt', key]);
  }

  async take(r: PaymentRequest): Promise<void> {
    if (r.tabId) {
      this.router.navigate(['/tabs/payment', r.tabId], {
        queryParams: { method: r.method },
      });
      return;
    }
    // Its dialogs are big, and this banner is part of the first download.
    const { PaymentCheckService } = await import('./payment-check.service');
    if (await this.injector.get(PaymentCheckService).completeOrder(r))
      this.alerts.remove(r.groupKey);
  }
}
