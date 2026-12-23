import { Component, OnInit, inject, signal, computed, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, ActivatedRoute } from '@angular/router';
import { MenuApiService, TablesApiService, TabsApiService, ENVIRONMENT_CONFIG, OfflineCacheService, BranchesApiService, DepartmentsApiService } from '@serveiq/shared/data-access';
import { MenuItem, Table, Tab, resolveImageUrl, normalizeCategory, groupCategoryNames, DishLine, joinSameLines, newLineId, platesAvailable, requestChoices, setLineNotes, setRequestPlates } from '@serveiq/shared/models';
import { SpecialRequestComponent } from '@serveiq/shared/ui';
import { CurrencyContextService } from '../services/currency-context.service';
import { OfflineDataService } from '../services/offline-data.service';
import Swal from 'sweetalert2';

interface Portion { id: string; name: string; price: number; }

interface LocalMenuItem {
  id: string;
  name: string;
  category: string;
  image: string;
  price: number;
  isAvailable: boolean;
  unavailableReason: 'out' | 'paused' | null;
  portions?: Portion[];
  defaultPortionId?: string;
  prepType?: string;
  prepTimeSeconds?: number;
}

interface CartItem extends LocalMenuItem, DishLine {
  selectedPortionId?: string;
  portionName?: string;
  portionPrice?: number;
}

@Component({
  selector: 'app-menu',
  standalone: true,
  imports: [CommonModule, FormsModule, SpecialRequestComponent],
  templateUrl: './menu.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrls: ['./menu.component.scss']
})
export class MenuComponent implements OnInit {
  businessName = localStorage.getItem('businessName') || 'ServeIQ';
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly menuApi = inject(MenuApiService);
  private readonly tabsApi = inject(TabsApiService);
  private readonly tablesApi = inject(TablesApiService);
  private readonly env = inject(ENVIRONMENT_CONFIG);
  private readonly currency = inject(CurrencyContextService);
  private readonly offlineData = inject(OfflineDataService);
  private readonly cache = inject(OfflineCacheService);
  private readonly branchesApi = inject(BranchesApiService);
  private readonly departmentsApi = inject(DepartmentsApiService);

  currencySymbol = computed(() => this.currency.getSymbol());
  formatAmount = (amount: number) => this.currency.formatAmount(amount);

  selectedCategory = 'All';
  categories = signal<string[]>(['All']);
  tableId: string | null = null;
  tabId: string | null = null;
  tableNumber: string | null = null;
  isVipTable = signal(false);
  isLoading = signal(true);

  /** KDS-direct flow: when the branch enables KDS, this menu shows a station
   *  picker on punch so orders skip the supervisor straight to the kitchen. */
  isKdsEnabled = signal(false);
  departments = signal<{ id: string; name: string }[]>([]);
  selectedDepartmentId = signal('');

  /** VIP price multiplier = 1 + vipSurchargePercent/100, applied only on VIP tables. */
  vipMultiplier = computed(() =>
    this.isVipTable() ? 1 + (this.currency.vipSurchargePercent() || 0) / 100 : 1,
  );

  menuItems: LocalMenuItem[] = [];
  selectedItems: CartItem[] = [];
  selectedPortions: Map<string, string> = new Map();
  showReview = signal(false);

  ngOnInit() {
    this.route.queryParamMap.subscribe(params => {
      this.tableId = params.get('tableId');
      this.tabId = params.get('tabId');
      if (this.tabId) {
        this.loadTabInfo(this.tabId);
      }
    });

    this.cache.getCached<any>('menu').subscribe(cached => {
      if (cached.length > 0) {
        this.processMenuItems(cached);
      }
    });
    this.offlineData.getMenu().subscribe({
      next: (items: any) => this.processMenuItems(items),
      error: () => this.isLoading.set(false),
    });

    this.loadKdsFlow();
  }

  /** Load the branch KDS flag + departments so the punch-time station picker
   *  can appear. Mirrors the supervisor screen's department source. */
  private loadKdsFlow() {
    const branchId = localStorage.getItem('branchId') || '';
    if (!branchId) return;
    this.branchesApi.getFeatureFlags(branchId).subscribe({
      next: (flags) => {
        const on = !!(flags?.['kds_enabled'] || flags?.['kdsEnabled']);
        this.isKdsEnabled.set(on);
        if (on) this.loadDepartments(branchId);
      },
      error: () => this.isKdsEnabled.set(false),
    });
  }

  private loadDepartments(branchId: string) {
    this.departmentsApi.getAll(false, branchId).subscribe({
      next: (depts) => {
        this.departments.set((depts || []).map((d: any) => ({ id: d.id, name: d.name })));
      },
      error: () => this.departments.set([]),
    });
  }

  /** Format a prep time in seconds as e.g. "15 min" (or "45 sec" under a minute). */
  formatPrepTime(seconds: number | null | undefined): string {
    if (!seconds || seconds <= 0) return '';
    if (seconds < 60) return `${Math.round(seconds)} sec`;
    return `${Math.round(seconds / 60)} min`;
  }

  private processMenuItems(items: any[]): void {
    if (!Array.isArray(items)) { this.isLoading.set(false); return; }
    this.menuItems = items.map(i => {
      const isManuallyAvailable = (i.isAvailable ?? i.is_available ?? i.available ?? true) !== false;
      const trackStock = i.trackStock ?? i.track_stock ?? false;
      const stock = parseFloat(i.quantityInStock ?? i.quantity_in_stock ?? '0');
      const outOfStock = trackStock && stock <= 0;
      const unavailableReason = outOfStock
        ? 'out'
        : !isManuallyAvailable
          ? 'paused'
          : null;
      return {
        id: i.id,
        name: i.name,
        category: i.category,
        image: resolveImageUrl(i.imageUrl, this.env.apiUrl),
        price: (i.priceKobo ?? i.price_kobo ?? 0) / 100,
        isAvailable: !unavailableReason,
        unavailableReason,
        prepType: i.prepType ?? i.prep_type ?? 'cook',
        prepTimeSeconds: i.prepTimeSeconds ?? i.prep_time_seconds ?? null,
      };
    });
    const cats = ['All', ...groupCategoryNames(items.map(i => i.category))];
    this.categories.set(cats);
    this.selectedCategory = cats[0] ?? 'All';
    this.isLoading.set(false);
  }

  loadTabInfo(tabId: string) {
    this.tabsApi.getTab(tabId).subscribe({
      next: (tab: Tab) => {
        if (tab.tableId) {
          this.tablesApi.getTable(tab.tableId).subscribe({
            next: (table: Table) => {
              this.tableNumber = table.tableNumber;
              this.isVipTable.set(!!table.isVip);
            }
          });
        }
      }
    });
  }

  get filteredItems(): LocalMenuItem[] {
    return this.selectedCategory === 'All'
      ? this.menuItems
      : this.menuItems.filter(i => normalizeCategory(i.category) === normalizeCategory(this.selectedCategory));
  }

  get selectionTotal(): number {
    if (!Array.isArray(this.selectedItems)) return 0;
    return this.selectedItems.reduce((sum, item) => {
      const price = this.vipMultiplier() * (item.portionPrice ?? item.price);
      return sum + (price * item.qty);
    }, 0);
  }

  getItemQty(itemId: string): number {
    return this.selectedItems.reduce((sum, i) => (i.id === itemId ? sum + i.qty : sum), 0);
  }

  getSelectedPortion(itemId: string): string {
    return this.selectedPortions.get(itemId) ?? '';
  }

  setSelectedPortion(itemId: string, portionId: string) {
    this.selectedPortions.set(itemId, portionId);
  }

  getPortionPrice(item: LocalMenuItem, portionId: string): number {
    return item.portions?.find(p => p.id === portionId)?.price ?? item.price;
  }

  getDisplayPrice(item: LocalMenuItem): number {
    const pid = this.getSelectedPortion(item.id);
    const base = pid ? this.getPortionPrice(item, pid) : item.price;
    return base * this.vipMultiplier();
  }

  addToSelection(item: LocalMenuItem) {
    const pid = item.portions ? this.getSelectedPortion(item.id) : undefined;
    const portion = item.portions?.find(p => p.id === pid);
    const key = item.id + (pid ? `-${pid}` : '');
    // A new plate never inherits another plate's "no onions".
    const existing = this.selectedItems.find(i => this.dishKey(i) === key && !i.notes);
    if (existing) {
      existing.qty++;
    } else {
      this.selectedItems.push({ ...item, lineId: newLineId(), qty: 1, selectedPortionId: pid, portionName: portion?.name, portionPrice: portion?.price });
    }
  }

  removeFromSelection(itemId: string, portionId?: string) {
    const key = itemId + (portionId ? `-${portionId}` : '');
    const plain = this.selectedItems.findIndex(i => this.dishKey(i) === key && !i.notes);
    const idx = plain !== -1 ? plain : this.selectedItems.findIndex(i => this.dishKey(i) === key);
    if (idx !== -1) {
      this.selectedItems[idx].qty--;
      if (this.selectedItems[idx].qty <= 0) this.selectedItems.splice(idx, 1);
    }
  }

  private readonly dishKey = (line: CartItem) =>
    line.id + (line.selectedPortionId ? `-${line.selectedPortionId}` : '');

  requestChoices(item: CartItem) {
    return requestChoices(item.category, true);
  }

  setNotes(item: CartItem, notes: string) {
    this.selectedItems = setLineNotes(this.selectedItems, item.lineId, notes);
  }

  maxPlates(item: CartItem): number {
    return platesAvailable(this.selectedItems, item, this.dishKey);
  }

  setPlates(item: CartItem, plates: number) {
    this.selectedItems = setRequestPlates(this.selectedItems, item.lineId, plates, this.dishKey);
  }

  tidyLines() {
    this.selectedItems = joinSameLines(this.selectedItems, this.dishKey);
  }

  selectCategory(category: string) {
    this.selectedCategory = category;
  }

  confirmSelection() {
    if (this.selectedItems.length === 0) {
      this.goToTables();
      return;
    }
    this.showReview.set(true);
  }

  sendOrder() {
    if (this.isKdsEnabled() && this.hasCookItems() && !this.selectedDepartmentId()) {
      Swal.fire({
        icon: 'warning',
        title: 'Select a Station',
        text: 'Choose the kitchen department for this order before sending.',
      });
      return;
    }
    this.showReview.set(false);
    this.tidyLines();
    const targetId = this.tabId || this.tableId;
    if (targetId) {
      const items = this.selectedItems.map(i => ({
        ...i,
        ...(this.isKdsEnabled() ? {
          department: this.selectedDepartmentId() || undefined,
          estimated_preparation_time_seconds: i.prepTimeSeconds || undefined,
        } : {}),
      }));
      this.router.navigate(['/tabs/detail', targetId], { state: { selectedItems: items } });
    } else {
      this.router.navigate(['/tables']);
    }
  }

  /** Whether any selected item is a cook item needing a station in KDS mode. */
  hasCookItems(): boolean {
    return this.selectedItems.some(i => (i.prepType ?? 'cook') !== 'instant');
  }

  getLineTotal(item: CartItem): number {
    const price = this.vipMultiplier() * (item.portionPrice ?? item.price);
    return price * item.qty;
  }

  goToTables() { this.router.navigate(['/tables']); }
  goToHistory() { this.router.navigate(['/tabs/history']); }
  goToProfile() { this.router.navigate(['/profile']); }
  openNotifications() {
    this.router.navigate(['/notifications']);
  }
}
