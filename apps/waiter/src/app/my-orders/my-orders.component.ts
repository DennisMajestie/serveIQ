import { Component, OnInit, OnDestroy, inject, signal, computed, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterModule } from '@angular/router';
import { OrdersApiService, TabsApiService, AuthService, RealtimeSocketService } from '@serveiq/shared/data-access';
import { OrderGroup, OrderGroupItem, Tab } from '@serveiq/shared/models';
import { Socket } from 'socket.io-client';
import Swal from 'sweetalert2';
import { catchError, forkJoin, interval, of, Subscription } from 'rxjs';
import { CurrencyContextService } from '../services/currency-context.service';

type OrderFilter = 'all' | 'pending' | 'preparing' | 'ready';

export const ACTIVE_SESSION_WINDOW_MS = 24 * 60 * 60 * 1000;

export function isCurrentSession(createdAt: string, now = Date.now()): boolean {
  const created = new Date(createdAt).getTime();
  return Number.isFinite(created) && created <= now && now - created <= ACTIVE_SESSION_WINDOW_MS;
}

@Component({
  selector: 'app-my-orders',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule],
  changeDetection: ChangeDetectionStrategy.Eager,
  template: `
    <div class="mesh-gradient min-h-screen font-body text-[#dce1fb]">
      <header class="fixed top-0 w-full z-50 backdrop-blur-[32px] bg-white/10 shadow-[0_4px_30px_rgba(0,0,0,0.1)]">
        <div class="flex items-center justify-between px-5 py-4 max-w-3xl mx-auto">
          <div class="flex items-center gap-3 min-w-0">
            <button class="w-11 h-11 rounded-full bg-white/5 grid place-items-center active:scale-95 transition-transform" (click)="goBack()" aria-label="Back">
              <span class="material-symbols-outlined">arrow_back</span>
            </button>
            <div class="min-w-0">
              <h1 class="font-display text-[20px] font-semibold text-[#4be277] truncate">My Active Orders</h1>
              <p class="text-[11px] text-[#bccbb9] mt-0.5">{{ orders().length }} live · updates automatically</p>
            </div>
          </div>
          <button class="w-11 h-11 rounded-full bg-white/5 grid place-items-center active:scale-95 transition-transform" (click)="loadOrders()" aria-label="Refresh">
            <span class="material-symbols-outlined">refresh</span>
          </button>
        </div>
      </header>

      <main class="pt-28 pb-36 px-5 max-w-3xl mx-auto">
        <section class="grid grid-cols-3 gap-3 mb-5">
          <div class="glass-card rounded-[24px] px-4 py-3 flex items-center gap-3">
            <span class="w-10 h-10 rounded-full bg-[#4be277]/15 text-[#4be277] grid place-items-center shrink-0">
              <span class="material-symbols-outlined text-[20px]">receipt_long</span>
            </span>
            <div class="min-w-0">
              <p class="font-display text-[26px] leading-none font-semibold">{{ orders().length }}</p>
              <p class="text-[9px] text-[#bccbb9] mt-1 uppercase tracking-wide truncate">Active</p>
            </div>
          </div>
          <div class="glass-card rounded-[24px] px-4 py-3 flex items-center gap-3">
            <span class="w-10 h-10 rounded-full bg-[#adc6ff]/15 text-[#adc6ff] grid place-items-center shrink-0">
              <span class="material-symbols-outlined text-[20px]">checklist</span>
            </span>
            <div class="min-w-0">
              <p class="font-display text-[26px] leading-none font-semibold text-[#adc6ff]">{{ readyCount() }}</p>
              <p class="text-[9px] text-[#bccbb9] mt-1 uppercase tracking-wide truncate">Ready</p>
            </div>
          </div>
          <div class="glass-card rounded-[24px] px-4 py-3 flex items-center gap-3">
            <span class="w-10 h-10 rounded-full bg-[#ffb4ab]/15 text-[#ffb4ab] grid place-items-center shrink-0">
              <span class="material-symbols-outlined text-[20px]">schedule</span>
            </span>
            <div class="min-w-0">
              <p class="font-display text-[26px] leading-none font-semibold text-[#ffb4ab]">{{ lateCount() }}</p>
              <p class="text-[9px] text-[#bccbb9] mt-1 uppercase tracking-wide truncate">Attention</p>
            </div>
          </div>
        </section>

        <div class="flex items-center gap-2 mb-5">
          <div class="flex-1 relative">
            <span class="material-symbols-outlined absolute left-4 top-1/2 -translate-y-1/2 text-[#bccbb9] text-[20px]">search</span>
            <input type="search" [(ngModel)]="search" placeholder="Table or tracking code" class="w-full h-12 rounded-full bg-white/5 pl-12 pr-4 text-[13px] text-[#dce1fb] placeholder:text-[#bccbb9]/60 outline-none focus:bg-white/10" />
          </div>
          <span class="flex items-center gap-2 text-[11px] text-[#4be277] shrink-0"><span class="w-2 h-2 rounded-full bg-[#4be277] animate-pulse"></span>Live</span>
        </div>

        <div class="flex gap-2 flex-wrap mb-5">
          @for (tab of filters; track tab) {
            <button class="h-9 px-5 rounded-full text-[12px] font-semibold active:scale-95 transition-transform" [ngClass]="filter() === tab ? 'bg-[#4be277]/20 text-[#4be277]' : 'bg-white/5'" (click)="setFilter(tab)">{{ tabLabel(tab) }}</button>
          }
        </div>

        @if (isLoading()) {
          <div class="skeleton-card mb-4"></div><div class="skeleton-card mb-4"></div>
        } @else if (visibleOrders().length === 0) {
          <div class="glass-card rounded-[28px] py-16 text-center">
            <span class="material-symbols-outlined text-[48px] text-[#bccbb9]/40">receipt_long</span>
            <h3 class="font-display text-[18px] font-semibold mt-3">Nothing here yet</h3>
            <p class="text-[12px] text-[#bccbb9] mt-1">Tables you're serving appear here with their tracking codes until they are completed.</p>
          </div>
        } @else {
          <div class="space-y-4">
            @for (group of visibleOrders(); track group.tabId + group.createdAt) {
              <article class="glass-card rounded-[28px] p-5 shadow-[0_8px_32px_rgba(0,0,0,0.35)]">
                <div class="flex items-start justify-between gap-3">
                  <div class="min-w-0">
                    <p class="font-display text-[19px] font-semibold truncate">{{ group.tabType === 'takeaway' ? 'Takeaway' : 'Table ' + (group.tableNumber || '—') }}</p>
                    <p class="text-[10px] uppercase tracking-[0.1em] text-[#bccbb9] mt-1">{{ formatTime(group.createdAt) }} · {{ group.waiterName || 'Self-service' }}</p>
                  </div>
                  <span class="font-display text-[15px] font-semibold text-[#4be277] shrink-0">{{ currency.formatKobo(group.totalKobo || 0) }}</span>
                </div>

                <div class="mt-4 rounded-[20px] bg-[#4be277]/10 px-4 py-3 flex items-center gap-3">
                  <span class="text-[9px] uppercase tracking-[0.14em] text-[#bccbb9] shrink-0">Track</span>
                  <code class="font-mono text-[15px] text-[#4be277] flex-1 truncate">{{ group.trackingCode || 'Not generated' }}</code>
                  @if (group.trackingCode) {
                    <button class="w-9 h-9 rounded-full bg-white/10 grid place-items-center text-[#4be277] active:scale-95 transition-transform" (click)="copyTracking(group.trackingCode!)" aria-label="Copy tracking code">
                      <span class="material-symbols-outlined text-[18px]">content_copy</span>
                    </button>
                  }
                </div>

                @if (group.customerName || group.departmentName || group.pickupMode) {
                  <div class="flex gap-2 flex-wrap mt-3">
                    @if (group.customerName) { <span class="rounded-full bg-[#adc6ff]/15 text-[#adc6ff] px-3 py-1 text-[10px]">{{ group.customerName }}</span> }
                    @if (group.departmentName) { <span class="rounded-full bg-white/5 px-3 py-1 text-[10px] text-[#bccbb9]">{{ group.departmentName }}</span> }
                    @if (group.tabType === 'takeaway' && group.pickupMode) { <span class="rounded-full bg-white/5 px-3 py-1 text-[10px] text-[#bccbb9]">{{ group.pickupMode }}</span> }
                  </div>
                }

                <div class="mt-4 space-y-2">
                  @for (item of group.items; track item.id) {
                    <div class="flex items-center gap-2 rounded-[16px] bg-white/[0.04] px-3 py-2.5">
                      <span class="font-mono text-[13px] font-bold text-[#4be277]">{{ item.quantity }}x</span>
                      <span class="flex-1 text-[13px]">{{ item.menuItemName }}</span>
                      <span class="rounded-full bg-white/[0.08] px-2.5 py-1 text-[9px] font-bold uppercase tracking-wide text-[#adc6ff]">{{ statusLabel(item) }}</span>
                      @if (item.timerEndsAt) {
                        <span class="font-mono text-[11px] font-bold text-[#4be277]">{{ itemCountdownLabel(item) }}</span>
                      }
                    </div>
                    @if (item.notes) { <p class="text-[11px] italic text-[#bccbb9] pl-3">{{ item.notes }}</p> }
                  }
                  @empty {
                    <div class="rounded-[16px] bg-white/[0.04] px-3 py-3 text-[12px] text-[#bccbb9] flex items-center gap-2">
                      <span class="material-symbols-outlined text-[18px]">restaurant_menu</span>
                      No items placed yet — open the tab to add items.
                    </div>
                  }
                </div>

                @if (effectiveTimerEnds(group); as endsAt) {
                  <div class="mt-4 rounded-[18px] bg-white/[0.04] px-4 py-3">
                    <div class="flex items-center gap-2 text-[11px] text-[#bccbb9]">
                      <span class="material-symbols-outlined text-[16px]">schedule</span>
                      Kitchen timer
                      <strong class="font-mono text-[16px] ml-auto" [ngClass]="getRemainingSeconds(endsAt, now()) <= 120 ? 'text-[#ffb4ab]' : 'text-[#4be277]'">{{ formatCountdown(endsAt, now()) }}</strong>
                    </div>
                    <div class="h-1.5 rounded-full bg-white/10 mt-3 overflow-hidden">
                      <div class="h-full rounded-full bg-[#4be277] transition-all" [style.width.%]="timerProgress(group, now())"></div>
                    </div>
                  </div>
                } @else {
                  <div class="mt-4 rounded-[18px] bg-white/[0.04] px-4 py-3 text-[11px] text-[#bccbb9] flex items-center gap-2">
                    <span class="material-symbols-outlined text-[16px]">schedule</span> Kitchen timer <strong class="ml-auto font-medium">Not started</strong>
                  </div>
                }
                <button class="mt-4 w-full h-11 rounded-full bg-[#4be277]/15 text-[#4be277] text-[12px] font-semibold active:scale-95 transition-transform" (click)="openTab(group.tabId)">
                  Open {{ group.tabType === 'takeaway' ? 'takeaway' : 'table' }} tab
                </button>
              </article>
            }
          </div>
        }
      </main>

      <nav class="fixed bottom-6 left-1/2 -translate-x-1/2 w-[92%] max-w-md rounded-full backdrop-blur-[32px] bg-white/10 shadow-[0_8px_32px_rgba(0,0,0,0.8)] z-50 flex justify-around items-center p-2">
        <a routerLink="/tables" class="flex flex-col items-center justify-center px-5 py-2 rounded-full text-[#bccbb9]/70 active:scale-90 transition-transform">
          <span class="material-symbols-outlined">grid_view</span><span class="text-[11px]">Tables</span>
        </a>
        <a routerLink="/my-orders" class="flex flex-col items-center justify-center px-5 py-2 rounded-full bg-[#4be277]/30 text-[#003915] active:scale-90 transition-transform">
          <span class="material-symbols-outlined">receipt_long</span><span class="text-[11px] font-semibold">Orders</span>
        </a>
        <a routerLink="/tabs/history" class="flex flex-col items-center justify-center px-5 py-2 rounded-full text-[#bccbb9]/70 active:scale-90 transition-transform">
          <span class="material-symbols-outlined">history</span><span class="text-[11px]">History</span>
        </a>
        <a routerLink="/menu" class="flex flex-col items-center justify-center px-5 py-2 rounded-full text-[#bccbb9]/70 active:scale-90 transition-transform">
          <span class="material-symbols-outlined">restaurant_menu</span><span class="text-[11px]">Menu</span>
        </a>
        <a routerLink="/profile" class="flex flex-col items-center justify-center px-5 py-2 rounded-full text-[#bccbb9]/70 active:scale-90 transition-transform">
          <span class="material-symbols-outlined">person</span><span class="text-[11px]">Profile</span>
        </a>
      </nav>
    </div>
  `,
  styles: [`
    :host { display: block; }
    .mesh-gradient {
      background-image:
        radial-gradient(at 0% 0%, rgba(75, 226, 119, 0.15) 0px, transparent 50%),
        radial-gradient(at 100% 0%, rgba(5, 102, 217, 0.15) 0px, transparent 50%),
        radial-gradient(at 50% 100%, rgba(75, 226, 119, 0.1) 0px, transparent 50%);
      background-color: #020617;
    }
    .glass-card { background: rgba(255,255,255,0.05); backdrop-filter: blur(32px); -webkit-backdrop-filter: blur(32px); border: none; }
    .skeleton-card { height: 180px; border-radius: 28px; background: linear-gradient(90deg, rgba(255,255,255,0.03) 25%, rgba(255,255,255,0.07) 50%, rgba(255,255,255,0.03) 75%); background-size: 200% 100%; animation: shimmer 1.5s infinite; }
    @keyframes shimmer { 0% { background-position: 200% 0; } 100% { background-position: -200% 0; } }
    .material-symbols-outlined { font-variation-settings: 'FILL' 0, 'wght' 400, 'GRAD' 0, 'opsz' 24; vertical-align: middle; }
    @media (prefers-reduced-motion: reduce) { .skeleton-card { animation: none; } }
  `]
})
export class MyOrdersComponent implements OnInit, OnDestroy {
  private router = inject(Router);
  private ordersApi = inject(OrdersApiService);
  private tabsApi = inject(TabsApiService);
  private authService = inject(AuthService);
  private socketSvc = inject(RealtimeSocketService);
  readonly currency = inject(CurrencyContextService);

  readonly filters: OrderFilter[] = ['all', 'pending', 'preparing', 'ready'];
  filter = signal<OrderFilter>('all');
  orders = signal<OrderGroup[]>([]);
  isLoading = signal(false);
  now = signal(Date.now());
  search = '';

  readyCount = computed(() =>
    this.orders().reduce((n, g) => n + g.items.filter((i) => i.orderStatus === 'ready_for_pickup' || i.orderStatus === 'out_for_delivery').length, 0),
  );

  lateCount = computed(() =>
    this.orders().filter((group) => {
      const end = this.effectiveTimerEnds(group);
      return !!end && this.getRemainingSeconds(end, this.now()) === 0;
    }).length,
  );

  visibleOrders = computed(() => {
    const term = this.search.trim().toLowerCase();
    const tab = this.filter();
    return this.orders().filter((group) => {
      const statuses = group.items.map((i) => (i.orderStatus || '').toLowerCase());
      const matchesTab =
        tab === 'all' ||
        (tab === 'pending' && statuses.some((s) => s.includes('pending') || s === 'approved')) ||
        (tab === 'preparing' && statuses.some((s) => s === 'preparing' || s === 'assigned_to_department')) ||
        (tab === 'ready' && statuses.some((s) => s === 'ready_for_pickup' || s === 'out_for_delivery'));
      if (!matchesTab) return false;
      if (!term) return true;
      return [group.tableNumber, group.trackingCode, group.customerName, group.waiterName, ...group.items.map((i) => i.menuItemName)]
        .some((value) => (value || '').toLowerCase().includes(term));
    });
  });

  private pollSub: Subscription | null = null;
  private countdownInterval: ReturnType<typeof setInterval> | null = null;
  private socket: Socket | null = null;
  private handlers: Record<string, (payload?: any) => void> = {};
  private branchId = localStorage.getItem('branchId') || '';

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

  ngOnInit() {
    this.loadOrders();
    this.pollSub = interval(15000).subscribe(() => this.loadOrders());
    this.countdownInterval = setInterval(() => this.now.set(Date.now()), 1000);
    this.connectRealtime();
  }

  ngOnDestroy() {
    this.pollSub?.unsubscribe();
    if (this.countdownInterval) clearInterval(this.countdownInterval);
    for (const ev of Object.keys(this.handlers)) this.socket?.off(ev, this.handlers[ev]);
    this.socketSvc.disconnect();
  }

  private async connectRealtime() {
    this.socket = await this.socketSvc.connect(this.authService.getToken() ?? '');
    if (this.branchId) this.socket.emit('subscribe:orders', { branchId: this.branchId });
    this.handlers['order:updated'] = () => this.loadOrders();
    this.handlers['order:status'] = () => this.loadOrders();
    for (const ev of Object.keys(this.handlers)) this.socket.on(ev, this.handlers[ev]);
  }

  loadOrders() {
    this.isLoading.set(true);
    forkJoin({
      orders: this.ordersApi.getActiveOrders({ per_page: 100 }).pipe(catchError(() => of([]))),
      tabs: this.tabsApi.getAllTabs({ status: 'open,billed' }).pipe(catchError(() => of([]))),
    }).subscribe({
      next: ({ orders, tabs }) => {
        const active = (orders || []).filter((group) => isCurrentSession(group.createdAt));
        const withOrders = new Set(active.map((group) => group.tabId));
        const userId = this.currentUserId;
        const seated = (tabs || [])
          .filter((tab) => isCurrentSession(this.sessionDate(tab)))
          .filter((tab) => !withOrders.has(tab.id) && (!userId || tab.waiterId === userId))
          .map((tab) => this.tabToGroup(tab));
        this.orders.set([...active, ...seated]);
        this.isLoading.set(false);
      },
      error: () => this.isLoading.set(false),
    });
  }

  private sessionDate(tab: any): string {
    return tab?.opened_at ?? tab?.openedAt ?? tab?.created_at ?? tab?.createdAt ?? '';
  }

  private tabToGroup(tab: Tab): OrderGroup {
    const table = (tab as any).table;
    const waiter = (tab as any).waiter;
    const openedAt = this.sessionDate(tab) ? new Date(this.sessionDate(tab)) : new Date();
    const orders: any[] = (tab as any).orders ?? tab.orderItems ?? [];
    const items: OrderGroupItem[] = orders.map((order) => ({
      id: order.id,
      menuItemId: order.menuItemId ?? order.menu_item_id ?? '',
      menuItemName: order.menuItemName ?? order.menu_item_name ?? 'Item',
      quantity: Number(order.quantity ?? order.qty ?? 1),
      unitPriceKobo: Number(order.unitPriceKobo ?? order.unit_price_kobo ?? 0),
      subtotalKobo: Number(order.subtotalKobo ?? order.priceKobo ?? order.price_kobo ?? 0),
      notes: order.notes,
      orderStatus: order.orderStatus ?? order.order_status,
      timerEndsAt: order.timerEndsAt ?? order.timer_ends_at ?? undefined,
    }));
    return {
      tabId: tab.id,
      createdAt: (isNaN(openedAt.getTime()) ? new Date() : openedAt).toISOString(),
      tableId: tab.tableId ?? '',
      tableNumber: table?.tableNumber ?? table?.label ?? 'Takeaway',
      waiterId: tab.waiterId ?? '',
      waiterName: waiter?.fullName ?? '',
      totalKobo: (tab as any).totalKobo ?? (tab as any).total_kobo ?? 0,
      tabType: tab.tabType,
      trackingCode: tab.trackingCode,
      customerName: tab.customerName,
      partySize: tab.partySize,
      pickupMode: tab.pickupMode,
      items,
    };
  }

  openTab(tabId: string) {
    this.router.navigate(['/tabs/detail', tabId]);
  }

  setFilter(filter: OrderFilter) {
    this.filter.set(filter);
  }

  tabLabel(tab: OrderFilter): string {
    return tab === 'all' ? 'All' : tab.charAt(0).toUpperCase() + tab.slice(1);
  }

  statusLabel(item: OrderGroupItem): string {
    return (item.orderStatus || 'new').toLowerCase().replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
  }

  itemRemainingSeconds(item: OrderGroupItem): number {
    return this.getRemainingSeconds(item.timerEndsAt, this.now());
  }

  itemCountdownLabel(item: OrderGroupItem): string {
    const s = this.itemRemainingSeconds(item);
    const m = Math.floor(s / 60);
    const sec = s % 60;
    return `${m.toString().padStart(2, '0')}:${sec.toString().padStart(2, '0')}`;
  }

  effectiveTimerEnds(group: OrderGroup): string | undefined {
    if (group.timerEndsAt) return group.timerEndsAt;
    return group.items.find((item) => item.timerEndsAt)?.timerEndsAt;
  }

  getRemainingSeconds(iso?: string, now = Date.now()): number {
    if (!iso) return 0;
    return Math.max(0, Math.floor((new Date(iso).getTime() - now) / 1000));
  }

  formatCountdown(iso?: string, now = Date.now()): string {
    const secs = this.getRemainingSeconds(iso, now);
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  }

  timerProgress(group: OrderGroup, now = Date.now()): number {
    const item = group.items.find((i) => i.timerStartedAt && i.timerEndsAt);
    if (!item?.timerStartedAt || !item.timerEndsAt) return 0;
    const start = new Date(item.timerStartedAt).getTime();
    const end = new Date(item.timerEndsAt).getTime();
    if (end <= start) return 0;
    return Math.min(100, Math.max(0, ((now - start) / (end - start)) * 100));
  }

  formatTime(iso?: string): string {
    if (!iso) return '';
    return new Date(iso).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
  }

  async copyTracking(code: string) {
    try {
      await navigator.clipboard.writeText(code);
      Swal.fire({ toast: true, position: 'top-end', icon: 'success', title: 'Tracking code copied', showConfirmButton: false, timer: 1800, background: '#0b1220', color: '#4be277' });
    } catch {
      Swal.fire({ toast: true, position: 'top-end', icon: 'info', title: code, showConfirmButton: false, timer: 2500, background: '#0b1220', color: '#dce1fb' });
    }
  }

  goBack() {
    this.router.navigate(['/tables']);
  }
}
