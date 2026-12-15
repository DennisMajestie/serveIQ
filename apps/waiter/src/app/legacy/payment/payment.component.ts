import { Component, OnInit, inject, signal, computed, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, ActivatedRoute } from '@angular/router';
import { BillsApiService, TabsApiService, TablesApiService, PosApiService } from '@serveiq/shared/data-access';
import { Bill, Tab, Table } from '@serveiq/shared/models';
import Swal from 'sweetalert2';
import { PaymentCheckService } from '../../payments/payment-check.service';
import { EarnedDiscountService } from '../../services/earned-discount.service';

@Component({
  selector: 'app-legacy-payment',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './payment.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrls: ['./payment.component.scss']
})
export class LegacyPaymentComponent implements OnInit {
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  private billsApi = inject(BillsApiService);
  private tabService = inject(TabsApiService);
  private tableService = inject(TablesApiService);
  private posApi = inject(PosApiService);
  private earnedDiscount = inject(EarnedDiscountService);
  private checks = inject(PaymentCheckService);

  tabId = signal('');
  table = signal<Table | null>(null);
  tabType = signal<string>('');
  bill = signal<Bill | null>(null);
  isLoading = signal(true);
  selectedMethod: 'cash' | 'card' | 'transfer' | 'ussd' = 'cash';
  isTakeaway = computed(() => this.tabType() === 'takeaway');
  currentAmount = signal('0');
  isEditingAmount = false;
  isProcessing = signal(false);
  isSuccess = signal(false);
  terminals = signal<any[]>([]);
  selectedTerminalId = signal('');
  selectedTerminalLabel = computed(() => {
    const id = this.selectedTerminalId();
    if (!id) return '';
    return this.terminals().find(t => t.id === id)?.label ?? '';
  });

  orders = signal<any[]>([]);

  pendingCount = computed(() => this.orders().filter(o => {
    const s = (o.order_status ?? o.orderStatus ?? '').toString().toLowerCase();
    const billable = s !== 'declined' && s !== 'cancelled';
    const fulfilled = s === 'delivered' || s === 'completed';
    return billable && !fulfilled && s !== 'pending_payment_approval';
  }).length);

  ngOnInit() {
    this.route.paramMap.subscribe(params => {
      const id = params.get('id');
      if (id) {
        this.tabId.set(id);
        this.loadTableInfo(id);
        this.loadBill(id);
        this.loadTerminals();
      }
    });
    // Opened from an alert: the guest already said how they want to pay.
    this.route.queryParamMap?.subscribe((params) => {
      const method = params.get('method');
      if (method === 'cash' || method === 'card') this.selectMethod(method);
    });
  }

  private loadTerminals() {
    this.posApi.getAll().subscribe({
      next: (terminals) => this.terminals.set(Array.isArray(terminals) ? terminals : []),
      error: () => undefined
    });
  }

  loadTableInfo(tabId: string) {
    this.tabService.getTab(tabId).subscribe({
      next: (tab: Tab) => {
        this.tabType.set((tab as any).tabType ?? (tab as any).tab_type ?? '');
        if (this.isTakeaway() && this.selectedMethod === 'cash') {
          this.selectedMethod = 'card';
        }
        if (tab.tableId) {
          this.tableService.getTable(tab.tableId).subscribe({
            next: (table) => this.table.set(table)
          });
        }
      }
    });
  }

  private loadBill(tabId: string) {
    this.billsApi.getReceipt(tabId).subscribe({
      next: (receipt: any) => {
        const b = receipt.bill as Bill;
        this.bill.set(b);
        this.orders.set(receipt.orders || []);
        this.currentAmount.set((b.totalKobo / 100).toFixed(2));
        this.isLoading.set(false);
      },
      error: () => this.isLoading.set(false)
    });
  }

  get totalDueNaira(): string {
    const total = this.bill()?.totalKobo ?? 0;
    return (total / 100).toLocaleString('en-NG', { minimumFractionDigits: 2 });
  }

  get formattedAmount(): string {
    const parts = this.currentAmount().split('.');
    parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return parts.join('.');
  }

  selectMethod(method: 'cash' | 'card' | 'transfer' | 'ussd') {
    this.selectedMethod = method;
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
      Swal.fire({ icon: 'warning', title: 'Items Pending Fulfillment', text: `${this.pendingCount()} item${this.pendingCount() === 1 ? ' is' : 's are'} still pending fulfillment. Mark all items as delivered before completing payment.`, background: '#1e293b', color: '#fff', confirmButtonColor: '#f97316' });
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

      this.billsApi.recordPayment(this.tabId(), {
        amount,
        method: apiMethod,
        terminal_id: this.selectedMethod !== 'cash' ? this.selectedTerminalId() || undefined : undefined,
      }).subscribe({
        next: async (bill) => {
          this.isProcessing.set(false);
          await this.checks.alreadyPaidOnline(bill);
          this.isSuccess.set(true);
          setTimeout(() => this.router.navigate(['/tabs/receipt', this.tabId()], {
            state: {
              terminalLabel: this.selectedTerminalLabel(),
              showConfetti: true,
            }
          }), 1000);
        },
        error: (err) => {
          this.isProcessing.set(false);
          this.checks.explain(this.tabId(), err);
        }
      });
    });
  }

  getButtonText(): string {
    if (this.isProcessing()) return 'Processing...';
    if (this.isSuccess()) return 'Payment Successful ✓';
    return 'Payment completed';
  }

  goBack() {
    this.router.navigate(['/tabs/bill', this.tabId()]);
  }
}
