import { Injectable, inject } from '@angular/core';
import {
  AuthService,
  CheckoutApiService,
  GroupPaymentState,
  PaymentRequest,
} from '@serveiq/shared/data-access';
import { Bill } from '@serveiq/shared/models';
import { firstValueFrom, timeout } from 'rxjs';
import Swal, { SweetAlertOptions, SweetAlertResult } from 'sweetalert2';
import { CurrencyContextService } from '../services/currency-context.service';

/** A slow connection must not hold up a payment for long. */
const LOOKUP_TIMEOUT_MS = 5000;

const LOOK: SweetAlertOptions = {
  background: '#1e293b',
  color: '#fff',
  confirmButtonColor: '#f97316',
  cancelButtonColor: '#6b7280',
};

/**
 * Keeps staff from taking money for a bill that a guest is paying, or has paid,
 * online. The server refuses it too: this explains why and what to do.
 * Both payment screens use it.
 */
@Injectable({ providedIn: 'root' })
export class PaymentCheckService {
  private api = inject(CheckoutApiService);
  private auth = inject(AuthService);
  private currency = inject(CurrencyContextService);

  /** True when it is fine to take money from the guest. */
  async beforeTaking(key: string): Promise<boolean> {
    let live: GroupPaymentState['live'];
    try {
      live =
        (
          await firstValueFrom(
            this.api.state(key).pipe(timeout(LOOKUP_TIMEOUT_MS)),
          )
        )?.live ?? null;
    } catch {
      // Offline or slow. The server checks again when the payment is saved.
      return true;
    }
    if (!live) return true;

    const answer = await this.ask({
      icon: 'info',
      titleText: `${live.payerName || 'A guest'} is paying this bill online`,
      text: `${this.currency.formatKobo(live.amountKobo)} with ${live.providerLabel}. Wait for it to finish, or stop it if they want to pay you instead.`,
      showCancelButton: true,
      confirmButtonText: 'Stop their payment',
      cancelButtonText: 'Wait',
    });
    return answer.isConfirmed ? this.stop(key) : false;
  }

  /** True when the money came in online first, so the waiter's must go back. */
  async alreadyPaidOnline(bill: Bill | null | undefined): Promise<boolean> {
    const key = (bill as { idempotencyKey?: string } | null | undefined)
      ?.idempotencyKey;
    if (!key?.startsWith('checkout-')) return false;
    await this.ask({
      icon: 'warning',
      titleText: 'This bill was already paid online',
      text: 'Your payment was not recorded. If you took money from the guest, give it back.',
      confirmButtonText: 'OK',
    });
    return true;
  }

  /** Says what went wrong in the server's words. */
  async explain(key: string, err: unknown): Promise<void> {
    if (codeOf(err) === 'PAYMENT_IN_PROGRESS') {
      await this.beforeTaking(key);
      return;
    }
    await this.ask({
      icon: 'error',
      titleText: 'Payment not recorded',
      text: wordsOf(err) ?? 'Check the connection and try again.',
      confirmButtonText: 'OK',
    });
  }

  /** An online order without a tab, paid by card at the counter. */
  async completeOrder(r: PaymentRequest): Promise<boolean> {
    if (!(await this.beforeTaking(r.groupKey))) return false;
    const answer = await this.ask({
      icon: 'question',
      titleText: `${r.place}: ${this.currency.formatKobo(r.amountKobo)} by card`,
      text: 'Confirm only after the card machine says approved.',
      showCancelButton: true,
      confirmButtonText: 'Payment completed',
      cancelButtonText: 'Not yet',
    });
    if (!answer.isConfirmed) return false;
    try {
      await this.alreadyPaidOnline(
        await firstValueFrom(this.api.paidByCard(r.groupKey)),
      );
      return true;
    } catch (err) {
      await this.explain(r.groupKey, err);
      return false;
    }
  }

  private async stop(key: string, force = false): Promise<boolean> {
    try {
      const { paid } = await firstValueFrom(this.api.release(key, force));
      if (!paid) return true;
      await this.ask({
        icon: 'success',
        titleText: 'Already paid online',
        text: 'Their payment just came through. Do not take any money.',
        confirmButtonText: 'OK',
      });
      return false;
    } catch (err) {
      const unreachable = codeOf(err) === 'PROVIDER_UNAVAILABLE';
      if (!unreachable || this.auth.getTokenRole() !== 'supervisor') {
        await this.ask({
          icon: 'error',
          titleText: 'Could not stop the payment',
          text: `${wordsOf(err) ?? 'Check the connection and try again.'}${unreachable ? ' Do not take money yet. A supervisor can stop it.' : ''}`,
          confirmButtonText: 'OK',
        });
        return false;
      }
      const answer = await this.ask({
        icon: 'warning',
        titleText: 'We cannot check if they have paid',
        text: 'The payment company is not responding. Look at the guest’s bank app first. If they paid and you stop it, you will owe them a refund.',
        showCancelButton: true,
        confirmButtonText: 'Stop it anyway',
        cancelButtonText: 'Wait',
      });
      return answer.isConfirmed ? this.stop(key, true) : false;
    }
  }

  private ask(options: SweetAlertOptions): Promise<SweetAlertResult> {
    return Swal.fire({ ...LOOK, ...options } as SweetAlertOptions);
  }
}

function codeOf(err: unknown): string | undefined {
  return (err as { details?: { meta?: { code?: string } } } | null)?.details
    ?.meta?.code;
}

function wordsOf(err: unknown): string | undefined {
  return (err as { serverMessage?: string } | null)?.serverMessage;
}
