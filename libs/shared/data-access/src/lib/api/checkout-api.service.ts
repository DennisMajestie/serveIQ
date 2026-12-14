import { Inject, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { Bill } from '@serveiq/shared/models';
import { BaseApiService } from './base-api.service';
import { API_CONFIG, buildUrl } from './api.config';
import { ENVIRONMENT_CONFIG, EnvironmentConfig } from './environment.token';

/** A guest asked to pay a person, and nobody has confirmed the money yet. */
export interface PaymentRequest {
  /** The tab id, or the tracking code for an online order without a tab. */
  groupKey: string;
  tabId: string | null;
  place: string;
  method: 'cash' | 'card';
  amountKobo: number;
  waiterId: string | null;
}

/** The live `payment:updated` event. */
export interface PaymentUpdate extends Omit<PaymentRequest, 'method'> {
  kind:
    | 'requested'
    | 'request_removed'
    | 'started'
    | 'paid'
    | 'review'
    | 'failed'
    | 'cancelled'
    | 'expired';
  method?: 'cash' | 'card' | 'online';
  payerName?: string | null;
}

export interface GroupPaymentState {
  /** Someone is on a payment page for this bill now. */
  live: {
    providerLabel: string;
    payerName: string | null;
    amountKobo: number;
    startedAt: string;
  } | null;
  requested: 'cash' | 'card' | null;
}

/** Guests paying online, and guests waiting to pay staff. */
@Injectable({ providedIn: 'root' })
export class CheckoutApiService extends BaseApiService {
  constructor(
    http: HttpClient,
    @Inject(ENVIRONMENT_CONFIG) env: EnvironmentConfig,
  ) {
    super(http, env);
  }

  requests(): Observable<PaymentRequest[]> {
    return this.get<PaymentRequest[]>(API_CONFIG.endpoints.checkout.requests);
  }

  state(key: string): Observable<GroupPaymentState> {
    return this.get<GroupPaymentState>(
      buildUrl(API_CONFIG.endpoints.checkout.group, { key }),
    );
  }

  /** `paid` means the money had already arrived, so there is nothing to take. */
  release(
    key: string,
    force = false,
  ): Observable<{ released: boolean; paid: boolean }> {
    return this.post<{ released: boolean; paid: boolean }>(
      buildUrl(API_CONFIG.endpoints.checkout.release, { key }),
      { force },
    );
  }

  /** For an online order without a tab. Tabs use BillsApiService.recordPayment. */
  paidByCard(key: string): Observable<Bill> {
    return this.post<Bill>(
      buildUrl(API_CONFIG.endpoints.checkout.paidByCard, { key }),
      {},
    );
  }
}
