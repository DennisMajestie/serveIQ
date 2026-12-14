import { Injectable, inject } from '@angular/core';
import {
  BillsApiService,
  BusinessApiService,
  RewardsApiService,
  TableGuestInfo,
  TableGuests,
} from '@serveiq/shared/data-access';
import { Bill } from '@serveiq/shared/models';
import { Observable, firstValueFrom, map, timeout } from 'rxjs';
import Swal, { SweetAlertOptions } from 'sweetalert2';
import { CurrencyContextService } from './currency-context.service';

interface DiscountRule {
  percent: number;
  minOrderKobo: number;
}

/** One thing that could be taken off the bill, biggest first. */
interface Offer {
  key: string;
  amountKobo: number;
  title: string;
  text: string;
  confirm: string;
  apply: () => Observable<Bill>;
}

/**
 * 'ready' to take payment, 'stop' to stay on the screen, or the updated bill
 * when the total changed and staff should look at it again first.
 */
export type BeforePayment = 'ready' | 'stop' | Bill;

/** A slow connection must not hold up a payment for long. */
const LOOKUP_TIMEOUT_MS = 5000;

const LOOK: SweetAlertOptions = {
  background: '#1e293b',
  color: '#fff',
  confirmButtonColor: '#16a34a',
  denyButtonColor: '#6b7280',
  cancelButtonColor: '#6b7280',
};

/**
 * What staff should settle before taking money: a discount the bill or a guest
 * has earned, and who is paying. Neither can be added to a bill once it is paid.
 *
 * Amounts here are for display. The backend works out the real ones.
 */
@Injectable({ providedIn: 'root' })
export class EarnedDiscountService {
  private billsApi = inject(BillsApiService);
  private businessApi = inject(BusinessApiService);
  private rewardsApi = inject(RewardsApiService);
  private currency = inject(CurrencyContextService);
  /** Offers staff already turned down, so they are not asked twice. */
  private declined = new Set<string>();

  async beforePayment(tabId: string, bill: Bill | null): Promise<BeforePayment> {
    if (!bill || (bill as any).paidAt) return 'ready';
    const [rule, table] = await Promise.all([this.loadRule(), this.loadGuests(tabId)]);

    for (const offer of this.offers(tabId, bill, rule, table)) {
      if (this.declined.has(offer.key)) continue;
      const answer = await Swal.fire({
        ...LOOK,
        icon: 'info',
        titleText: offer.title,
        text: offer.text,
        showDenyButton: true,
        showCancelButton: true,
        confirmButtonText: offer.confirm,
        denyButtonText: "Don't use it",
        cancelButtonText: 'Back',
      } as SweetAlertOptions);
      if (answer.isDenied) {
        this.declined.add(offer.key);
        continue;
      }
      if (!answer.isConfirmed) return 'stop';
      try {
        return await firstValueFrom(offer.apply());
      } catch (err) {
        await this.explain('Discount not applied', err, 'The bill has not changed.');
        return 'stop';
      }
    }

    return (await this.askWhoPays(tabId, table)) ? 'ready' : 'stop';
  }

  private offers(
    tabId: string,
    bill: Bill,
    rule: DiscountRule | null,
    table: TableGuests | null,
  ): Offer[] {
    const subtotal = bill.subtotalKobo ?? 0;
    const current = bill.discountKobo ?? 0;
    const type = (bill as any).discountType;
    const offers: Offer[] = [];

    let spending = 0;
    if (current === 0 && rule && rule.percent > 0 && subtotal > 0 && subtotal >= rule.minOrderKobo) {
      spending = Math.round(subtotal * (rule.percent / 100));
      offers.push({
        key: `${bill.id}:spending:${spending}`,
        amountKobo: spending,
        title: `This bill has earned ${rule.percent}% off`,
        text: `Take ${this.currency.formatKobo(spending)} off before payment? It can't be added after the bill is paid.`,
        confirm: `Apply ${rule.percent}% off`,
        apply: () => this.billsApi.applyDiscount(tabId, { discountPercent: rule.percent }),
      });
    }

    // A discount set by hand, or a reward already in use, is left alone.
    if (current === 0 || type === 'spending') {
      for (const guest of table?.guests ?? []) {
        const reward = guest.reward;
        // The backend would use the spending discount instead.
        if (!reward || reward.amountKobo <= Math.max(current, spending)) continue;
        offers.push({
          key: `${bill.id}:${reward.id}:${reward.amountKobo}`,
          amountKobo: reward.amountKobo,
          title: `${guest.name} has ${reward.percent}% off to use`,
          text: `Ask for their phone number and check it ends in ${guest.phoneLast4}. This takes ${this.currency.formatKobo(reward.amountKobo)} off the bill.`,
          confirm: `Apply ${reward.percent}% off`,
          apply: () => this.rewardsApi.apply(tabId, reward.id).pipe(map((res) => res.bill)),
        });
      }
    }
    return offers.sort((a, b) => b.amountKobo - a.amountKobo);
  }

  /** Asked last, because it decides who earns the next reward. Can be skipped. */
  private async askWhoPays(tabId: string, table: TableGuests | null): Promise<boolean> {
    // With one guest the backend already knows it is them.
    if (!table?.enabled || table.guests.length < 2) return true;
    const answer = await Swal.fire({
      ...LOOK,
      titleText: 'Who is paying?',
      text: 'They earn a discount for their next visit.',
      input: 'select',
      inputOptions: new Map(table.guests.map((g) => [g.id, this.label(g)])),
      inputValue: table.payerGuestId ?? '',
      inputPlaceholder: 'Choose a guest',
      inputValidator: (value: string) => (value ? null : 'Choose a guest, or skip.'),
      showDenyButton: true,
      showCancelButton: true,
      confirmButtonText: 'Continue',
      denyButtonText: 'Skip',
      cancelButtonText: 'Back',
    } as SweetAlertOptions);
    if (answer.isDenied) return true;
    if (!answer.isConfirmed) return false;
    if (answer.value === table.payerGuestId) return true;
    try {
      await firstValueFrom(
        this.rewardsApi.setPayer(tabId, String(answer.value)).pipe(timeout(LOOKUP_TIMEOUT_MS)),
      );
    } catch (err) {
      await this.explain('Could not record who is paying', err, 'You can still take the payment.');
    }
    return true;
  }

  /** Guests type their own names, and the dialog reads option labels as HTML. */
  private label(guest: TableGuestInfo): string {
    const name = guest.name.replace(
      /[&<>"']/g,
      (c) => `&#${c.charCodeAt(0)};`,
    );
    return `${name} (number ends ${guest.phoneLast4})`;
  }

  private async explain(title: string, err: any, after: string): Promise<void> {
    const reason = err?.serverMessage || err?.error?.message || 'Check the connection and try again.';
    await Swal.fire({
      ...LOOK,
      icon: 'error',
      titleText: title,
      text: `${reason} ${after}`,
      confirmButtonColor: '#f97316',
    } as SweetAlertOptions);
  }

  /** Read fresh each time: guests keep joining during service. */
  private async loadGuests(tabId: string): Promise<TableGuests | null> {
    try {
      return await firstValueFrom(
        this.rewardsApi.tableGuests(tabId).pipe(timeout(LOOKUP_TIMEOUT_MS)),
      );
    } catch {
      // Payment must still work when this can't be read.
      return null;
    }
  }

  /** Read fresh each time: the owner can change the offer during service. */
  private async loadRule(): Promise<DiscountRule | null> {
    try {
      const business = await firstValueFrom(
        this.businessApi.getBusiness().pipe(timeout(LOOKUP_TIMEOUT_MS)),
      );
      return {
        percent: Number(business?.discountPercent ?? 0) || 0,
        minOrderKobo: Number(business?.discountMinOrderAmount ?? 0) || 0,
      };
    } catch {
      // Payment must still work when the settings can't be read.
      return null;
    }
  }
}
