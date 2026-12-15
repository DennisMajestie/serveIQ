import { Inject, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { Bill } from '@serveiq/shared/models';
import { BaseApiService } from './base-api.service';
import { API_CONFIG, buildUrl } from './api.config';
import { ENVIRONMENT_CONFIG, EnvironmentConfig } from './environment.token';

export interface GuestReward {
  id: string;
  type: 'payer' | 'welcome';
  percent: number;
  maxDiscountKobo: number | null;
  expiresAt: string;
  /** What it takes off this bill, worked out by the backend. */
  amountKobo: number;
}

export interface TableGuestInfo {
  id: string;
  name: string;
  phoneLast4: string;
  reward: GuestReward | null;
}

export interface TableGuests {
  enabled: boolean;
  payerGuestId: string | null;
  guests: TableGuestInfo[];
}

/** Guests who joined a table from their phones, and the rewards they can use. */
@Injectable({ providedIn: 'root' })
export class RewardsApiService extends BaseApiService {
  constructor(http: HttpClient, @Inject(ENVIRONMENT_CONFIG) env: EnvironmentConfig) {
    super(http, env);
  }

  tableGuests(tabId: string): Observable<TableGuests> {
    return this.get<TableGuests>(buildUrl(API_CONFIG.endpoints.rewards.tab, { tabId }));
  }

  setPayer(tabId: string, guestId: string): Observable<{ payerGuestId: string }> {
    return this.post<{ payerGuestId: string }>(
      buildUrl(API_CONFIG.endpoints.rewards.payer, { tabId }),
      { guestId },
    );
  }

  /** `used` is 'spending' when the spending discount was worth at least as much. */
  apply(tabId: string, rewardId: string): Observable<{ bill: Bill; used: 'reward' | 'spending' }> {
    return this.post<{ bill: Bill; used: 'reward' | 'spending' }>(
      buildUrl(API_CONFIG.endpoints.rewards.apply, { tabId }),
      { rewardId },
    );
  }
}
