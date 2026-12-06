import { Component, OnInit, inject, signal, computed, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { BillsApiService, TablesApiService, TabsApiService, OrdersApiService, MenuApiService, BusinessApiService, OfflineCacheService } from '@serveiq/shared/data-access';
import { Bill, Tab, Table, MenuItem, Business } from '@serveiq/shared/models';
import { catchError, of, switchMap, map, from } from 'rxjs';
import Swal from 'sweetalert2';
import { CurrencyContextService } from '../../services/currency-context.service';
import { OfflineDataService } from '../../services/offline-data.service';

@Component({
  selector: 'app-bill',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './bill.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrls: ['./bill.component.scss']
})
export class BillComponent implements OnInit {
  businessName = localStorage.getItem('businessName') || 'ServeIQ';
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private billService = inject(BillsApiService);
  private tableService = inject(TablesApiService);
  private tabService = inject(TabsApiService);
  private ordersService = inject(OrdersApiService);
  private menuService = inject(MenuApiService);
  private businessApi = inject(BusinessApiService);
  private currency = inject(CurrencyContextService);
  private offlineData = inject(OfflineDataService);
  private cache = inject(OfflineCacheService);

  private currentDiscountKobo = 0;

  tabId = signal('');
  bill = signal<Bill | null>(null);
  table = signal<Table | null>(null);
  isLoading = signal(true);
  error = signal('');
  waiterName = signal('Waiter');
  time = signal(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
  menuItems = signal<MenuItem[]>([]);
  businessSettings = signal<Business | null>(null);

  subtotalNaira = computed(() => (this.bill()?.subtotalKobo ?? 0) / 100);
  serviceChargeNaira = computed(() => (this.bill()?.serviceChargeKobo ?? 0) / 100);
  discountNaira = computed(() => (this.bill()?.discountKobo ?? 0) / 100);
  totalNaira = computed(() => (this.bill()?.totalKobo ?? 0) / 100);

  items = computed(() => this.bill()?.orderItems ?? []);

  pendingItems = computed(() => this.items().filter(i => {
    const s = ((i as any).orderStatus ?? (i as any).order_status ?? '').toString().toLowerCase();
    const billable = s !== 'declined' && s !== 'cancelled';
    const fulfilled = s === 'delivered' || s === 'completed';
    return billable && !fulfilled && s !== 'pending_payment_approval';
  }));

  pendingCount = computed(() => this.pendingItems().length);

  currencySymbol = computed(() => this.currency.getSymbol());
  currencyCode = computed(() => this.currency.getCode());

  getSubtotal = () => this.subtotalNaira();
  getVat = () => Math.round((this.subtotalNaira() * (this.businessSettings()?.taxRate || 7.5) / 100) * 100) / 100;
  getServiceCharge = () => this.serviceChargeNaira();
  getTotal = () => this.totalNaira();

  formatAmount(amount: number): string {
    return this.currency.formatPlain(amount);
  }

  formatKobo(kobo: number): string {
    return this.currency.formatKobo(kobo);
  }

  ngOnInit() {
    this.menuService.getAllItems().subscribe({
      next: (items) => this.menuItems.set(items || []),
      error: () => undefined
    });
    this.businessApi.getBusiness().subscribe({
      next: (business) => this.businessSettings.set(business),
      error: () => undefined
    });
    this.route.paramMap.subscribe(params => {
      const id = params.get('id');
      if (id) {
        this.tabId.set(id);
        this.loadTabAndGenerateBill(id);
      }
    });
  }

  getItemName(item: any): string {
    const directName = item.menuItemName || item.menu_item_name || '';
    if (directName) return directName;
    const menuItemId = item.menuItemId ?? item.menu_item_id ?? '';
    if (!menuItemId) return 'Unknown Item';
    const menuItem = this.menuItems().find(m => m.id === menuItemId);
    return menuItem?.name || 'Unknown Item';
  }

  private orderStatusOf(item: any): string {
    return (item?.orderStatus ?? item?.order_status ?? '').toString().toLowerCase();
  }

  isFulfilled(item: any): boolean {
    const s = this.orderStatusOf(item);
    return s === 'delivered' || s === 'completed';
  }

  isPending(item: any): boolean {
    const s = this.orderStatusOf(item);
    const billable = s !== 'declined' && s !== 'cancelled';
    return billable && !this.isFulfilled(item) && s !== 'pending_payment_approval';
  }

  statusLabel(item: any): string {
    const labels: Record<string, string> = {
      pending_payment_approval: 'Awaiting Payment',
      pending_supervisor_approval: 'Pending Approval',
      approved: 'Approved',
      assigned_to_department: 'In Kitchen',
      preparing: 'Preparing',
      ready_for_pickup: 'Ready for Pickup',
      out_for_delivery: 'Out for Delivery',
      delivered: 'Delivered',
      completed: 'Completed',
      declined: 'Declined',
      cancelled: 'Cancelled',
    };
    return labels[this.orderStatusOf(item)] ?? 'Pending';
  }

  loadTabAndGenerateBill(tabId: string) {
    this.offlineData.getTab(tabId).subscribe({
      next: (tab: Tab | null) => {
        if (!tab) { this.loadBill(tabId); return; }
        this.waiterName.set((tab as any).waiter?.fullName || 'Waiter');
        if (tab.tableId) {
          this.tableService.getTable(tab.tableId).subscribe({
            next: (table) => this.table.set(table)
          });
        }
        this.loadBill(tabId);
      },
      error: () => {
        this.loadBill(tabId);
      }
    });
  }

  private mapOrderItems(items: any[]): any[] {
    return (items || []).map((o: any) => ({
      ...o,
      menuItemId: o.menuItemId ?? o.menu_item_id ?? o.menuItem?.id ?? o.menu_item?.id ?? '',
      priceKobo: o.priceKobo ?? o.unitPriceKobo ?? o.unit_price_kobo ?? 0,
    }));
  }

  private buildBillFromOrders(tabId: string, discountKobo: number, orderItems: any[]): Bill {
    const subtotalKobo = orderItems.reduce((s, o) => s + (o.priceKobo || 0) * (o.quantity || 1), 0);
    const serviceChargePercent = Number(this.businessSettings()?.serviceChargePercent ?? 10);
    const serviceChargeKobo = Math.round(subtotalKobo * (serviceChargePercent / 100));
    const vatKobo = Math.round(subtotalKobo * 0.075);
    const totalKobo = subtotalKobo + serviceChargeKobo + vatKobo - discountKobo;
    return {
      id: '',
      tabId,
      branchId: '',
      subtotalKobo,
      serviceChargeKobo,
      serviceChargePercent,
      discountKobo,
      totalKobo,
      createdAt: new Date(),
      orderItems,
    };
  }

  private withVatInTotal(bill: Bill): Bill {
    const subtotalKobo = bill.subtotalKobo ?? 0;
    const taxRate = Number(this.businessSettings()?.taxRate ?? 7.5);
    const vatKobo = Math.round(subtotalKobo * (taxRate / 100));
    const totalKobo = Math.max(
      0,
      subtotalKobo + (bill.serviceChargeKobo ?? 0) + vatKobo - (bill.discountKobo ?? 0),
    );
    return { ...bill, totalKobo };
  }

  private loadBill(tabId: string) {
    this.isLoading.set(true);
    this.error.set('');

    const withOrders = (bill: Bill | null) =>
      this.offlineData.getOrdersByTab(tabId).pipe(
        map(orders => {
          const orderItems = this.mapOrderItems(orders);
          if (!bill) return this.buildBillFromOrders(tabId, this.currentDiscountKobo, orderItems);
          bill.orderItems = orderItems;
          this.currentDiscountKobo = bill.discountKobo;
          return bill;
        }),
        catchError(() => (bill ? of(bill) : of(null)))
      );

    this.offlineData.getBill(tabId).pipe(
      switchMap(bill =>
        bill
          ? of(bill)
          : from(this.offlineData.generateBill(tabId)).pipe(
              map(gen => ((gen as any)?.offline || !(gen as any)?.id) ? null : gen),
              catchError(() => of(null))
            )
      ),
      switchMap(bill => withOrders(bill)),
      catchError(() =>
        this.offlineData.getOrdersByTab(tabId).pipe(
          map(orders => this.buildBillFromOrders(tabId, this.currentDiscountKobo, this.mapOrderItems(orders))),
          catchError(() => of(null))
        )
      )
    ).subscribe((bill: Bill | null) => {
      if (!bill) {
        this.error.set('Could not generate bill. Please try again.');
        this.isLoading.set(false);
        return;
      }
      const settled = this.withVatInTotal(bill);
      this.cache.upsert('bills', { ...settled, tab_id: (settled as any).tab_id ?? (settled as any).tabId });
      this.bill.set(settled);
      this.isLoading.set(false);
    });
  }

  proceedToPayment() {
    this.router.navigate(['/tabs/payment', this.tabId()]);
  }

  goBack() {
    this.router.navigate(['/tabs/detail', this.tabId()]);
  }

  addItems() {
    this.router.navigate(['/menu'], {
      queryParams: { tabId: this.tabId() }
    });
  }

  get hasDiscount(): boolean {
    return (this.bill()?.discountKobo ?? 0) > 0;
  }

  readonly discountAward = computed(() => {
    const business = this.businessSettings();
    const percent = Number(business?.discountPercent ?? 0) || 0;
    const minOrderKobo = Number(business?.discountMinOrderAmount ?? 0) || 0;
    const subtotalKobo = this.bill()?.subtotalKobo ?? 0;
    const eligible =
      percent > 0 && subtotalKobo > 0 && subtotalKobo >= minOrderKobo;
    return {
      eligible,
      percent,
      amountKobo: eligible ? Math.round(subtotalKobo * (percent / 100)) : 0,
    };
  });

  applyDiscount() {
    const award = this.discountAward();
    if (!award.eligible) return;

    Swal.fire({
      title: 'Apply Discount',
      html: `
        <div style="color: #a0a0a0; font-size: 14px; margin-bottom: 8px;">
          This order earned <strong style="color: #4be277;">${award.percent}% off</strong>.
        </div>
        <div style="color: #fff; font-size: 28px; font-weight: 700; font-family: 'JetBrains Mono', monospace;">
          -${this.currencySymbol()}${this.formatAmount(award.amountKobo / 100)}
        </div>
      `,
      showCancelButton: true,
      confirmButtonText: 'Apply Discount',
      cancelButtonText: 'Cancel',
      confirmButtonColor: '#4be277',
    }).then(result => {
      if (result.isConfirmed) {
        this.applyDiscountToBill(award.amountKobo, award.percent);
      }
    });
  }

  removeDiscount() {
    Swal.fire({
      title: 'Remove Discount?',
      text: 'This will remove the current discount and regenerate the bill.',
      icon: 'question',
      showCancelButton: true,
      confirmButtonColor: '#EF4444',
      confirmButtonText: 'Remove',
      cancelButtonText: 'Cancel'
    }).then(result => {
      if (result.isConfirmed) {
        this.applyDiscountToBill(0);
      }
    });
  }

  private applyDiscountToBill(discountKobo: number, discountPercent?: number) {
    this.isLoading.set(true);
    this.error.set('');
    const payload = discountPercent != null
      ? { discountPercent }
      : { discountKobo };
    this.billService.applyDiscount(this.tabId(), payload).pipe(
      switchMap((bill) =>
        this.offlineData.getOrdersByTab(this.tabId()).pipe(
          map((items) => {
            const orderItems = this.mapOrderItems(items);
            bill.orderItems = orderItems;
            this.currentDiscountKobo = bill.discountKobo;
            return { ...bill, ...this.buildBillFromOrders(this.tabId(), bill.discountKobo ?? discountKobo, orderItems), orderItems };
          }),
          catchError(() => of(bill))
        )
      ),
      catchError((err: any) => {
        const status = err?.statusCode ?? err?.status;
        const msg = err?.serverMessage || err?.message;
        if (typeof status === 'number' && status >= 400 && status !== 0) {
          this.error.set(msg || 'Could not apply discount. Please try again.');
          return of(null);
        }
        return from(this.offlineData.applyDiscount(this.tabId(), discountKobo)).pipe(
          switchMap((bill) =>
            this.offlineData.getOrdersByTab(this.tabId()).pipe(
              map((items) => {
                const orderItems = this.mapOrderItems(items);
                const computed = this.buildBillFromOrders(this.tabId(), discountKobo, orderItems);
                this.currentDiscountKobo = discountKobo;
                return { ...computed, ...bill, orderItems };
              }),
              catchError(() => of(bill))
            )
          ),
          catchError(() =>
            this.offlineData.getOrdersByTab(this.tabId()).pipe(
              map((items) => {
                const orderItems = this.mapOrderItems(items);
                this.currentDiscountKobo = discountKobo;
                return this.buildBillFromOrders(this.tabId(), discountKobo, orderItems);
              }),
              catchError(() => of(null))
            )
          )
        );
      })
    ).subscribe((bill: Bill | null) => {
      if (!bill) {
        if (!this.error()) {
          this.error.set('Could not apply discount. Please try again.');
        }
        this.isLoading.set(false);
        return;
      }
      this.cache.upsert('bills', { ...bill, tab_id: (bill as any).tab_id ?? (bill as any).tabId });
      this.bill.set(bill);
      this.isLoading.set(false);
    });
  }
}