import { Injectable, signal, computed } from '@angular/core';
import { joinSameLines, newLineId, platesAvailable, setLineNotes, setRequestPlates } from '@serveiq/shared/models';
import { randomId } from '../shared/guest';

export interface CartItem {
  /** One dish can sit on several lines, each with its own request. */
  lineId: string;
  menuItemId: string;
  category?: string;
  name: string;
  priceKobo: number;
  quantity: number;
  notes?: string;
}

const STORAGE_KEYS = {
  tabId: 'serveiq_tab_id',
  trackingCode: 'serveiq_tracking_code',
  branchId: 'serveiq_branch_id',
  tableId: 'serveiq_table_id',
  orderType: 'serveiq_order_type',
  cartItems: 'serveiq_cart_items',
  pickupMode: 'serveiq_pickup_mode',
  deliveryDetails: 'serveiq_delivery_details',
  deliveryFeeKobo: 'serveiq_delivery_fee_kobo',
  deliveryEnabled: 'serveiq_delivery_enabled',
  orderAttempt: 'serveiq_order_attempt',
};

/** The backend refuses more than this of one dish in a single order. */
export const MAX_ITEM_QUANTITY = 50;

export type OrderType = 'dine_in' | 'takeaway';

export type PickupMode = 'self' | 'dispatch';

export interface DeliveryDetails {
  fullName?: string;
  phone?: string;
  address?: string;
  notes?: string;
}

const ORDER_TYPES: OrderType[] = ['dine_in', 'takeaway'];

interface CurrencyInfo {
  code: string;
  symbol: string;
  locale: string;
  decimals: number;
}

const CURRENCY_METADATA: Record<string, CurrencyInfo> = {
  NGN: { code: 'NGN', symbol: '₦', locale: 'en-NG', decimals: 2 },
  USD: { code: 'USD', symbol: '$', locale: 'en-US', decimals: 2 },
  GBP: { code: 'GBP', symbol: '£', locale: 'en-GB', decimals: 2 },
  EUR: { code: 'EUR', symbol: '€', locale: 'de-DE', decimals: 2 },
  KES: { code: 'KES', symbol: 'KSh', locale: 'en-KE', decimals: 2 },
  GHS: { code: 'GHS', symbol: 'GH₵', locale: 'en-GH', decimals: 2 },
  ZAR: { code: 'ZAR', symbol: 'R', locale: 'en-ZA', decimals: 2 },
};

const DEFAULT_CURRENCY_INFO = CURRENCY_METADATA['NGN'];

const dishKey = (line: { menuItemId: string }) => line.menuItemId;

@Injectable({ providedIn: 'root' })
export class CartService {
  readonly items = signal<CartItem[]>(this.loadCart());
  readonly tabId = signal<string | null>(sessionStorage.getItem(STORAGE_KEYS.tabId));
  readonly trackingCode = signal<string | null>(sessionStorage.getItem(STORAGE_KEYS.trackingCode));
  readonly branchId = signal<string | null>(sessionStorage.getItem(STORAGE_KEYS.branchId));
  readonly tableId = signal<string | null>(sessionStorage.getItem(STORAGE_KEYS.tableId));
  readonly orderType = signal<OrderType | null>(this.loadOrderType());
  /** Self pickup vs home delivery — only meaningful for takeaway orders. */
  readonly pickupMode = signal<PickupMode | null>(
    this.loadPickupMode(),
  );
  readonly deliveryDetails = signal<DeliveryDetails | null>(
    this.loadDeliveryDetails(),
  );
  readonly deliveryEnabled = signal<boolean>(
    sessionStorage.getItem(STORAGE_KEYS.deliveryEnabled) === '1',
  );
  readonly deliveryFeeKobo = signal<number>(
    Number(sessionStorage.getItem(STORAGE_KEYS.deliveryFeeKobo)) || 0,
  );

  /** Business-level pricing settings used for the pre-order review totals. */
  readonly taxRate = signal<number>(7.5);
  readonly serviceChargePercent = signal<number>(10);

  /** Business currency (from the public menu / tab responses). */
  readonly currencyCode = signal<string>('NGN');
  readonly currencyInfo = computed<CurrencyInfo>(
    () => CURRENCY_METADATA[this.currencyCode()] ?? DEFAULT_CURRENCY_INFO,
  );

  readonly itemCount = computed(() => this.items().reduce((sum, i) => sum + i.quantity, 0));
  readonly totalKobo = computed(() => this.items().reduce((sum, i) => sum + i.priceKobo * i.quantity, 0));

  readonly hasTable = computed(() => !!this.tableId());

  addItem(menuItemId: string, name: string, priceKobo: number, category?: string) {
    const current = this.items();
    // A new plate never inherits another plate's request.
    const existing = current.find(i => i.menuItemId === menuItemId && !i.notes);
    if (existing) {
      existing.quantity = Math.min(MAX_ITEM_QUANTITY, existing.quantity + 1);
      this.items.set([...current]);
    } else {
      this.items.set([...current, { lineId: newLineId(), menuItemId, name, priceKobo, quantity: 1, category }]);
    }
    this.saveCart();
  }

  removeItem(lineId: string) {
    this.items.set(this.items().filter(i => i.lineId !== lineId));
    this.saveCart();
  }

  updateQuantity(lineId: string, quantity: number) {
    if (quantity <= 0) {
      this.removeItem(lineId);
      return;
    }
    const current = this.items();
    const item = current.find(i => i.lineId === lineId);
    if (item) {
      item.quantity = Math.min(MAX_ITEM_QUANTITY, quantity);
      this.items.set([...current]);
      this.saveCart();
    }
  }

  setNotes(lineId: string, notes: string) {
    this.setLines(setLineNotes(this.lines(), lineId, notes));
  }

  /** How many plates of this dish a request could cover. */
  maxPlates(lineId: string): number {
    const lines = this.lines();
    const line = lines.find(l => l.lineId === lineId);
    return line ? Math.min(MAX_ITEM_QUANTITY, platesAvailable(lines, line, dishKey)) : 1;
  }

  setPlates(lineId: string, plates: number) {
    this.setLines(setRequestPlates(this.lines(), lineId, plates, dishKey));
  }

  tidyLines() {
    this.setLines(joinSameLines(this.lines(), dishKey, MAX_ITEM_QUANTITY));
  }

  private lines() {
    return this.items().map(({ quantity, ...item }) => ({ ...item, qty: quantity }));
  }

  private setLines(lines: ReturnType<CartService['lines']>) {
    this.items.set(lines.map(({ qty, ...item }) => ({ ...item, quantity: qty })));
    this.saveCart();
  }

  clearCart() {
    this.items.set([]);
    this.saveCart();
    sessionStorage.removeItem(STORAGE_KEYS.orderAttempt);
  }

  /**
   * Key for one checkout. Sending the same cart to the same order again (a
   * retry after a dropped connection, even after a reload) reuses the key, so
   * the backend can tell it is not a second order. Changing the cart, or
   * ordering successfully, starts a new one.
   */
  orderAttemptKey(): string {
    const cart = JSON.stringify([
      this.tabId(),
      this.items().map(i => [i.menuItemId, i.priceKobo, i.quantity, i.notes ?? '']),
    ]);
    try {
      const saved = JSON.parse(sessionStorage.getItem(STORAGE_KEYS.orderAttempt) ?? 'null');
      if (saved?.cart === cart && saved.key) return saved.key;
    } catch {
      // Unreadable: start a new attempt below.
    }
    const key = randomId();
    sessionStorage.setItem(STORAGE_KEYS.orderAttempt, JSON.stringify({ cart, key }));
    return key;
  }

  setSession(tabId: string, trackingCode: string, branchId: string) {
    this.tabId.set(tabId);
    this.trackingCode.set(trackingCode);
    this.branchId.set(branchId);
    sessionStorage.setItem(STORAGE_KEYS.tabId, tabId);
    sessionStorage.setItem(STORAGE_KEYS.trackingCode, trackingCode);
    sessionStorage.setItem(STORAGE_KEYS.branchId, branchId);
  }

  setTableId(tableId: string) {
    this.tableId.set(tableId);
    sessionStorage.setItem(STORAGE_KEYS.tableId, tableId);
    if (!this.orderType()) {
      this.setOrderType('dine_in');
    }
  }

  /** Drop the session's tab (e.g. it was closed/paid) but keep the cart,
   *  branch and surface selections so a fresh tab can be opened. */
  clearTabSession() {
    this.tabId.set(null);
    this.trackingCode.set(null);
    sessionStorage.removeItem(STORAGE_KEYS.tabId);
    sessionStorage.removeItem(STORAGE_KEYS.trackingCode);
  }

  setOrderType(type: OrderType) {
    this.orderType.set(type);
    sessionStorage.setItem(STORAGE_KEYS.orderType, type);
  }

  setPickupMode(mode: PickupMode) {
    this.pickupMode.set(mode);
    sessionStorage.setItem(STORAGE_KEYS.pickupMode, mode);
  }

  setDeliveryDetails(details: DeliveryDetails | null) {
    this.deliveryDetails.set(details);
    if (details) {
      sessionStorage.setItem(STORAGE_KEYS.deliveryDetails, JSON.stringify(details));
    } else {
      sessionStorage.removeItem(STORAGE_KEYS.deliveryDetails);
    }
  }

  setDeliveryConfig(enabled: boolean, feeKobo: number) {
    this.deliveryEnabled.set(!!enabled);
    this.deliveryFeeKobo.set(feeKobo || 0);
    sessionStorage.setItem(STORAGE_KEYS.deliveryEnabled, enabled ? '1' : '0');
    sessionStorage.setItem(STORAGE_KEYS.deliveryFeeKobo, String(feeKobo || 0));
  }

  setPricingSettings(taxRate: number, serviceChargePercent: number) {
    this.taxRate.set(Number.isFinite(taxRate) ? taxRate : 7.5);
    this.serviceChargePercent.set(
      Number.isFinite(serviceChargePercent) ? serviceChargePercent : 10,
    );
  }

  setCurrency(code: string | undefined | null) {
    const normalized = (code || 'NGN').toUpperCase();
    if (CURRENCY_METADATA[normalized]) {
      this.currencyCode.set(normalized);
    }
  }

  formatKobo(kobo: number): string {
    const info = this.currencyInfo();
    // Whole amounts stay short; anything else shows both decimals (577.50).
    const digits = kobo % 100 === 0 ? 0 : info.decimals;
    return `${info.symbol}${(kobo / 100).toLocaleString(info.locale, {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    })}`;
  }

  formatPlain(amount: number): string {
    const info = this.currencyInfo();
    return amount.toLocaleString(info.locale);
  }

  clearSession() {
    this.tabId.set(null);
    this.trackingCode.set(null);
    this.branchId.set(null);
    this.tableId.set(null);
    this.orderType.set(null);
    this.pickupMode.set(null);
    this.deliveryDetails.set(null);
    sessionStorage.removeItem(STORAGE_KEYS.tabId);
    sessionStorage.removeItem(STORAGE_KEYS.trackingCode);
    sessionStorage.removeItem(STORAGE_KEYS.branchId);
    sessionStorage.removeItem(STORAGE_KEYS.tableId);
    sessionStorage.removeItem(STORAGE_KEYS.orderType);
    sessionStorage.removeItem(STORAGE_KEYS.pickupMode);
    sessionStorage.removeItem(STORAGE_KEYS.deliveryDetails);
    this.clearCart();
  }

  private loadPickupMode(): PickupMode | null {
    const raw = sessionStorage.getItem(STORAGE_KEYS.pickupMode);
    return raw === 'dispatch' || raw === 'self' ? raw : null;
  }

  private loadDeliveryDetails(): DeliveryDetails | null {
    try {
      const raw = sessionStorage.getItem(STORAGE_KEYS.deliveryDetails);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  private loadOrderType(): OrderType | null {
    const raw = sessionStorage.getItem(STORAGE_KEYS.orderType);
    return ORDER_TYPES.includes(raw as OrderType) ? (raw as OrderType) : null;
  }

  private loadCart(): CartItem[] {
    try {
      const raw = sessionStorage.getItem(STORAGE_KEYS.cartItems);
      const items: CartItem[] = raw ? JSON.parse(raw) : [];
      return items.map(i => ({ ...i, lineId: i.lineId ?? newLineId() }));
    } catch {
      return [];
    }
  }

  private saveCart() {
    sessionStorage.setItem(STORAGE_KEYS.cartItems, JSON.stringify(this.items()));
  }
}