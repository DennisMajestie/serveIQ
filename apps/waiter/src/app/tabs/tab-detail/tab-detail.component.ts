import { Component, OnInit, OnDestroy, inject, signal, computed, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { TabsApiService, OrdersApiService, TablesApiService, BusinessApiService, ENVIRONMENT_CONFIG, showApiErrorToast, NotificationsApiService, OfflineCacheService } from '@serveiq/shared/data-access';
import { Tab, OrderItem, Table, MenuItem, escapeHtml, resolveImageUrl, OrderGroup, NotificationType } from '@serveiq/shared/models';
import Swal from 'sweetalert2';
import { interval, Subscription, from } from 'rxjs';
import { CurrencyContextService } from '../../services/currency-context.service';
import { OfflineDataService } from '../../services/offline-data.service';

@Component({
  selector: 'app-tab-detail',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './tab-detail.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrls: ['./tab-detail.component.scss']
})
export class TabDetailComponent implements OnInit, OnDestroy {
  businessName = localStorage.getItem('businessName') || 'ServeIQ';
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private tabService = inject(TabsApiService);
  private orderService = inject(OrdersApiService);
  private tableService = inject(TablesApiService);
  private env = inject(ENVIRONMENT_CONFIG);
  private notificationsApi = inject(NotificationsApiService);
  private currency = inject(CurrencyContextService);
  private businessApi = inject(BusinessApiService);
  private offlineData = inject(OfflineDataService);
  private cache = inject(OfflineCacheService);

  businessSettings = signal<any>(null);
  tabId = signal('');
  tab = signal<Tab | null>(null);
  table = signal<Table | null>(null);
  items = signal<OrderItem[]>([]);
  menuItems = signal<MenuItem[]>([]);
  isLoading = signal(true);
  toastMessage = signal<string | null>(null);

  activeOrder = signal<OrderGroup | null>(null);
  orderStatus = computed(() => {
    const statuses = (this.activeOrder()?.items ?? [])
      .map((item: any) => (item?.orderStatus ?? item?.order_status ?? '') as string)
      .map((s) => s.toUpperCase())
      .filter(Boolean);
    const terminal = ['DELIVERED', 'COMPLETED', 'DECLINED', 'CANCELLED'];
    return statuses.find((s) => !terminal.includes(s)) ?? statuses[0] ?? null;
  });
  declineReason = computed(() => this.activeOrder()?.items[0]?.declineReason ?? null);
  timerEndsAt = computed(() => this.activeOrder()?.timerEndsAt ?? null);
  trackingCode = computed(() => this.activeOrder()?.trackingCode ?? this.activeOrder()?.items[0]?.trackingCode ?? (this.tab() as any)?.trackingCode ?? null);
  canViewBill = computed(() => this.billableItems().length > 0);

  getOrderStatus(item: any): string {
    const s = item?.orderStatus ?? item?.order_status ?? '';
    return (s as string).toUpperCase() || 'PENDING';
  }

  isStatusBillable(item: any): boolean {
    const s = (this.getOrderStatus(item)).toLowerCase();
    return s !== 'declined' && s !== 'cancelled';
  }

  isStatusFulfilled(item: any): boolean {
    const s = this.getOrderStatus(item).toLowerCase();
    return s === 'delivered' || s === 'completed';
  }

  billableItems = computed(() => this.items().filter(i => this.isStatusBillable(i)));

  pendingItems = computed(() =>
    this.items().filter(i => {
      const s = this.getOrderStatus(i).toLowerCase();
      return (
        this.isStatusBillable(i) &&
        !this.isStatusFulfilled(i) &&
        s !== 'pending_payment_approval'
      );
    })
  );

  pendingCount = computed(() => this.pendingItems().length);

  orderRounds = computed(() => {
    const map = new Map<number, { round: number; items: any[] }>();
    for (const item of this.items() as any[]) {
      const raw = (item as any).roundNumber ?? (item as any).round_number ?? 1;
      const round = typeof raw === 'number' ? raw : parseInt(raw, 10) || 1;
      const entry = map.get(round) ?? { round, items: [] };
      entry.items.push(item);
      map.set(round, entry);
    }
    return [...map.values()].sort((a, b) => a.round - b.round);
  });

  getStatusLabel(item: any): string {
    const labels: Record<string, string> = {
      PENDING_PAYMENT_APPROVAL: 'Awaiting Payment',
      PENDING_SUPERVISOR_APPROVAL: 'Pending Approval',
      APPROVED: 'Approved',
      ASSIGNED_TO_DEPARTMENT: 'In Kitchen',
      PREPARING: 'Preparing',
      READY_FOR_PICKUP: 'Ready for Pickup',
      OUT_FOR_DELIVERY: 'Out for Delivery',
      DELIVERED: 'Delivered',
      COMPLETED: 'Completed',
      DECLINED: 'Declined',
      CANCELLED: 'Cancelled',
    };
    return labels[this.getOrderStatus(item)] ?? 'Pending';
  }

  getStatusClass(item: any): string {
    const s = this.getOrderStatus(item);
    if (s === 'DELIVERED' || s === 'COMPLETED') return 'status-delivered';
    if (s === 'DECLINED' || s === 'CANCELLED') return 'status-declined';
    if (s === 'PENDING_SUPERVISOR_APPROVAL') return 'status-pending';
    if (s === 'READY_FOR_PICKUP' || s === 'OUT_FOR_DELIVERY') return 'status-ready';
    if (s === 'PREPARING' || s === 'ASSIGNED_TO_DEPARTMENT') return 'status-preparing';
    return 'status-pending';
  }

  getDeliveredAt(item: any): string {
    const raw = item?.deliveredAt ?? item?.delivered_at ?? null;
    if (!raw) return '';
    const d = new Date(raw);
    if (isNaN(d.getTime())) return '';
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }
  /** Tracks whether the order was seen in the ready-for-pickup list */
  private readyOrderRef = signal<OrderGroup | null>(null);
  /** Set when the order leaves the ready list (supervisor confirmed pickup) */
  private confirmedPickup = signal(false);

  isTakeawayTab = computed(() => this.tab()?.tabType === 'takeaway');

  /** Dine-in is status-driven: "on its way" shows as soon as the order is
   *  OUT_FOR_DELIVERY (supervisor confirmed pickup). Takeaway keeps the
   *  ready-list heuristic flow. */
  canDeliver = computed(() => {
    if (this.isTakeawayTab()) return this.confirmedPickup();
    return this.orderStatus() === 'OUT_FOR_DELIVERY';
  });

  /** Still "cooking" after its time: the cook most likely forgot to tap Done. */
  overdueItems(): any[] {
    return (this.activeOrder()?.items ?? []).filter(
      (item: any) =>
        !item._actionDone &&
        this.getOrderStatus(item) === 'PREPARING' &&
        this.hasItemCountdown(item) &&
        this.itemRemainingSeconds(item) === 0,
    );
  }

  copiedId = signal<string | null>(null);

  copyToClipboard(value: string) {
    navigator.clipboard.writeText(value);
    this.copiedId.set(value);
    this.showToast('Copied!');
    setTimeout(() => { this.copiedId.set(null); }, 2000);
  }

  markDelivered(
    items: any[] = (this.activeOrder()?.items ?? []).filter((item: any) =>
      !(item as any)._actionDone &&
      ['READY_FOR_PICKUP', 'OUT_FOR_DELIVERY'].includes(this.getOrderStatus(item)),
    ),
  ) {
    if (items.length === 0) {
      Swal.fire({ icon: 'info', title: 'Nothing to deliver', text: 'No items are ready for delivery.', background: '#0b1220', color: '#fca5a5' });
      return;
    }
    Swal.fire({
      title: 'Confirm Delivery',
      text: `Mark ${items.length} item${items.length > 1 ? 's' : ''} as delivered to the customer?`,
      icon: 'question',
      showCancelButton: true,
      confirmButtonText: 'Yes, Delivered',
      cancelButtonText: 'Cancel',
    }).then(result => {
      if (!result.isConfirmed) return;
      let settled = 0;
      let failed = 0;
      const finish = () => {
        if (settled < items.length) return;
        this.confirmedPickup.set(false);
        this.readyOrderRef.set(null);
        if (failed === 0) {
          Swal.fire({ icon: 'success', title: 'Delivered!', timer: 1500, showConfirmButton: false });
        }
        this.loadTab(this.tabId());
        this.pollOrderStatus();
      };
      items.forEach((item: any) => {
        this.orderService.deliverOrder(item.id).subscribe({
          next: () => {
            item._actionDone = true;
            settled++;
            finish();
          },
          error: (err) => {
            failed++;
            settled++;
            Swal.fire({ icon: 'error', title: 'Error', text: err.error?.message || 'Failed to mark delivered' });
            finish();
          },
        });
      });
    });
  }
  private countdownTick = signal(0);

  get remainingSeconds(): number {
    const _ = this.countdownTick();
    const endsAt = this.timerEndsAt();
    if (!endsAt) return 0;
    return Math.max(0, Math.floor((new Date(endsAt).getTime() - Date.now()) / 1000));
  }

  get countdownLabel(): string {
    const s = this.remainingSeconds;
    const m = Math.floor(s / 60);
    const sec = s % 60;
    return `${m.toString().padStart(2, '0')}:${sec.toString().padStart(2, '0')}`;
  }

  hasItemCountdown(item: any): boolean {
    const raw = item?.timerEndsAt ?? item?.timer_ends_at;
    if (!raw) return false;
    if (this.isStatusFulfilled(item)) return false;
    if (['DECLINED', 'CANCELLED'].includes(this.getOrderStatus(item))) return false;
    return Number.isFinite(new Date(raw as any).getTime());
  }

  itemRemainingSeconds(item: any): number {
    this.countdownTick();
    const raw = item?.timerEndsAt ?? item?.timer_ends_at;
    if (!raw) return 0;
    const end = new Date(raw as any).getTime();
    if (!Number.isFinite(end)) return 0;
    return Math.max(0, Math.floor((end - Date.now()) / 1000));
  }

  formatItemCountdown(item: any): string {
    const s = this.itemRemainingSeconds(item);
    const m = Math.floor(s / 60);
    const sec = s % 60;
    return `${m.toString().padStart(2, '0')}:${sec.toString().padStart(2, '0')}`;
  }

  private orderPosted = false;
  private pollSub: Subscription | null = null;
  private countdownInterval: ReturnType<typeof setInterval> | null = null;

  currencySymbol = computed(() => this.currency.getSymbol());
  subtotal = computed(() => {
    const items = this.billableItems();
    return Array.isArray(items) ? items.reduce((sum, i) => sum + (i.priceKobo * i.quantity), 0) : 0;
  });
  vatRate = computed(() => this.businessSettings()?.taxRate ?? 7.5);
  vat = computed(() => Math.round(this.subtotal() * this.vatRate() / 100));
  serviceChargeRate = computed(() => this.businessSettings()?.serviceChargePercent ?? 10);
  serviceCharge = computed(() => Math.round(this.subtotal() * this.serviceChargeRate() / 100));
  total = computed(() => this.subtotal() + this.vat() + this.serviceCharge());

  ngOnInit() {
    this.businessApi.getBusiness().subscribe({
      next: (b) => this.businessSettings.set(b),
    });
    this.route.paramMap.subscribe(params => {
      const id = params.get('id');
      if (id) {
        this.tabId.set(id);
        this.isLoading.set(true);
        this.loadTab(id);
        this.loadMenuItems();
      }
    });

    this.readRouterStateOnce();

    this.pollSub = interval(15000).subscribe(() => {
      this.pollOrderStatus();
      this.pollNotifications();
    });

    this.countdownInterval = setInterval(() => {
      this.countdownTick.update(n => n + 1);
    }, 1000);
  }

  ngOnDestroy() {
    this.pollSub?.unsubscribe();
    if (this.countdownInterval) clearInterval(this.countdownInterval);
  }

  private readRouterStateOnce() {
    if (this.orderPosted) return;

    const state = history.state as { selectedItems?: Array<{ id: string; name: string; qty: number; selectedPortionId?: string; portionName?: string; portionPrice?: number; notes?: string; price: number; department?: string; estimated_preparation_time_seconds?: number }> } | undefined;
    if (state?.selectedItems?.length) {
      this.orderPosted = true;
      this.addItemsFromMenu(state.selectedItems);
      history.replaceState({ ...history.state, selectedItems: undefined }, '');
    }
  }

  loadMenuItems() {
    this.offlineData.getMenu().subscribe({
      next: (items) => this.menuItems.set(items || []),
      error: () => undefined
    });
  }

  getMenuItem(menuItemId: string): MenuItem | undefined {
    return this.menuItems().find(m => m.id === menuItemId);
  }

  getItemName(item: OrderItem): string {
    const directName = item.menuItemName || (item as any).menu_item_name || '';
    if (directName) return directName;

    const menuItemId = item.menuItemId ?? (item as any).menu_item_id ?? '';
    if (!menuItemId) return 'Unknown Item';
    const menuItem = this.getMenuItem(menuItemId);
    return menuItem?.name || 'Unknown Item';
  }

  getItemImage(item: OrderItem): string {
    const menuItemId = item.menuItemId ?? (item as any).menu_item_id ?? '';
    const menuItem = this.getMenuItem(menuItemId);
    return resolveImageUrl(menuItem?.imageUrl, this.env.apiUrl);
  }

  loadTab(id: string) {
    this.cache.getById<Tab>('tabs', id).subscribe(cached => {
      if (cached) {
        this.tab.set(cached);
        if (cached.tableId) {
          this.cache.getById<Table>('tables', cached.tableId).subscribe(t => {
            if (t) this.table.set(t);
          });
        }
        this.loadOrders(id);
      }
    });
    this.offlineData.getTab(id).subscribe({
      next: (tab) => {
        if (tab) {
          this.tab.set(tab);
          this.loadOrders(id);
          this.pollOrderStatus();
          if (tab.tableId) {
            this.offlineData.getTable(tab.tableId).subscribe({
              next: (table) => { if (table) this.table.set(table); }
            });
          }
        }
      },
      error: (err) => {
        const httpStatus = err.status ?? err.statusCode;
        if (httpStatus === 403) {
          const msg = err.serverMessage || err.error?.message || err.error?.detail || 'This table is being served by another waiter';
          this.isLoading.set(false);
          Swal.fire({
            icon: 'warning',
            title: 'Table Unavailable',
            text: msg,
            confirmButtonText: 'Back to Tables',
            confirmButtonColor: '#f97316',
            background: '#1A1A1A',
            color: '#fff'
          }).then(() => this.router.navigate(['/tables']));
        } else {
          this.isLoading.set(false);
        }
      }
    });
  }

  loadOrders(tabId: string) {
    this.cache.getByIndex<any>('orders', 'tab_id', tabId).subscribe(cached => {
      if (cached.length > 0) this.applyOrders(cached);
    });
    this.offlineData.getOrdersByTab(tabId).subscribe({
      next: (items) => {
        if (items && items.length > 0) this.applyOrders(items);
        this.isLoading.set(false);
      },
      error: () => this.isLoading.set(false),
    });
  }

  private applyOrders(items: any[]): void {
    console.debug('loadOrders raw:', items);
    const raw = Array.isArray(items) ? items : [];
    const normalized = raw.map((item: any) => ({
      ...item,
      menuItemId: item.menuItemId ?? item.menu_item_id ?? '',
      priceKobo: item.priceKobo ?? item.price_kobo ?? item.unitPriceKobo ?? item.unit_price_kobo ?? 0,
      quantity: item.quantity ?? item.qty ?? 1
    }));
    console.debug('loadOrders normalized:', normalized);
    // Filter out cancelled/declined orders from API response — they should not
    // reappear after the waiter has removed them locally.
    const filtered = normalized.filter((item: any) => {
      const status = (item.orderStatus ?? item.order_status ?? '').toLowerCase();
      return status !== 'cancelled' && status !== 'declined';
    });
    console.debug('loadOrders filtered:', filtered);
    // Merge instead of replace: when items were just added from the menu, a
    // racing order-fetch (cache or network) can still return the pre-add list
    // and must not wipe the freshly added lines.
    const merged = [...filtered];
    const mergedIds = new Set(merged.map(i => i.id).filter(Boolean));
    for (const item of this.items()) {
      if (!mergedIds.has(item.id)) merged.push(item);
    }
    this.items.set(merged);
    this.isLoading.set(false);
  }

  private pollOrderStatus() {
    const tid = this.tabId();
    if (!tid) return;

    const findMatch = (orders: OrderGroup[] | null) =>
      (orders || []).find(o => o.tabId === tid) || null;

    const setOrder = (items: any[], trackingCode?: string | null) => {
      this.activeOrder.set({
        tabId: tid,
        createdAt: new Date().toISOString(),
        tableId: '',
        tableNumber: '',
        waiterId: '',
        waiterName: '',
        totalKobo: 0,
        items: items.map((o: any) => ({
          ...o,
          orderStatus: o.orderStatus ?? o.order_status ?? 'PENDING',
        })),
        trackingCode,
      } as any);
    };

    const checkTabFallback = () => {
      this.offlineData.getOrdersByTab(tid).subscribe({
        next: (orders) => {
          if (!orders || orders.length === 0) return;
          const statuses = orders.map((o: any) =>
            (((o as any).orderStatus || (o as any).order_status || '') as string).toUpperCase(),
          );
          const terminal = ['DELIVERED', 'COMPLETED', 'DECLINED', 'CANCELLED'];
          const trackingCode = (orders[0] as any).trackingCode ?? (orders[0] as any).tracking_code ?? null;
          if (statuses.some((s) => !terminal.includes(s))) {
            this.confirmedPickup.set(statuses.includes('OUT_FOR_DELIVERY'));
          } else {
            this.confirmedPickup.set(false);
            this.readyOrderRef.set(null);
          }
          setOrder(orders, trackingCode);
        },
        error: () => undefined,
      });
    };

    const onRdy = (ready: OrderGroup[] | null) => {
      const rmatch = findMatch(ready);
      if (rmatch) {
        this.readyOrderRef.set(rmatch);
        this.confirmedPickup.set(false);
        this.activeOrder.set(rmatch);
        return;
      }
      if (this.readyOrderRef()) {
        if (this.isTakeawayTab()) {
          this.confirmedPickup.set(true);
          this.activeOrder.set(this.readyOrderRef());
        } else {
          checkTabFallback();
        }
        return;
      }
      checkTabFallback();
    };

    const next = (orders: OrderGroup[] | null) => {
      const match = findMatch(orders);
      if (match) { this.activeOrder.set(match); return; }
      this.orderService.getPreparing().subscribe({
        next: (preparing) => {
          const pmatch = findMatch(preparing);
          if (pmatch) { this.activeOrder.set(pmatch); return; }
          this.orderService.getReadyForPickup().subscribe({
            next: (rdy) => onRdy(rdy),
            error: () => checkTabFallback()
          });
        },
        error: () => {
          this.orderService.getReadyForPickup().subscribe({
            next: (rdy) => onRdy(rdy),
            error: () => checkTabFallback()
          });
        }
      });
    };

    this.orderService.getPending().subscribe({
      next: (orders) => next(orders),
      error: () => {
        this.orderService.getPreparing().subscribe({
          next: (preparing) => {
            const pmatch = findMatch(preparing);
            if (pmatch) { this.activeOrder.set(pmatch); return; }
            this.orderService.getReadyForPickup().subscribe({
              next: (rdy) => onRdy(rdy),
              error: () => checkTabFallback()
            });
          },
          error: () => {
            this.orderService.getReadyForPickup().subscribe({
              next: (rdy) => onRdy(rdy),
              error: () => checkTabFallback()
            });
          }
        });
      }
    });
  }

  private pollNotifications() {
    this.notificationsApi.getUnread().subscribe({
      next: (notifications) => {
        const relevant = (notifications || []).find(n =>
          (n.type as NotificationType) === 'order_ready' &&
          n.message?.includes(this.tabId())
        );
        if (relevant) {
          this.notificationsApi.markRead(relevant.id).subscribe({ error: () => undefined });
          this.pollOrderStatus();
        }
      },
      error: () => undefined
    });
  }

  submitOrder() {
    if (this.items().length === 0) {
      this.showToast('Add items before submitting');
      return;
    }
    const body = this.items().map(item => ({
      menu_item_id: item.menuItemId ?? (item as any).menu_item_id ?? item.id,
      quantity: item.quantity,
      notes: item.notes || '',
    }));
    this.orderService.addItems(this.tabId(), body).subscribe({
      next: () => {
        Swal.fire({ icon: 'success', title: 'Order Submitted', text: 'Waiting for supervisor approval...', timer: 2000, showConfirmButton: false, background: '#1A1A1A', color: '#fff' });
        this.pollOrderStatus();
      },
      error: (err) => showApiErrorToast(err, 'Failed to submit order')
    });
  }

  viewItemDetail(item: OrderItem) {
    Swal.fire({
      title: this.getItemName(item),
      html: `
        <div style="text-align: left;">
          <div style="display: flex; justify-content: space-between; padding: 8px 0; border-bottom: 1px solid rgba(255,255,255,0.06);">
            <span style="color: #888;">Quantity</span>
            <span style="font-weight: 600;">${item.quantity}x</span>
          </div>
          <div style="display: flex; justify-content: space-between; padding: 8px 0; border-bottom: 1px solid rgba(255,255,255,0.06);">
            <span style="color: #888;">Unit Price</span>
            <span style="font-weight: 600; font-family: 'JetBrains Mono', monospace;">${this.formatKobo(item.priceKobo)}</span>
          </div>
          <div style="display: flex; justify-content: space-between; padding: 8px 0;">
            <span style="color: #888;">Line Total</span>
            <span style="font-weight: 600; font-family: 'JetBrains Mono', monospace;">${this.formatKobo(item.priceKobo * item.quantity)}</span>
          </div>
          ${item.notes ? `
          <div style="padding: 8px 0; border-top: 1px solid rgba(255,255,255,0.06);">
            <div style="color: #888; margin-bottom: 4px;">Notes</div>
            <div style="color: #fff;">${escapeHtml(item.notes)}</div>
          </div>` : ''}
        </div>
      `,
      confirmButtonText: 'Close',
      confirmButtonColor: '#f97316',
      background: '#1A1A1A',
      color: '#fff',
    });
  }

  removeItem(item: OrderItem) {
    Swal.fire({
      title: 'Remove item?',
      text: `Remove ${this.getItemName(item)} from the tab?`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#EF4444',
      confirmButtonText: 'Remove'
    }).then(result => {
      if (result.isConfirmed) {
        from(this.offlineData.deleteOrderItem(item.id)).subscribe({
          next: () => this.items.update(is => is.filter(i => i.id !== item.id))
        });
      }
    });
  }

  addItem() {
    this.router.navigate(['/menu'], {
      queryParams: { tabId: this.tabId() }
    });
  }

  openNotifications() {
    this.router.navigate(['/notifications']);
  }

  private addItemsFromMenu(selectedItems: Array<{ id: string; name: string; qty: number; selectedPortionId?: string; portionName?: string; portionPrice?: number; notes?: string; price: number; department?: string; estimated_preparation_time_seconds?: number }>) {
    const orderItems = selectedItems.map(item => ({
      menu_item_id: item.id,
      name: item.name,
      quantity: item.qty,
      notes: [item.portionName ? `Portion: ${item.portionName}` : '', item.notes].filter(Boolean).join(', '),
      ...(item.department ? { department: item.department } : {}),
      ...(item.estimated_preparation_time_seconds
        ? { estimated_preparation_time_seconds: item.estimated_preparation_time_seconds }
        : {}),
    }));
    from(this.offlineData.addOrderItems(this.tabId(), orderItems)).subscribe({
      next: (response) => {
        const normalized = (response || []).map((item: any) => ({
          ...item,
          menuItemId: item.menuItemId ?? item.menu_item_id ?? '',
          priceKobo: item.priceKobo ?? item.price_kobo ?? item.unitPriceKobo ?? item.unit_price_kobo ?? 0,
          quantity: item.quantity ?? item.qty ?? 1
        }));
        this.items.update(current => [...current, ...normalized]);
        Swal.fire({
          icon: 'success',
          title: 'Success',
          text: `${selectedItems.length} item${selectedItems.length > 1 ? 's' : ''} added to order`,
          timer: 1500,
          showConfirmButton: false
        });
        this.pollOrderStatus();
      },
      error: (err) => {
        console.error('addItems error:', err);
        const names = selectedItems.map(i => i.name).filter(Boolean);
        const fallback = names.length ? `${names.join(', ')} out of stock, retocking in 5min` : 'Item unavailable';
        showApiErrorToast(err, fallback);
      }
    });
  }

  goBack() {
    this.router.navigate(['/tables']);
  }

  showToast(message: string): void {
    this.toastMessage.set(message);
    setTimeout(() => this.toastMessage.set(null), 5000);
  }

  viewBill() {
    this.router.navigate(['/tabs/bill', this.tabId()]);
  }

  closeTab() {
    Swal.fire({
      title: 'Close Tab?',
      text: `Are you sure you want to close this tab? This will generate a bill.`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#F97316',
      confirmButtonText: 'Close Tab'
    }).then(result => {
      if (result.isConfirmed) {
        from(this.offlineData.closeTab(this.tabId())).subscribe({
          next: () => this.router.navigate(['/tabs/bill', this.tabId()]),
          error: () => Swal.fire({ icon: 'error', title: 'Error', text: 'Failed to close tab' })
        });
      }
    });
  }

  formatKobo(kobo: number): string {
    return this.currency.formatKobo(kobo);
  }

  padNumber(n: number | string | undefined | null, len = 2): string {
    return String(n ?? '').padStart(len, '0');
  }
}
