import { Injectable, inject } from '@angular/core';
import { HttpBackend, HttpClient } from '@angular/common/http';
import { Observable, map } from 'rxjs';
import { snakeToCamel } from '@serveiq/shared/models';
import { ENVIRONMENT_CONFIG, PaidReceipt } from '@serveiq/shared/data-access';
import { guestSessionId } from '../shared/guest';

export interface OpenTabResponse {
  id: string;
  tableId: string;
  status: string;
  customerName: string;
  partySize: number;
  tabType: string;
  trackingCode: string;
  trackingGeneratedAt: string;
  openedAt: string;
  totalKobo: number;
  orders: any[];
}

export interface PlaceOrderResponse {
  tabId: string;
  trackingCode: string;
  orders: { id: string; menuItemId: string; quantity: number; subtotalKobo: number; orderStatus: string }[];
}

/** What is owed, who is paying, and the ways to pay. */
export interface CheckoutState {
  amountKobo: number;
  currency: string;
  paid: boolean;
  ready: boolean;
  /** The guest asked to pay a person, and nobody has confirmed it yet. */
  requested: 'cash' | 'card' | null;
  methods: { online: { id: string; label: string }[]; card: boolean; cash: boolean };
  /** Someone is on a payment page now. The address is only sent to their phone. */
  live: {
    providerLabel: string;
    payerName: string | null;
    mine: boolean;
    checkoutUrl: string | null;
    expiresAt: string;
  } | null;
  /** How this phone's latest try ended. */
  myLast: { status: string; amountKobo: number; at: string } | null;
}

export interface DeliveryAddressDetails {
  full_name?: string;
  phone?: string;
  address?: string;
  notes?: string;
}

export interface TabDeliveryInfo {
  id: string;
  status: string;
  feeKobo?: number;
  riderName?: string | null;
  riderPhone?: string | null;
  acceptedAt?: string | null;
  deliveredAt?: string | null;
}

export interface DiscountAward {
  eligible: boolean;
  percent: number;
  amountKobo: number;
  minOrderKobo: number;
  remainingKobo: number;
}

export interface TabStatusResponse {
  id: string;
  tableId: string;
  status: string;
  customerName: string;
  partySize: number;
  tabType: string;
  pickupMode?: string;
  deliveryFeeKobo?: number;
  deliveryDetails?: DeliveryAddressDetails | null;
  delivery?: TabDeliveryInfo | null;
  trackingCode: string;
  trackingGeneratedAt: string;
  openedAt: string;
  currency?: string;
  totalKobo: number;
  subtotalKobo?: number;
  serviceChargeKobo?: number;
  taxKobo?: number;
  discountKobo?: number;
  serviceChargePercent?: number;
  taxRatePercent?: number;
  discountPercent?: number;
  discountMinOrderAmount?: number;
  discountAward?: DiscountAward | null;
  orders: {
    id: string;
    menuItemId: string;
    menuItemName?: string | null;
    quantity: number;
    subtotalKobo: number;
    orderStatus: string;
    notes?: string;
    modifiers?: any;
    createdAt: string;
  }[];
}

/** The reward offer at a table, and where this guest stands. */
export interface TableRewards {
  enabled: boolean;
  canJoin?: boolean;
  joined?: boolean;
  paid?: boolean;
  offer?: {
    payerPercent: number;
    payerMaxKobo: number;
    welcomePercent: number;
    welcomeMaxKobo: number;
    validDays: number;
  };
  reward?: {
    type: 'payer' | 'welcome';
    percent: number;
    maxDiscountKobo: number | null;
    expiresAt: string;
  } | null;
}

export interface TrackingData {
  businessName: string;
  branchName: string;
  logoUrl?: string;
  branchId: string;
  currency?: string;
  paymentAccountNumber?: string;
  tabStatus: string;
  tabId: string;
  tabType?: string;
  trackingGeneratedAt: string;
  overallStatus?: string;
  totalKobo?: number;
  subtotalKobo?: number;
  serviceChargeKobo?: number;
  taxKobo?: number;
  discountKobo?: number;
  serviceChargePercent?: number;
  taxRatePercent?: number;
  discountPercent?: number;
  discountMinOrderAmount?: number;
  discountAward?: DiscountAward | null;
  orders: {
    id: string;
    menuItemName: string;
    quantity: number;
    orderStatus: string;
    createdAt: string;
    approvedAt?: string;
    preparingAt?: string;
    actualReadyTime?: string;
    deliveredAt?: string;
    timerEndsAt?: string;
    declineReason?: string;
  }[];
}

@Injectable({ providedIn: 'root' })
export class CustomerApiService {
  private http: HttpClient;
  private env = inject(ENVIRONMENT_CONFIG);

  constructor(httpBackend: HttpBackend) {
    this.http = new HttpClient(httpBackend);
  }

  private get apiUrl(): string {
    return this.env.apiUrl;
  }

  openTab(branchId: string, tableId?: string, customerName?: string, partySize?: number, tabType?: string, pickupMode?: string, deliveryDetails?: DeliveryAddressDetails): Observable<OpenTabResponse> {
    const url = `${this.apiUrl}/api/v1/public/tabs`;
    const body: any = { branch_id: branchId, tab_type: tabType || 'dine_in' };
    if (tableId) body.table_id = tableId;
    if (customerName) body.customer_name = customerName;
    if (partySize) body.party_size = partySize;
    if (pickupMode) body.pickup_mode = pickupMode;
    if (deliveryDetails) body.delivery_details = deliveryDetails;
    return this.http.post<any>(url, body).pipe(
      map(res => {
        let data = res && typeof res === 'object' && 'data' in res ? res.data : res;
        while (data && typeof data === 'object' && 'data' in data) data = data.data;
        return snakeToCamel<OpenTabResponse>(data);
      })
    );
  }

  placeOrder(tabId: string, trackingCode: string, items: { menu_item_id: string; quantity: number; notes?: string; modifiers?: any[] }[], meta?: { branch_id?: string; customer_name?: string; party_size?: number; pickup_mode?: string; delivery_details?: DeliveryAddressDetails; client_order_key?: string }): Observable<PlaceOrderResponse> {
    const url = `${this.apiUrl}/api/v1/public/tabs/${tabId}/orders`;
    return this.http.post<any>(url, { items, ...meta }, { headers: { 'x-tracking-code': trackingCode, 'Content-Type': 'application/json' } }).pipe(
      map(res => {
        let data = res && typeof res === 'object' && 'data' in res ? res.data : res;
        while (data && typeof data === 'object' && 'data' in data) data = data.data;
        return snakeToCamel<PlaceOrderResponse>(data);
      })
    );
  }

  getTabStatus(tabId: string, trackingCode: string): Observable<TabStatusResponse> {
    const url = `${this.apiUrl}/api/v1/public/tabs/${tabId}`;
    return this.http.get<any>(url, { headers: { 'x-tracking-code': trackingCode, 'Content-Type': 'application/json' } }).pipe(
      map(res => {
        let data = res && typeof res === 'object' && 'data' in res ? res.data : res;
        while (data && typeof data === 'object' && 'data' in data) data = data.data;
        return snakeToCamel<TabStatusResponse>(data);
      })
    );
  }

  /** Self-service: customer confirms they received the order -> backend marks
   *  it DELIVERED. No supervisor handshake needed for self-service orders. */
  confirmReceived(tabId: string, trackingCode: string): Observable<TabStatusResponse> {
    const url = `${this.apiUrl}/api/v1/public/tabs/${tabId}/confirm-received`;
    return this.http.post<any>(url, {}, { headers: { 'x-tracking-code': trackingCode, 'Content-Type': 'application/json' } }).pipe(
      map(res => {
        let data = res && typeof res === 'object' && 'data' in res ? res.data : res;
        while (data && typeof data === 'object' && 'data' in data) data = data.data;
        return snakeToCamel<TabStatusResponse>(data);
      })
    );
  }

  /** Dispatch: the customer confirms they received the order from the rider.
   *  This is the final step that marks the delivery + orders DELIVERED. */
  confirmDelivery(tabId: string, trackingCode: string, deliveryId: string): Observable<TabStatusResponse> {
    const url = `${this.apiUrl}/api/v1/public/tabs/${tabId}/confirm-delivery`;
    return this.http.post<any>(url, { delivery_id: deliveryId }, { headers: { 'x-tracking-code': trackingCode, 'Content-Type': 'application/json' } }).pipe(
      map(res => {
        let data = res && typeof res === 'object' && 'data' in res ? res.data : res;
        while (data && typeof data === 'object' && 'data' in data) data = data.data;
        return snakeToCamel<TabStatusResponse>(data);
      })
    );
  }

  getCheckout(tabId: string, trackingCode: string, payerKey: string): Observable<CheckoutState> {
    return this.http
      .get<{ data: unknown }>(`${this.apiUrl}/api/v1/public/payments/checkout`, {
        params: { tab_id: tabId, tracking_code: trackingCode },
        headers: { 'x-payer-key': payerKey },
      })
      .pipe(map((res) => snakeToCamel<CheckoutState>(res.data)));
  }

  /** Only a paid bill has one. */
  getReceipt(tabId: string, trackingCode: string): Observable<PaidReceipt> {
    return this.http
      .get<{ data: unknown }>(`${this.apiUrl}/api/v1/public/payments/receipt`, {
        params: { tab_id: tabId, tracking_code: trackingCode },
      })
      .pipe(map((res) => snakeToCamel<PaidReceipt>(res.data)));
  }

  /** Holds the bill for this phone and returns the provider's payment page. */
  startCheckout(
    tabId: string,
    trackingCode: string,
    payerKey: string,
    provider: string,
    guestToken?: string,
  ): Observable<{ checkoutUrl: string }> {
    return this.http
      .post<{ data: unknown }>(
        `${this.apiUrl}/api/v1/public/payments/checkout/start`,
        { tab_id: tabId, tracking_code: trackingCode, payer_key: payerKey, provider },
        { headers: guestToken ? { 'x-guest-token': guestToken } : {} },
      )
      .pipe(map((res) => snakeToCamel<{ checkoutUrl: string }>(res.data)));
  }

  /** Has the server ask the provider whether this phone's payment arrived. */
  checkCheckout(tabId: string, trackingCode: string, payerKey: string): Observable<CheckoutState> {
    return this.postCheckout('check', tabId, trackingCode, payerKey);
  }

  cancelCheckout(tabId: string, trackingCode: string, payerKey: string): Observable<CheckoutState> {
    return this.postCheckout('cancel', tabId, trackingCode, payerKey);
  }

  private postCheckout(action: 'check' | 'cancel', tabId: string, trackingCode: string, payerKey: string) {
    return this.http
      .post<{ data: unknown }>(`${this.apiUrl}/api/v1/public/payments/checkout/${action}`, {
        tab_id: tabId,
        tracking_code: trackingCode,
        payer_key: payerKey,
      })
      .pipe(map((res) => snakeToCamel<CheckoutState>(res.data)));
  }

  /** Tells staff this guest wants to pay them by card or cash. */
  requestPayment(tabId: string, trackingCode: string, method: 'card' | 'cash'): Observable<unknown> {
    return this.http.post(`${this.apiUrl}/api/v1/public/payments/request`, {
      tab_id: tabId,
      tracking_code: trackingCode,
      method,
    });
  }

  getTableRewards(code: string, guestToken?: string): Observable<TableRewards> {
    const headers: Record<string, string> = guestToken ? { 'x-guest-token': guestToken } : {};
    return this.http
      .get<{ data: unknown }>(`${this.apiUrl}/api/v1/public/tabs/${encodeURIComponent(code)}/rewards`, { headers })
      .pipe(map((res) => snakeToCamel<TableRewards>(res.data)));
  }

  joinTable(code: string, name: string, phone: string): Observable<{ joined: boolean; guestToken: string }> {
    return this.http
      .post<{ data: unknown }>(`${this.apiUrl}/api/v1/public/tabs/${encodeURIComponent(code)}/join`, { name, phone })
      .pipe(map((res) => snakeToCamel<{ joined: boolean; guestToken: string }>(res.data)));
  }

  /** This guest is paying from their own phone. */
  markPaying(code: string, guestToken: string): Observable<unknown> {
    return this.http.post(
      `${this.apiUrl}/api/v1/public/tabs/${encodeURIComponent(code)}/paying`,
      {},
      { headers: { 'x-guest-token': guestToken } },
    );
  }

  /** Self-service: submit a star rating + optional comment after payment. */
  submitReview(tabId: string, trackingCode: string, body: { rating: number; comment?: string }): Observable<any> {
    const url = `${this.apiUrl}/api/v1/public/tabs/${tabId}/review`;
    return this.http.post<any>(url, body, { headers: { 'x-tracking-code': trackingCode, 'Content-Type': 'application/json' } }).pipe(
      map(res => {
        let data = res && typeof res === 'object' && 'data' in res ? res.data : res;
        while (data && typeof data === 'object' && 'data' in data) data = data.data;
        return data;
      })
    );
  }

  getTrackingByCode(code: string, branchId?: string): Observable<TrackingData> {
    const url = `${this.apiUrl}/api/v1/tracking/${encodeURIComponent(code)}`;
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (branchId) headers['X-Branch-Id'] = branchId;
    return this.http.get<any>(url, { headers }).pipe(
      map(res => {
        let data = res && typeof res === 'object' && 'data' in res ? res.data : res;
        while (data && typeof data === 'object' && 'data' in data) data = data.data;
        return snakeToCamel<TrackingData>(data);
      })
    );
  }

  /** Resolve a table number/label to its UUID within a branch. */
  resolveTable(branchId: string, tableNumber: string): Observable<{ tableId: string }> {
    const url = `${this.apiUrl}/api/v1/public/tables/${branchId}/resolve?number=${encodeURIComponent(tableNumber)}`;
    return this.http.get<any>(url).pipe(
      map(res => {
        let data = res && typeof res === 'object' && 'data' in res ? res.data : res;
        while (data && typeof data === 'object' && 'data' in data) data = data.data;
        return { tableId: data.tableId };
      })
    );
  }

  /** Customer calls a waiter for a table (public, no auth). */
  callWaiter(branchId: string, tableId: string): Observable<any> {
    const url = `${this.apiUrl}/api/v1/waiter-calls?branchId=${encodeURIComponent(branchId)}`;
    return this.http.post<any>(url, { tableId, customerSessionId: guestSessionId() }).pipe(
      map(res => {
        let data = res && typeof res === 'object' && 'data' in res ? res.data : res;
        while (data && typeof data === 'object' && 'data' in data) data = data.data;
        return data;
      })
    );
  }

  /** Customer polls the status of their waiter call. */
  getWaiterCallStatus(id: string): Observable<any> {
    const url = `${this.apiUrl}/api/v1/waiter-calls/${id}/status`;
    return this.http.get<any>(url).pipe(
      map(res => {
        let data = res && typeof res === 'object' && 'data' in res ? res.data : res;
        while (data && typeof data === 'object' && 'data' in data) data = data.data;
        return data;
      })
    );
  }

  /** Customer looks up any active waiter call for their table. */
  getWaiterCallByTable(tableId: string): Observable<any> {
    const url = `${this.apiUrl}/api/v1/waiter-calls/table/${tableId}?sessionId=${guestSessionId()}`;
    return this.http.get<any>(url).pipe(
      map(res => {
        let data = res && typeof res === 'object' && 'data' in res ? res.data : res;
        while (data && typeof data === 'object' && 'data' in data) data = data.data;
        return data;
      })
    );
  }

  /** Customer cancels the active waiter call for their table (public). */
  cancelWaiterCallByTable(tableId: string): Observable<any> {
    const url = `${this.apiUrl}/api/v1/waiter-calls/table/${tableId}/cancel`;
    return this.http.post<any>(url, { customerSessionId: guestSessionId() }).pipe(
      map(res => {
        let data = res && typeof res === 'object' && 'data' in res ? res.data : res;
        while (data && typeof data === 'object' && 'data' in data) data = data.data;
        return data;
      })
    );
  }
}
