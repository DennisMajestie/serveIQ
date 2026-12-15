import { Component, OnInit, OnDestroy, inject, signal, computed, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, ActivatedRoute } from '@angular/router';
import {
  BillsApiService,
  TabsApiService,
  TablesApiService,
  PosApiService,
  OfflineCacheService,
  MoniepointErpApiService,
  MoniepointErpPush,
} from '@serveiq/shared/data-access';
import { Bill, Tab, Table } from '@serveiq/shared/models';
import Swal from 'sweetalert2';
import { PaymentCheckService } from '../../payments/payment-check.service';
import { EarnedDiscountService } from '../../services/earned-discount.service';
import { CurrencyContextService } from '../../services/currency-context.service';
import { OfflineDataService } from '../../services/offline-data.service';
import { interval, Subscription, switchMap, map, of } from 'rxjs';
import { catchError } from 'rxjs/operators';

@Component({
  selector: 'app-payment',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './payment.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrls: ['./payment.component.scss']
})
export class PaymentComponent implements OnInit, OnDestroy {
  businessName = localStorage.getItem('businessName') || 'ServeIQ';
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  private tabService = inject(TabsApiService);
  private tableService = inject(TablesApiService);
  private billsApi = inject(BillsApiService);
  private posApi = inject(PosApiService);
  private earnedDiscount = inject(EarnedDiscountService);
  private checks = inject(PaymentCheckService);
  private erp = inject(MoniepointErpApiService);
  private currency = inject(CurrencyContextService);
  private offlineData = inject(OfflineDataService);
  private cache = inject(OfflineCacheService);

  tabId = signal('');
  table = signal<Table | null>(null);
  tabType = signal<string>('');
  bill = signal<Bill | null>(null);
  items = computed(() => this.bill()?.orderItems ?? []);
  isTakeaway = computed(() => this.tabType() === 'takeaway');

  pendingCount = computed(() => this.items().filter(i => {
    const raw = i as any;
    const s = (raw.orderStatus ?? raw.order_status ?? '').toString().toLowerCase();
    const billable = s !== 'declined' && s !== 'cancelled';
    const fulfilled = s === 'delivered' || s === 'completed';
    return billable && !fulfilled && s !== 'pending_payment_approval';
  }).length);
  isLoading = signal(true);
  selectedMethod: 'cash' | 'card' | 'transfer' | 'ussd' = 'cash';
  currentAmount = signal('0');
  isEditingAmount = false;
  isProcessing = signal(false);
  isSuccess = signal(false);
  isAutoConfirmed = signal(false);
  terminals = signal<any[]>([]);
  selectedTerminalId = signal('');
  selectedTerminalLabel = computed(() => {
    const id = this.selectedTerminalId();
    if (!id) return '';
    return this.terminals().find(t => t.id === id)?.label ?? '';
  });
  pushStatus = signal('');

  private pollSubscription?: Subscription;
  private pushPollSubscription?: Subscription;
  private pushPollCount = 0;

  ngOnInit() {
    this.route.paramMap.subscribe(params => {
      const id = params.get('id');
      if (id) {
        this.tabId.set(id);
        this.loadTableInfo(id);
        this.loadBill(id);
      }
    });
    // Opened from an alert: the guest already said how they want to pay.
    this.route.queryParamMap?.subscribe((params) => {
      const method = params.get('method');
      if (method === 'cash' || method === 'card') this.selectMethod(method);
    });
  }

  ngOnDestroy() {
    this.stopPaymentPolling();
  }

  loadTableInfo(tabId: string) {
    this.offlineData.getTab(tabId).subscribe({
      next: (tab: Tab | null) => {
        if (tab) {
          this.tabType.set((tab as any).tabType ?? (tab as any).tab_type ?? '');
          if (this.isTakeaway() && this.selectedMethod === 'cash') {
            this.selectMethod('card');
          }
          if (tab.tableId) {
            this.offlineData.getTable(tab.tableId).subscribe({
              next: (table) => { if (table) this.table.set(table); }
            });
          }
        }
      }
    });
  }

  private loadBill(tabId: string) {
    this.offlineData.getBill(tabId).subscribe({
      next: (b) => {
        if (b) {
          this.setLoadedBill(b, tabId);
          return;
        }
        // No bill row exists yet (the waiter opened Payment straight after
        // ordering) — generate one from the current orders, mirroring the Bill
        // screen, so the total is never left at zero. Offline generations fall
        // back to whatever is cached.
        this.offlineData.generateBill(tabId).then((gen: any) => {
          if (gen && !gen.offline && gen.id) {
            this.setLoadedBill(gen, tabId);
          } else {
            this.loadCachedBill(tabId);
          }
        }).catch(() => this.loadCachedBill(tabId));
      },
      error: () => this.loadCachedBill(tabId),
    });
  }

  private setLoadedBill(b: Bill, tabId: string) {
    this.bill.set(b);
    this.currentAmount.set((b.totalKobo / 100).toFixed(2));
    this.isLoading.set(false);
    this.startPaymentPolling(tabId);
  }

  private loadCachedBill(tabId: string) {
    this.cache.getByIndex<Bill>('bills', 'tab_id', tabId).pipe(
      map(bills => {
        const sorted = [...(bills || [])].sort((a, b) =>
          (new Date((b as any).createdAt ?? 0) as any) - (new Date((a as any).createdAt ?? 0) as any));
        return sorted.length > 0 ? sorted[0] : null;
      })
    ).subscribe(cached => {
      if (cached) {
        this.bill.set(cached);
        this.currentAmount.set((cached.totalKobo / 100).toFixed(2));
      }
      this.isLoading.set(false);
      this.startPaymentPolling(tabId);
    });
  }

  private startPaymentPolling(tabId: string) {
    this.stopPaymentPolling();
    this.pollSubscription = interval(5000).pipe(
      switchMap(() => this.offlineData.getBill(tabId)),
    ).subscribe({
      next: (data: any) => {
        const b = data as Bill | null;
        if (b && b.paidAt) {
          this.bill.set(b);
          this.isSuccess.set(true);
          this.isAutoConfirmed.set(true);
          this.stopPaymentPolling();
          setTimeout(() => {
            this.router.navigate(['/tabs/payment-success', this.tabId()], {
              state: {
                terminalLabel: this.selectedTerminalLabel(),
                showConfetti: true,
              }
            });
          }, 1000);
        }
      },
      error: () => undefined,
    });
  }

  private stopPaymentPolling() {
    this.pollSubscription?.unsubscribe();
    this.pollSubscription = undefined;
    this.stopPushPolling();
  }

  private stopPushPolling() {
    this.pushPollSubscription?.unsubscribe();
    this.pushPollSubscription = undefined;
    this.pushPollCount = 0;
  }

  get totalDueNaira(): string {
    return this.totalDue;
  }

  get formattedAmount(): string {
    const parts = this.currentAmount().split('.');
    parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return parts.join('.');
  }

  currencySymbol = computed(() => this.currency.getSymbol());
  currencyCode = computed(() => this.currency.getCode());

  get totalDue(): string {
    const total = (this.bill()?.totalKobo ?? 0) / 100;
    return total.toLocaleString(this.currency.getLocale(), { minimumFractionDigits: 2 });
  }

  formatAmount(amount: string | number): string {
    return (typeof amount === 'string' ? parseFloat(amount) || 0 : amount).toLocaleString(this.currency.getLocale(), {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  }

  formatKobo(kobo: number): string {
    return this.currency.formatKobo(kobo);
  }

  selectMethod(method: 'cash' | 'card' | 'transfer' | 'ussd') {
    this.selectedMethod = method;
    if (method !== 'cash') {
      this.loadActiveTerminals();
    }
  }

  loadActiveTerminals() {
    this.posApi.getActive().subscribe({
      next: (data) => this.terminals.set(Array.isArray(data) ? data : []),
    });
  }

  appendNumber(num: string) {
    if (!this.isEditingAmount) {
      this.currentAmount.set('');
      this.isEditingAmount = true;
    }
    const clean = this.currentAmount().replace(/,/g, '');
    if (num === '.' && clean.includes('.')) return;
    this.currentAmount.set(clean + num);
  }

  clearLast() {
    const clean = this.currentAmount().replace(/,/g, '').slice(0, -1);
    this.currentAmount.set(clean || '0');
    if (!clean) this.isEditingAmount = false;
  }

  /**
   * Settle earned discounts and who is paying before any money is taken. Returns
   * true when payment can go ahead at the amount already on screen.
   */
  private async settleEarnedDiscount(): Promise<boolean> {
    const outcome = await this.earnedDiscount.beforePayment(this.tabId(), this.bill());
    if (outcome === 'ready') return true;
    if (outcome !== 'stop') {
      // The total has changed, so staff see the new amount and tell the guest
      // before confirming.
      const updated = outcome;
      this.bill.update((b) => ({ ...(b as Bill), ...updated, orderItems: b?.orderItems ?? [] }));
      this.currentAmount.set((updated.totalKobo / 100).toFixed(2));
      this.isEditingAmount = false;
    }
    return false;
  }

  /** A restaurant with no registered card machine can still confirm a card. */
  get needsTerminal(): boolean {
    return this.selectedMethod !== 'cash' && this.terminals().length > 0 && !this.selectedTerminalId();
  }

  async confirmPayment() {
    if (this.pendingCount() > 0) {
      Swal.fire({
        icon: 'warning',
        title: 'Items Still Pending',
        text: `${this.pendingCount()} item${this.pendingCount() === 1 ? ' is' : 's are'} still pending fulfillment. Deliver all ordered items before settling this tab.`,
        background: '#1e293b',
        color: '#fff',
        confirmButtonColor: '#f97316',
        confirmButtonText: 'Back to Order',
      }).then(() => {
        this.router.navigate(['/tabs/detail', this.tabId()]);
      });
      return;
    }
      if (this.needsTerminal) {
        Swal.fire({ icon: 'warning', title: 'Terminal Required', text: 'Please select a POS terminal to process this payment.', background: '#1e293b', color: '#fff', confirmButtonColor: '#f97316' });
        return;
      }

    if (!(await this.checks.beforeTaking(this.tabId()))) return;
    if (!(await this.settleEarnedDiscount())) return;

    Swal.fire({
      title: 'Confirm Payment?',
      html: `
        <div style="text-align:left;font-size:14px;line-height:1.6;">
          <p style="margin:0 0 12px;">Once confirmed, this transaction <strong>cannot be reversed</strong> through the terminal. Any refund or adjustment must be handled by management.</p>
          <p style="margin:0 0 12px;">Please verify the following before proceeding:</p>
          <ul style="padding-left:18px;margin:0 0 12px;">
            <li>The amount entered is correct.</li>
            <li>The payment method selected matches what the guest is using.</li>
          </ul>
          <p style="margin:0;opacity:0.7;font-size:12px;">By confirming, you accept responsibility for this transaction.</p>
        </div>
      `,
      icon: 'question',
      showCancelButton: true,
      confirmButtonText: 'Payment completed',
      cancelButtonText: 'Cancel',
      confirmButtonColor: '#f97316',
      cancelButtonColor: '#6b7280',
      background: '#1e293b',
      color: '#fff',
    }).then(result => {
      if (!result.isConfirmed) return;

      this.isProcessing.set(true);
      const amount = Math.round(parseFloat(this.currentAmount().replace(/,/g, '')) * 100);
      const apiMethod = this.selectedMethod === 'ussd' ? 'transfer' : this.selectedMethod;

      if (this.selectedMethod !== 'cash') {
        const terminal = this.terminals().find(t => t.id === this.selectedTerminalId());
        const serial = terminal?.serialNumber ?? '';
        // The terminal request is tied to the bill, so it needs the bill's own id.
        const billId = this.bill()?.id;
        if (serial && billId) {
          this.settleViaTerminal(terminal, serial, amount, apiMethod, billId);
          return;
        }
      }

      // No terminal serial (or cash) — fall back to the legacy manual record.
      this.recordPaymentLegacy(amount, apiMethod, this.selectedTerminalId());
    });
  }

  /**
   * Push a payment request to the physical POS terminal via the branch
   * Moniepoint ERP credential. The guest completes the transaction at the
   * terminal; the Moniepoint webhook then settles the bill (matched by the
   * bill payment reference), surfacing as `paidAt` via normal bill polling.
   */
  private settleViaTerminal(terminal: any, serial: string, amount: number, apiMethod: string, billId: string) {
    this.pushStatus.set('sending');
    this.erp.push({
      terminalSerial: serial,
      amount,
      billId,
      paymentMethod: apiMethod === 'transfer' ? 'POS_TRANSFER' : 'CARD_PURCHASE',
    }).subscribe({
      next: () => {
        this.pushStatus.set('pending');
        this.startPaymentPolling(this.tabId());
        this.startPushPolling(billId);
      },
      error: (err) => {
        this.isProcessing.set(false);
        this.pushStatus.set('');
        if (err?.details?.meta?.code === 'PAYMENT_IN_PROGRESS') {
          this.checks.explain(this.tabId(), err);
          return;
        }
        const message = err?.serverMessage || err?.message || 'Could not send the payment request to the terminal.';
        Swal.fire({
          icon: 'error',
          title: 'Terminal Push Failed',
          text: `${message}\n\nYou can still record the payment manually.`,
          confirmButtonText: 'Record Manually',
          showCancelButton: true,
          cancelButtonText: 'Cancel',
          confirmButtonColor: '#f97316',
          cancelButtonColor: '#6b7280',
          background: '#1e293b',
          color: '#fff',
        }).then(r => {
          if (r.isConfirmed) this.recordPaymentLegacy(amount, apiMethod, terminal?.id);
        });
      }
    });
  }

  /** Watch the push + the linked bill until the terminal settles it. */
  private startPushPolling(billId: string) {
    this.stopPushPolling();
    this.pushPollSubscription = interval(3000).pipe(
      switchMap(() => this.erp.listPushes({ billId }).pipe(
        catchError(() => of({ pushes: [] as MoniepointErpPush[] }))
      ))
    ).subscribe({
      next: (res) => {
        const push = (res.pushes ?? [])[0];
        if (!push) return;
        this.pushStatus.set(push.status);
        if (push.status === 'paid' || push.settled) {
          this.stopPushPolling();
          return; // bill polling will navigate once paidAt is set
        }
        if (push.status === 'declined' || push.status === 'expired' || push.status === 'cancelled') {
          this.stopPushPolling();
          this.isProcessing.set(false);
          this.pushStatus.set('');
          Swal.fire({
            icon: 'error',
            title: `Payment ${push.status.charAt(0).toUpperCase() + push.status.slice(1)}`,
            text: push.error || 'The terminal did not complete the payment. Ask the guest to try again or record manually.',
            confirmButtonText: 'Record Manually',
            showCancelButton: true,
            cancelButtonText: 'Keep Waiting',
            confirmButtonColor: '#f97316',
            cancelButtonColor: '#6b7280',
            background: '#1e293b',
            color: '#fff',
          }).then(r => {
            if (r.isConfirmed) {
              const amount = Math.round(parseFloat(this.currentAmount().replace(/,/g, '')) * 100);
              const terminal = this.terminals().find(t => t.id === this.selectedTerminalId());
              this.recordPaymentLegacy(
                amount,
                this.selectedMethod === 'ussd' ? 'transfer' : this.selectedMethod,
                terminal?.id
              );
            }
          });
          return;
        }
        // Still pending — give up after ~3 minutes and surface a manual option.
        this.pushPollCount++;
        if (this.pushPollCount > 60) {
          this.stopPushPolling();
          this.isProcessing.set(false);
          this.pushStatus.set('');
          Swal.fire({
            icon: 'warning',
            title: 'Still Waiting for Terminal',
            text: 'The push is pending but the terminal has not completed the payment. Record it manually?',
            confirmButtonText: 'Record Manually',
            showCancelButton: true,
            cancelButtonText: 'Keep Waiting',
            confirmButtonColor: '#f97316',
            cancelButtonColor: '#6b7280',
            background: '#1e293b',
            color: '#fff',
          }).then(r => {
            if (r.isConfirmed) {
              const amount = Math.round(parseFloat(this.currentAmount().replace(/,/g, '')) * 100);
              const terminal = this.terminals().find(t => t.id === this.selectedTerminalId());
              this.recordPaymentLegacy(
                amount,
                this.selectedMethod === 'ussd' ? 'transfer' : this.selectedMethod,
                terminal?.id
              );
            }
          });
        }
      },
      error: () => undefined,
    });
  }

  /** Legacy path: marks the bill paid immediately via bills/tab/:id/pay. */
  private recordPaymentLegacy(amount: number, apiMethod: string, terminalId?: string) {
    this.isProcessing.set(true);
    this.offlineData.recordPayment(this.tabId(), {
      amount,
      method: apiMethod,
      terminal_id: terminalId || undefined,
    }).then(async (bill) => {
      this.isProcessing.set(false);
      this.pushStatus.set('');
      // The guest got there first: the poll below shows their payment.
      if (await this.checks.alreadyPaidOnline(bill)) return;
      this.isSuccess.set(true);
      this.startPaymentPolling(this.tabId());
      setTimeout(() => this.router.navigate(['/tabs/payment-success', this.tabId()], {
        state: {
          terminalLabel: this.selectedTerminalLabel(),
          showConfetti: true,
        }
      }), 1000);
    }).catch((err) => {
      this.isProcessing.set(false);
      this.pushStatus.set('');
      this.checks.explain(this.tabId(), err);
    });
  }

  getButtonText(): string {
    if (this.isProcessing()) {
      if (this.pushStatus() === 'sending') return 'Sending to Terminal...';
      if (this.pushStatus() === 'pending') return 'Waiting for Terminal Payment...';
      return 'Processing...';
    }
    if (this.isSuccess()) return this.isAutoConfirmed() ? 'Payment Auto-Confirmed' : 'Payment Successful ✓';
    return 'Payment completed';
  }

  goBack() {
    this.stopPaymentPolling();
    this.router.navigate(['/tabs/bill', this.tabId()]);
  }

  addItems() {
    this.stopPaymentPolling();
    this.router.navigate(['/menu'], {
      queryParams: { tabId: this.tabId() }
    });
  }

  get currentRole(): string {
    return (localStorage.getItem('userRole') || '').toLowerCase();
  }

  get canConfirmCashAtCounter(): boolean {
    return ['supervisor', 'manager', 'owner'].includes(this.currentRole);
  }

  isCashPending = computed(() => {
    const b = this.bill() as any;
    if (!b || b.paidAt) return false;
    const status = b.paymentStatus ?? b.payment_status;
    const method = b.method;
    return status === 'pending_cash' || (status === 'pending' && method === 'cash');
  });

  get showCounterCashConfirm(): boolean {
    return this.isCashPending() && this.canConfirmCashAtCounter;
  }

  confirmCashAtCounter() {
    if (this.isProcessing() || (this.bill() as any)?.paidAt) return;
    this.isProcessing.set(true);
    this.billsApi.confirmCash(this.tabId()).subscribe({
      next: async (bill) => {
        this.isProcessing.set(false);
        if (await this.checks.alreadyPaidOnline(bill)) return;
        this.isSuccess.set(true);
        this.isAutoConfirmed.set(true);
        setTimeout(() => this.router.navigate(['/tabs/payment-success', this.tabId()], {
          state: { terminalLabel: 'Cash (Counter)', showConfetti: true }
        }), 1000);
      },
      error: (err) => {
        this.isProcessing.set(false);
        this.checks.explain(this.tabId(), err);
      }
    });
  }
}
