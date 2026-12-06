import { Component, OnInit, OnDestroy, inject, signal, computed, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule, Router } from '@angular/router';
import { TablesApiService, TabsApiService, UserApiService, AuthService, BusinessApiService, ShiftsApiService, NotificationsApiService, OfflineCacheService, NetworkService } from '@serveiq/shared/data-access';
import { Table, Tab, User, Business, Shift, Notification } from '@serveiq/shared/models';
import { forkJoin, interval, Subscription, of } from 'rxjs';
import { firstValueFrom, catchError, delay, retryWhen, take, tap } from 'rxjs';
import { isNetworkError, NETWORK_ERROR_MESSAGE } from '@serveiq/shared/data-access';
import Swal from 'sweetalert2';
import { OfflineDataService } from '../services/offline-data.service';

@Component({
  selector: 'app-tables',
  standalone: true,
  imports: [CommonModule, RouterModule],
  templateUrl: './tables.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrls: ['./tables.component.scss']
})
export class TablesComponent implements OnInit, OnDestroy {
  private tablesApi = inject(TablesApiService);
  private tabsApi = inject(TabsApiService);
  private offlineData = inject(OfflineDataService);
  private cache = inject(OfflineCacheService);
  private network = inject(NetworkService);
  private router = inject(Router);
  private authService = inject(AuthService);
  private userApi = inject(UserApiService);
  private businessApi = inject(BusinessApiService);
  private shiftsApi = inject(ShiftsApiService);
  private notificationsApi = inject(NotificationsApiService);

  branchName = signal('');
  isSynced = signal(false);
  isLoading = signal(true);
  isDataReady = signal(false);
  toastMessage = signal<string | null>(null);
  currentShift = signal<Shift | null>(null);
  hasOpenShift = computed(() => !!(this.currentShift() && this.currentShift()!.status === 'open'));

  tables = signal<Table[]>([]);
  openTabs = signal<Tab[]>([]);
  currentUser = signal<User | null>(null);
  notifications = signal<Notification[]>([]);
  unreadCount = computed(() => this.notifications().filter(n => !n.isRead).length);

  stats = computed(() => {
    const t = this.tables();
    if (!Array.isArray(t)) return { totalTables: 0, available: 0, occupied: 0 };
    return {
      totalTables: t.length,
      available: t.filter(x => x.status === 'available').length,
      occupied: t.filter(x => x.status === 'occupied').length
    };
  });

  vipTables = computed(() => this.tables().filter(t => t.isVip));

  vipOccupied = computed(() => {
    return this.vipTables().filter(t => {
      const tab = this.getActiveTabForTable(t.id);
      return !!tab && (tab.status === 'open' || tab.status === 'billed');
    }).length;
  });

  get currentUserId(): string {
    const token = this.authService.getToken();
    if (!token) return '';
    try {
      const payload = JSON.parse(atob(token.split('.')[1]));
      return payload.userId || payload.sub || '';
    } catch {
      return '';
    }
  }

  get currentUserRole(): string {
    const token = this.authService.getToken();
    if (!token) return '';
    try {
      const payload = JSON.parse(atob(token.split('.')[1]));
      return payload.role || '';
    } catch {
      return '';
    }
  }

  isOwnerOrManager = computed(() => {
    const role = this.currentUserRole;
    return role === 'owner' || role === 'manager';
  });

  getTabForTable(tableId: string): Tab | undefined {
    return this.openTabs().find(t => {
      if (t.tableId === tableId) return true;
      const tableObj = (t as any).table;
      if (tableObj?.id === tableId) return true;
      return false;
    });
  }

  getActiveTabForTable(tableId: string): Table['activeTab'] | undefined {
    const tab = this.getTabForTable(tableId);
    if (tab) {
      return {
        id: tab.id,
        status: tab.status,
        waiterId: tab.waiterId ?? null,
        waiterName: ((tab as any).waiter?.fullName) ?? null,
      };
    }
    return this.tables().find(t => t.id === tableId)?.activeTab ?? undefined;
  }

  isTabLockedByOther(table: Table): boolean {
    const tab = this.getActiveTabForTable(table.id);
    if (!tab) {
      return false;
    }
    return (tab.status === 'open' || tab.status === 'billed') && !!tab.waiterId && tab.waiterId !== this.currentUserId;
  }

  getWaiterName(tableId: string): string | null {
    return this.getActiveTabForTable(tableId)?.waiterName ?? null;
  }

  private static readonly ACTIVE_ORDER_STATUSES = new Set([
    'APPROVED',
    'ASSIGNED_TO_DEPARTMENT',
    'PREPARING',
    'READY_FOR_PICKUP',
    'OUT_FOR_DELIVERY',
  ]);

  /**
   * Tracking code is only surfaced to the waiter who opened the tab, from the
   * moment an order is approved until it is delivered.
   */
  trackingCodeFor(table: Table): string | null {
    const tab = this.getTabForTable(table.id);
    if (!tab) return null;
    if (!tab.waiterId || tab.waiterId !== this.currentUserId) return null;
    if ((tab.status !== 'open' && tab.status !== 'billed') || table.status !== 'occupied') return null;
    const code = (tab as any).trackingCode;
    if (!code) return null;
    const orders: any[] = Array.isArray((tab as any).orders) ? (tab as any).orders : [];
    const inFlight = orders.some((o: any) => {
      if (o.deliveredAt) return false;
      const status = o.orderStatus ?? o.status;
      return TablesComponent.ACTIVE_ORDER_STATUSES.has(status);
    });
    return inFlight ? code : null;
  }

  private pollSub?: Subscription;
  private tabsSub?: Subscription;
  private seenOrderReadyIds = new Set<string>();

  ngOnInit() {
    this.cache.getCached<Table>('tables').subscribe(tables => {
      if (tables.length > 0) {
        this.tables.set(tables);
        this.isDataReady.set(true);
        this.isLoading.set(false);
      }
    });
    this.cache.getCached<Tab>('tabs').pipe(
      catchError(() => of([])),
    ).subscribe(tabs => {
      const open = tabs.filter(t => t.status === 'open' || t.status === 'billed');
      if (open.length > 0) this.openTabs.set(open);
    });

    forkJoin({
      tables: this.offlineData.getTables(),
      tabs: this.offlineData.getActiveTabs(),
    }).subscribe({
      next: (result) => {
        this.tables.set(Array.isArray(result.tables) ? result.tables : []);
        this.openTabs.set(Array.isArray(result.tabs) ? result.tabs : []);
        this.isDataReady.set(true);
        this.isSynced.set(true);
        this.isLoading.set(false);
      },
      error: () => {
        this.isLoading.set(false);
        this.isDataReady.set(true);
      },
    });
    this.loadCurrentUser();
    this.loadBusiness();
    this.loadCurrentShift();
    this.loadNotifications();
    this.pollSub = interval(30000).subscribe(async () => {
      try {
        const tabs = await firstValueFrom(this.offlineData.getActiveTabs());
        this.openTabs.set(Array.isArray(tabs) ? tabs : []);
        const tables = await firstValueFrom(this.offlineData.getTables());
        if (Array.isArray(tables)) this.tables.set(tables);
        this.isSynced.set(true);
      } catch { void 0 }
      this.loadCurrentShift();
      this.loadNotifications();
    });
  }

  ngOnDestroy() {
    this.pollSub?.unsubscribe();
    this.tabsSub?.unsubscribe();
  }

  loadTables() {
    this.offlineData.getTables().subscribe({
      next: (tables) => {
        this.tables.set(tables);
        this.isSynced.set(true);
      },
      error: () => undefined,
    });
  }

  loadOpenTabs() {
    this.tabsSub?.unsubscribe();
    this.tabsSub = this.offlineData.getActiveTabs().subscribe({
      next: (tabs) => {
        this.openTabs.set(Array.isArray(tabs) ? tabs : []);
      },
      error: () => undefined  // poll will retry; errors are non-critical
    });
  }

  loadCurrentUser(): void {
    this.userApi.getMe().subscribe({
      next: (user) => this.currentUser.set(user),
    });
  }

  loadBusiness(): void {
    const cached = localStorage.getItem('businessName');
    if (cached) { this.branchName.set(cached); return; }
    this.businessApi.getBusiness().subscribe({
      next: (biz) => {
        const name = biz?.name || '';
        if (name) {
          this.branchName.set(name);
          localStorage.setItem('businessName', name);
        }
      },
    });
  }

  loadCurrentShift(): void {
    const branchId = localStorage.getItem('branchId') || undefined;
    this.shiftsApi.getCurrent(branchId).pipe(
      // Retry only on network errors (e.g. Render cold-start), so the open
      // shift shows as soon as the backend is reachable instead of waiting
      // for the next 30s poll.
      retryWhen((errors) =>
        errors.pipe(
          tap((err) => { if (!isNetworkError(err)) throw err; }),
          delay(5000),
          take(12),
        ),
      ),
    ).subscribe({
      next: (shift) => this.currentShift.set(shift),
      error: (err) => {
        if (isNetworkError(err)) {
          this.currentShift.set(null);
          return;
        }
        console.error('getCurrent shift failed', err);
        this.shiftsApi.list().subscribe({
          next: (shifts) => {
            const open = (Array.isArray(shifts) ? shifts : []).find(s => s.status === 'open');
            this.currentShift.set(open || null);
          },
          error: (err2) => {
            console.error('list shifts fallback also failed', err2);
            this.currentShift.set(null);
          },
        });
      },
    });
  }

  getStatusColor(status: string): string {
    switch (status) {
      case 'occupied': return '#EF4444';
      case 'available': return '#22C55E';
      case 'reserved': return '#EAB308';
      default: return '#94a3b8';
    }
  }

  getStatusClass(status: string): string {
    return status.toLowerCase();
  }

  showToast(message: string): void {
    this.toastMessage.set(message);
    setTimeout(() => this.toastMessage.set(null), 5000);
  }

  async releaseTable(table: Table, event: Event) {
    event.stopPropagation();
    const result = await Swal.fire({
      icon: 'warning',
      title: 'Release Table?',
      text: `Force-release "${table.label || table.tableNumber}"? Any open tab will be voided and stock restored.`,
      showCancelButton: true,
      confirmButtonText: 'Release',
      cancelButtonText: 'Cancel',
    });
    if (!result.isConfirmed) return;
    try {
      await firstValueFrom(this.tablesApi.releaseTable(table.id));
      this.showToast(`Table "${table.label || table.tableNumber}" released`);
      this.loadTables();
      this.loadOpenTabs();
    } catch (err: any) {
      const msg = err.error?.message || 'Failed to release table';
      Swal.fire({ icon: 'error', title: 'Error', text: msg });
    }
  }

  async onTableClick(table: Table) {
    if (!this.isDataReady()) {
      Swal.fire({ icon: 'info', title: 'Loading', text: 'Please wait…', timer: 1000, showConfirmButton: false });
      return;
    }
    if (table.status === 'inactive') {
      Swal.fire({ icon: 'info', title: 'Out of Service', text: 'This table was merged into another table.', timer: 1800, showConfirmButton: false });
      return;
    }
    const tab = this.getTabForTable(table.id);

    // A table can be occupied by a tab this waiter cannot see (another waiter
    // or a self-service QR tab). The tables API attaches that active tab, so
    // use it instead of treating the table as a broken/orphaned row.
    const activeTab = this.getActiveTabForTable(table.id);
    if (!tab && activeTab) {
      if (activeTab.waiterId && activeTab.waiterId !== this.currentUserId) {
        Swal.fire({
          icon: 'info',
          title: 'Table Unavailable',
          text: `This table is being served by ${activeTab.waiterName || 'another waiter'}.`,
          confirmButtonText: 'OK',
        });
        return;
      }
      await this.router.navigate(['/tabs/detail', activeTab.id]);
      return;
    }

    if (!tab) {
      if (table.status === 'occupied') {
        const result = await Swal.fire({
          icon: 'error',
          title: 'Table Mismatch',
          text: 'This table shows as occupied but no active tab was found.',
          showConfirmButton: true,
          showDenyButton: true,
          confirmButtonText: 'Reset Table',
          denyButtonText: 'Refresh',
        });
        if (result.isConfirmed) {
          try {
            await firstValueFrom(this.tablesApi.updateTableStatus(table.id!, 'available'));
            this.loadTables();
            this.loadOpenTabs();
          } catch (err: any) {
            if (isNetworkError(err)) {
              this.showToast(NETWORK_ERROR_MESSAGE);
              return;
            }
            Swal.fire({
              icon: 'error',
              title: 'Error',
              text: err.error?.message || 'Failed to reset table status',
            });
          }
        } else if (result.isDenied) {
          this.loadTables();
          this.loadOpenTabs();
        }
        return;
      }
      if (!this.hasOpenShift()) {
        Swal.fire({
          icon: 'warning',
          title: 'No Shift Open',
          text: 'No shift is currently open — ask a manager to open one before seating tables.',
        });
        return;
      }
      await this.router.navigate(['/tabs/create', table.id]);
    } else {
      // Pre-flight: verify waiter ownership against backend (source of truth)
      try {
        await firstValueFrom(this.tabsApi.getTab(tab.id));
        await this.router.navigate(['/tabs/detail', tab.id]);
      } catch (err: any) {
        const httpStatus = err.status ?? err.statusCode;
        if (httpStatus === 403) {
          const msg = err.serverMessage || err.error?.message || err.error?.detail || 'This table is being served by another waiter';
          Swal.fire({
            icon: 'warning',
            title: 'Table Unavailable',
            text: msg,
            confirmButtonText: 'OK',
            confirmButtonColor: '#f97316',
            background: '#1A1A1A',
            color: '#fff'
          });
        } else {
          // Non-auth error — still try to navigate; detail component handles its own errors
          await this.router.navigate(['/tabs/detail', tab.id]);
        }
      }
    }
  }

  loadNotifications() {
    this.notificationsApi.list().subscribe({
      next: (notifications) => {
        const list = Array.isArray(notifications) ? notifications : [];
        this.notifications.set(list);

        // Group order_ready notifications by tab_id to avoid notification spam
        const orderReady = list.filter((n: Notification) =>
          !n.isRead && (n.type as any) === 'order_ready' && !this.seenOrderReadyIds.has(n.id)
        );

        if (orderReady.length > 0) {
          // Group by tab_id from notification data
          const byTab = new Map<string, Notification[]>();
          for (const n of orderReady) {
            const tabId = (n.data as any)?.tab_id ?? (n.data as any)?.tabId;
            if (!tabId) continue;
            const arr = byTab.get(tabId) ?? [];
            arr.push(n);
            byTab.set(tabId, arr);
          }

          // Show one toast per table with count
          for (const [tabId, items] of byTab) {
            const first = items[0];
            const tableId = (first.data as any)?.tab_id ?? (first.data as any)?.tabId;
            const trackingCode = (first.data as any)?.tracking_code ?? (first.data as any)?.trackingCode;
            const itemCount = items.length;

            this.seenOrderReadyIds.add(first.id);
            // Mark all as read
            for (const n of items) {
              this.seenOrderReadyIds.add(n.id);
              this.notificationsApi.markRead(n.id).subscribe({ error: () => undefined });
            }

            const table = this.tables().find(t => t.id === tableId);
            const tableLabel = table?.label || table?.tableNumber || 'Table';

            const message = itemCount === 1
              ? `Order ready for pickup at ${tableLabel}.`
              : `${itemCount} orders ready for pickup at ${tableLabel}.`;

            Swal.fire({
              icon: 'success',
              title: 'Order Ready',
              text: trackingCode ? `${message} Code: ${trackingCode}` : message,
              timer: 3000,
              showConfirmButton: false,
              background: '#1e293b',
              color: '#fff'
            });
          }
        }
      },
      error: () => undefined
    });
  }

  openNotifications() {
    this.router.navigate(['/notifications']);
  }

  private async refreshOpenTabs(): Promise<boolean> {
    // Cancel the stale subscribe-based load so it doesn't overwrite our fresh data
    this.tabsSub?.unsubscribe();
    try {
      const tabs = await firstValueFrom(this.tabsApi.getAllTabs({ status: 'open,billed' }));
      this.openTabs.set(Array.isArray(tabs) ? tabs : []);
      return true;
    } catch {
      return false;
    }
  }

  async onSeatTable(table: Table) {
    await this.onTableClick(table);
  }
}
