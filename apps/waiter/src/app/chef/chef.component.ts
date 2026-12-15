import {
  ChangeDetectionStrategy,
  Component,
  OnDestroy,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { A11yModule } from '@angular/cdk/a11y';
import { Router } from '@angular/router';
import { Subscription, catchError, forkJoin, interval, map, of } from 'rxjs';
import {
  AuthService,
  BranchesApiService,
  MenuApiService,
  OrdersApiService,
  RealtimeSocketService,
} from '@serveiq/shared/data-access';
import {
  ChefHistoryEntry,
  KitchenCrewMember,
  OrderGroup,
  OrderGroupItem,
} from '@serveiq/shared/models';
import type { Socket } from 'socket.io-client';
import { PhoneAlertsCardComponent } from '../phone-alerts/phone-alerts-card.component';
import { MyScoreCardComponent } from '../my-score/my-score-card.component';
import { KitchenSoundService } from './kitchen-sound.service';

export type Stage = 'new' | 'cooking' | 'ready';

interface Ticket {
  key: string;
  group: OrderGroup;
  items: OrderGroupItem[];
}

interface Place {
  tabType?: string;
  pickupMode?: string;
  tableNumber?: string;
  customerName?: string;
  trackingCode?: string;
}

const UNDO_MS = 5000;
const REMIND_MS = 60_000;
const HURRY_SECONDS = 60;
const MINUTES = [5, 10, 15, 20, 30, 60];

@Component({
  selector: 'app-chef',
  imports: [NgTemplateOutlet, A11yModule, PhoneAlertsCardComponent, MyScoreCardComponent],
  providers: [KitchenSoundService],
  templateUrl: './chef.component.html',
  styleUrls: ['./chef.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(document:pointerdown)': 'sound.unlock()',
    '(document:keydown.escape)': 'closeSheets()',
    '(document:visibilitychange)': 'onVisibility()',
    '(window:pagehide)': 'flushDone()',
  },
})
export class ChefComponent implements OnInit, OnDestroy {
  private router = inject(Router);
  private ordersApi = inject(OrdersApiService);
  private authService = inject(AuthService);
  private branchesApi = inject(BranchesApiService);
  private menuApi = inject(MenuApiService);
  private socketSvc = inject(RealtimeSocketService);
  readonly sound = inject(KitchenSoundService);

  readonly stages = [
    { id: 'new', icon: 'notifications_active', label: 'New' },
    { id: 'cooking', icon: 'skillet', label: 'Cooking' },
    { id: 'ready', icon: 'check_circle', label: 'Ready' },
  ] as const;

  stage = signal<Stage>('new');
  preparingOrders = signal<OrderGroup[]>([]);
  readyOrders = signal<OrderGroup[]>([]);
  loaded = signal(false);
  offline = signal(false);
  businessName = signal(localStorage.getItem('businessName') || 'ServeIQ');
  activeChef = signal(localStorage.getItem('userName') || '');
  activeChefId = signal('');
  kitchenCrew = signal<KitchenCrewMember[]>([]);
  /** null until the server has answered, so "off" is never claimed by mistake. */
  isKdsEnabled = signal<boolean | null>(null);
  selectedStation = signal('All');

  /** Dish photo by menu item id; '' when the dish has none. */
  photos = signal<Record<string, string>>({});
  /** Dishes with a request on the way. */
  busy = signal<ReadonlySet<string>>(new Set());
  /** Dishes marked done whose undo window is still open. */
  finishing = signal<ReadonlySet<string>>(new Set());
  picking = signal<OrderGroupItem[] | null>(null);
  menuOpen = signal(false);
  history = signal<ChefHistoryEntry[] | null>(null);
  historyFailed = signal(false);
  problem = signal('');

  private now = signal(Date.now());

  stations = computed(() => {
    const names = new Set(this.preparingOrders().map(stationOf));
    // Keep the chosen one on screen when it has no food, so it can be unset.
    if (this.selectedStation() !== 'All') names.add(this.selectedStation());
    return [...names].sort();
  });

  private stationOrders = computed(() => {
    const station = this.selectedStation();
    return this.preparingOrders().filter((o) => station === 'All' || stationOf(o) === station);
  });

  tickets = computed<Record<Stage, Ticket[]>>(() => {
    const waiting = toTickets(this.stationOrders(), (i) => this.canStart(i));
    const cooking = toTickets(this.stationOrders(), (i) => !this.canStart(i));
    const oldest = (t: Ticket) => Math.min(...t.items.map((i) => time(i.createdAt)));
    const soonest = (t: Ticket) => Math.min(...t.items.map((i) => time(i.timerEndsAt)));
    return {
      new: waiting.sort((a, b) => order(oldest(a), oldest(b))),
      cooking: cooking.sort((a, b) => order(soonest(a), soonest(b))),
      ready: toTickets(this.readyOrders(), () => true),
    };
  });

  counts = computed<Record<Stage, number>>(() => {
    const count = (stage: Stage) =>
      this.tickets()[stage].reduce((n, t) => n + t.items.length, 0);
    return { new: count('new'), cooking: count('cooking'), ready: count('ready') };
  });

  anyLate = computed(() =>
    this.tickets().cooking.some((t) => t.items.some((i) => this.isHurry(i))),
  );

  /** The six clocks, with the time set for this dish swapped in when it has one. */
  suggestedMinutes = computed(() => {
    const seconds = Math.max(
      0,
      ...(this.picking() ?? []).map((i) => i.estimatedPreparationTimeSeconds ?? 0),
    );
    return seconds ? Math.min(120, Math.ceil(seconds / 60)) : 0;
  });

  minuteChoices = computed(() => {
    const wanted = this.suggestedMinutes();
    if (!wanted || MINUTES.includes(wanted)) return MINUTES;
    const nearest = MINUTES.reduce((a, b) =>
      Math.abs(b - wanted) < Math.abs(a - wanted) ? b : a,
    );
    return MINUTES.map((m) => (m === nearest ? wanted : m)).sort((a, b) => a - b);
  });

  private branchId = localStorage.getItem('branchId') || '';
  private subs = new Subscription();
  private socket: Socket | null = null;
  private destroyed = false;
  private handlers: Record<string, (payload?: any) => void> = {};
  private known: Set<string> | null = null;
  private hurried = new Set<string>();
  private askedPhotos = new Set<string>();
  private undoTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private problemTimer?: ReturnType<typeof setTimeout>;
  private lastReminder = Date.now();
  private lastHurry = 0;
  private wakeLock: WakeLockSentinel | null = null;

  ngOnInit() {
    this.loadActiveChef();
    this.loadFeatureFlag();
    this.loadAll();
    this.subs.add(interval(15_000).subscribe(() => this.loadAll()));
    this.subs.add(interval(1000).subscribe(() => this.tick()));
    this.connectRealtime();
    this.keepScreenOn();
  }

  ngOnDestroy() {
    this.destroyed = true;
    this.wakeLock?.release().catch(() => undefined);
    this.flushDone();
    this.subs.unsubscribe();
    clearTimeout(this.problemTimer);
    for (const ev of Object.keys(this.handlers)) this.socket?.off(ev, this.handlers[ev]);
    this.socketSvc.disconnect();
    this.sound.close();
  }

  /** A sleeping screen cannot ring. Low battery may refuse this, which is fine. */
  private async keepScreenOn() {
    try {
      const lock = await navigator.wakeLock?.request('screen');
      if (this.destroyed) await lock?.release();
      else this.wakeLock = lock ?? null;
    } catch {
      this.wakeLock = null;
    }
  }

  // ===== Loading =====

  private loadActiveChef() {
    this.authService.getMe().subscribe({
      next: (me) => {
        this.activeChef.set(me.fullName || me.email || this.activeChef());
        this.activeChefId.set(me.id || '');
      },
      error: () => null,
    });
  }

  private loadFeatureFlag() {
    if (!this.branchId) return;
    this.branchesApi.getFeatureFlags(this.branchId).subscribe({
      next: (flags) =>
        this.isKdsEnabled.set(!!(flags?.['kds_enabled'] || flags?.['kdsEnabled'])),
      error: () => null,
    });
  }

  private async connectRealtime() {
    const socket = await this.socketSvc.connect(this.authService.getToken() ?? '');
    if (this.destroyed) return;
    this.socket = socket;
    const join = () => {
      if (this.branchId) socket.emit('subscribe:orders', { branchId: this.branchId });
    };
    join();
    const refresh = () => this.loadAll();
    this.handlers = {
      // The server forgets the room when the network drops.
      connect: () => {
        join();
        refresh();
      },
      'order:created': refresh,
      'order:updated': refresh,
      'order:status': refresh,
    };
    for (const ev of Object.keys(this.handlers)) socket.on(ev, this.handlers[ev]);
  }

  loadAll() {
    this.ordersApi.getPreparing().subscribe({
      next: (orders) => {
        this.offline.set(false);
        this.loaded.set(true);
        this.preparingOrders.set(orders || []);
        this.announceNew(orders || []);
        this.loadPhotos(orders || []);
      },
      error: () => this.offline.set(true),
    });
    this.ordersApi.getReadyForPickup().subscribe({
      next: (orders) => {
        this.readyOrders.set(orders || []);
        this.loadPhotos(orders || []);
      },
      error: () => this.offline.set(true),
    });
    this.ordersApi.getKitchenCrew().subscribe({
      next: (crew) => this.kitchenCrew.set(crew || []),
      error: () => null,
    });
  }

  private loadPhotos(orders: OrderGroup[]) {
    for (const { menuItemId: id } of orders.flatMap((o) => o.items)) {
      if (!id || this.askedPhotos.has(id)) continue;
      this.askedPhotos.add(id);
      this.menuApi.getMenuItem(id).subscribe({
        next: (dish) => this.setPhoto(id, dish?.imageUrl || ''),
        // Ask again on the next refresh.
        error: () => this.askedPhotos.delete(id),
      });
    }
  }

  setPhoto(id: string, url: string) {
    this.photos.update((all) => ({ ...all, [id]: url }));
  }

  // ===== Sound =====

  private tick() {
    this.now.set(Date.now());
    const late = this.tickets()
      .cooking.flatMap((t) => t.items)
      .filter((i) => this.isHurry(i) && !this.finishing().has(i.id) && !this.hurried.has(i.id));
    // Past its time, a dish keeps asking until someone taps Done.
    const over = this.tickets().cooking.some((t) =>
      t.items.some((i) => this.isOver(i) && !this.finishing().has(i.id)),
    );
    if (late.length || (over && Date.now() - this.lastHurry >= REMIND_MS)) {
      late.forEach((i) => this.hurried.add(i.id));
      this.lastHurry = Date.now();
      this.sound.hurry();
    }
    if (this.counts().new && Date.now() - this.lastReminder >= REMIND_MS) {
      this.lastReminder = Date.now();
      this.sound.newOrder();
    }
  }

  private announceNew(orders: OrderGroup[]) {
    const known = this.known;
    this.known = new Set(orders.flatMap((o) => o.items.map((i) => i.id)));
    if (!known) return;
    const fresh = toTickets(orders, (i) => !known.has(i.id));
    if (!fresh.length) return;
    this.lastReminder = Date.now();
    this.sound.newOrder();
    fresh.forEach((t) => this.sound.say('New order. ' + this.describe(t)));
  }

  readAloud(ticket: Ticket) {
    this.sound.say(this.describe(ticket), true);
  }

  private describe({ group, items }: Ticket): string {
    const dishes = items.map((i) =>
      [`${i.quantity} ${i.menuItemName}`, ...this.extras(i), i.notes].filter(Boolean).join(', '),
    );
    return [`${this.placeWord(group)} ${this.placeName(group)}`, ...dishes].join('. ');
  }

  // ===== Actions =====

  canStart(item: OrderGroupItem): boolean {
    return item.orderStatus === 'assigned_to_department';
  }

  pickTime(items: OrderGroupItem[]) {
    const free = items.filter((i) => this.canStart(i) && !this.busy().has(i.id));
    if (free.length) this.picking.set(free);
  }

  start(minutes: number) {
    const items = this.picking() ?? [];
    this.picking.set(null);
    if (!items.length) return;
    this.setBusy(items, true);
    forkJoin(
      items.map((item) =>
        this.ordersApi
          .acceptOrder(item.id, { estimatedPreparationTimeSeconds: minutes * 60 })
          .pipe(
            map(() => true),
            catchError(() => of(false)),
          ),
      ),
    ).subscribe((results) => {
      this.setBusy(items, false);
      if (results.includes(false)) this.showProblem('Not started. Try again.');
      this.loadAll();
    });
  }

  /** Marks a dish done. Nothing is sent until the undo window closes. */
  done(item: OrderGroupItem) {
    if (this.undoTimers.has(item.id) || this.busy().has(item.id)) return;
    this.undoTimers.set(
      item.id,
      setTimeout(() => this.sendDone(item.id), UNDO_MS),
    );
    this.finishing.update((ids) => new Set(ids).add(item.id));
  }

  undo(item: OrderGroupItem) {
    clearTimeout(this.undoTimers.get(item.id));
    this.clearFinishing(item.id);
  }

  onVisibility() {
    if (document.visibilityState === 'hidden') {
      this.flushDone();
      return;
    }
    this.loadAll();
    // The browser lets the screen sleep again each time the app is hidden.
    this.keepScreenOn();
  }

  /** Leaving the screen must not lose a dish that was marked done. */
  flushDone() {
    for (const id of [...this.undoTimers.keys()]) this.sendDone(id);
  }

  private sendDone(id: string) {
    clearTimeout(this.undoTimers.get(id));
    this.undoTimers.delete(id);
    this.setBusy([{ id }], true);
    const settle = () => {
      this.clearFinishing(id);
      this.setBusy([{ id }], false);
      if (!this.destroyed) this.loadAll();
    };
    this.ordersApi.bumpOrder(id).subscribe({
      next: () => {
        // Drop it now rather than flash the Done button until the reload lands.
        this.preparingOrders.update((orders) =>
          orders.map((o) => ({ ...o, items: o.items.filter((i) => i.id !== id) })),
        );
        settle();
      },
      error: (err) => {
        // 400: it already left the kitchen, for example served by the waiter.
        if (err?.statusCode !== 400) this.showProblem('Not sent. Try again.');
        settle();
      },
    });
  }

  private clearFinishing(id: string) {
    this.undoTimers.delete(id);
    this.finishing.update((ids) => without(ids, [id]));
  }

  private setBusy(items: { id: string }[], on: boolean) {
    const ids = items.map((i) => i.id);
    this.busy.update((now) => (on ? new Set([...now, ...ids]) : without(now, ids)));
  }

  private showProblem(text: string) {
    if (this.destroyed) return;
    clearTimeout(this.problemTimer);
    this.problem.set(text);
    this.problemTimer = setTimeout(() => this.problem.set(''), 6000);
  }

  // ===== Menu sheet =====

  closeSheets() {
    this.picking.set(null);
    this.menuOpen.set(false);
  }

  openMenu() {
    this.menuOpen.set(true);
    this.historyFailed.set(false);
    this.ordersApi.getChefHistory({ per_page: 100 }).subscribe({
      next: (items) => this.history.set(items || []),
      error: () => this.historyFailed.set(true),
    });
  }

  logout() {
    this.flushDone();
    this.authService.logout();
    this.router.navigate(['/login']);
  }

  // ===== Display =====

  placeIcon(o: Place): string {
    if (o.pickupMode === 'dispatch') return 'two_wheeler';
    return isTable(o) ? 'table_restaurant' : 'shopping_bag';
  }

  placeWord(o: Place): string {
    if (o.pickupMode === 'dispatch') return 'Delivery';
    return isTable(o) ? 'Table' : 'Takeaway';
  }

  placeName(o: Place): string {
    if (isTable(o)) return o.tableNumber || '';
    return o.customerName || o.trackingCode?.slice(-4) || '';
  }

  extras(item: OrderGroupItem): string[] {
    const list: { name?: string; qty?: number }[] = Array.isArray(item.modifiers)
      ? item.modifiers
      : [];
    return list
      .filter((m) => m?.name)
      .map((m) => ((m.qty ?? 1) > 1 ? `${m.qty} ${m.name}` : `${m.name}`));
  }

  hasTimer(item: OrderGroupItem): boolean {
    return Number.isFinite(time(item.timerEndsAt));
  }

  remaining(item: OrderGroupItem): number {
    const end = time(item.timerEndsAt);
    return Number.isFinite(end) ? Math.max(0, Math.ceil((end - this.now()) / 1000)) : 0;
  }

  /** How much of the cooking time is left, as a percentage for the ring. */
  remainingPercent(item: OrderGroupItem): number {
    if (this.isOver(item)) return 100;
    const total = (time(item.timerEndsAt) - time(item.timerStartedAt)) / 1000;
    if (!Number.isFinite(total) || total <= 0) return 100;
    return Math.min(100, (this.remaining(item) / total) * 100);
  }

  isHurry(item: OrderGroupItem): boolean {
    return this.hasTimer(item) && this.remaining(item) <= HURRY_SECONDS;
  }

  isOver(item: OrderGroupItem): boolean {
    return this.hasTimer(item) && this.remaining(item) === 0;
  }

  /** Counts down, then up with a plus once the time has passed. */
  clock(item: OrderGroupItem): string {
    const over = this.isOver(item);
    const seconds = over
      ? Math.floor((this.now() - time(item.timerEndsAt)) / 1000)
      : this.remaining(item);
    return `${over ? '+' : ''}${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  }

  formatTime(iso?: string): string {
    if (!iso) return '';
    return new Date(iso).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
  }
}

function stationOf(group: OrderGroup): string {
  return group.departmentName?.trim() || 'Unassigned';
}

function isTable(o: Place): boolean {
  // The server sends the word "Takeaway" as the table number when there is no table.
  return o.tabType !== 'takeaway' && !!o.tableNumber && o.tableNumber !== 'Takeaway';
}

/** Missing dates sort last. */
function time(iso?: string | null): number {
  const ms = iso ? new Date(iso).getTime() : NaN;
  return Number.isFinite(ms) ? ms : Infinity;
}

function order(a: number, b: number): number {
  return a === b ? 0 : a - b;
}

function toTickets(orders: OrderGroup[], keep: (i: OrderGroupItem) => boolean): Ticket[] {
  return orders
    .map((group) => ({ key: group.tabId, group, items: group.items.filter(keep) }))
    .filter((t) => t.items.length);
}

function without(ids: ReadonlySet<string>, gone: string[]): ReadonlySet<string> {
  return new Set([...ids].filter((id) => !gone.includes(id)));
}
