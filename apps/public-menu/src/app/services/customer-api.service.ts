import { Injectable, inject } from '@angular/core';
import { HttpBackend, HttpClient } from '@angular/common/http';
import { Observable, map } from 'rxjs';
import {
  CustomerProfile,
  RegisterCustomerRequest,
  snakeToCamel,
} from '@serveiq/shared/models';
import { ENVIRONMENT_CONFIG } from '@serveiq/shared/data-access';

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

export interface PaymentMethod {
  type: 'terminal' | 'pos' | 'transfer' | 'cash';
  id?: string;
  label?: string;
  accountNumber?: string;
  hasTransfer?: boolean;
  autoConfirm?: boolean;
  provider?: string;
  terminals?: { id: string; label: string }[];
  /** Cash is confirmed by a supervisor at the counter, not by a gateway. */
  requiresCounterConfirmation?: boolean;
}

export interface PaymentInitResponse {
  billId: string;
  tabId: string;
  amountKobo: number;
  amountFormatted: string;
  currency?: string;
  paymentReference?: string;
  paymentMethods: PaymentMethod[];
}

export interface PaymentStatusResponse {
  tabId: string;
  tabStatus: string;
  paymentStatus: string;
  paymentMethod?: string | null;
  paidAt: string | null;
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

export const CUSTOMER_TOKEN_KEY = 'serveiq_customer_token';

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

  placeOrder(tabId: string, trackingCode: string, items: { menu_item_id: string; quantity: number; notes?: string; modifiers?: any[] }[], meta?: { branch_id?: string; customer_name?: string; party_size?: number; pickup_mode?: string; delivery_details?: DeliveryAddressDetails }): Observable<PlaceOrderResponse> {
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

  initializePayment(tabId: string, trackingCode: string): Observable<PaymentInitResponse> {
    const url = `${this.apiUrl}/api/v1/public/payments/initialize`;
    return this.http.post<any>(url, { tab_id: tabId, tracking_code: trackingCode }).pipe(
      map(res => {
        let data = res && typeof res === 'object' && 'data' in res ? res.data : res;
        while (data && typeof data === 'object' && 'data' in data) data = data.data;
        return snakeToCamel<PaymentInitResponse>(data);
      })
    );
  }

  getPaymentStatus(tabId: string, trackingCode: string): Observable<PaymentStatusResponse> {
    const url = `${this.apiUrl}/api/v1/public/payments/status?tab_id=${tabId}&tracking_code=${trackingCode}`;
    return this.http.get<any>(url).pipe(
      map(res => {
        let data = res && typeof res === 'object' && 'data' in res ? res.data : res;
        while (data && typeof data === 'object' && 'data' in data) data = data.data;
        return snakeToCamel<PaymentStatusResponse>(data);
      })
    );
  }

  /** Customer chooses to pay with cash at the counter. Holds the takeaway order
   *  pending supervisor confirmation. Poll getPaymentStatus until 'paid'. */
  submitCashIntent(tabId: string, trackingCode: string): Observable<any> {
    const url = `${this.apiUrl}/api/v1/public/payments/cash-intent`;
    return this.http.post<any>(url, { tab_id: tabId, tracking_code: trackingCode }).pipe(
      map(res => {
        let data = res && typeof res === 'object' && 'data' in res ? res.data : res;
        while (data && typeof data === 'object' && 'data' in data) data = data.data;
        return snakeToCamel<any>(data);
      })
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
    const url = `${this.apiUrl}/api/v1/tracking/${code}`;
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
  callWaiter(branchId: string, tableId: string, customerSessionId?: string): Observable<any> {
    const url = `${this.apiUrl}/api/v1/waiter-calls?branchId=${encodeURIComponent(branchId)}`;
    const body: any = { tableId };
    if (customerSessionId) body.customerSessionId = customerSessionId;
    return this.http.post<any>(url, body).pipe(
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
    const url = `${this.apiUrl}/api/v1/waiter-calls/table/${tableId}`;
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
    return this.http.post<any>(url, {}).pipe(
      map(res => {
        let data = res && typeof res === 'object' && 'data' in res ? res.data : res;
        while (data && typeof data === 'object' && 'data' in data) data = data.data;
        return data;
      })
    );
  }

  registerCustomer(data: RegisterCustomerRequest): Observable<CustomerProfile & { accessToken: string }> {
    const url = `${this.apiUrl}/api/v1/public/customers/register`;
    const body: Record<string, string | boolean> = {
      full_name: data.fullName,
      phone_number: data.phoneNumber,
      source: data.source || 'qr',
    };
    if (data.email) body['email'] = data.email;
    if (data.dateOfBirth) body['date_of_birth'] = data.dateOfBirth;
    if (data.marketingConsent) body['marketing_consent'] = true;
    if (data.referralCode) body['referral_code'] = data.referralCode;
    if (data.branchId) body['branch_id'] = data.branchId;
    return this.http.post<any>(url, body).pipe(
      map(res => {
        let payload = res && typeof res === 'object' && 'data' in res ? res.data : res;
        while (payload && typeof payload === 'object' && 'data' in payload) payload = payload.data;
        return snakeToCamel<CustomerProfile & { accessToken: string }>(payload);
      })
    );
  }

  getCustomerProfile(token: string): Observable<CustomerProfile> {
    const url = `${this.apiUrl}/api/v1/public/customers/me`;
    return this.http.get<any>(url, { headers: { 'x-customer-token': token } }).pipe(
      map(res => {
        let payload = res && typeof res === 'object' && 'data' in res ? res.data : res;
        while (payload && typeof payload === 'object' && 'data' in payload) payload = payload.data;
        return snakeToCamel<CustomerProfile>(payload);
      })
    );
  }

  getCustomerToken(): string | null {
    return localStorage.getItem(CUSTOMER_TOKEN_KEY);
  }

  setCustomerToken(token: string): void {
    localStorage.setItem(CUSTOMER_TOKEN_KEY, token);
  }

  clearCustomerToken(): void {
    localStorage.removeItem(CUSTOMER_TOKEN_KEY);
  }
}