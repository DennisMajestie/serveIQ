import { Inject, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { BaseApiService } from './base-api.service';
import { API_CONFIG } from './api.config';
import { ENVIRONMENT_CONFIG, EnvironmentConfig } from './environment.token';

export interface MyScore {
  /** False when the owner keeps scores private, or the role has none. */
  shared: boolean;
  month?: string;
  minDays?: number;
  /** Null until this person has worked a day this month. */
  me?: {
    score: number;
    days: number;
    qualified: boolean;
    measures: { measure: string; points: number; outOf: number }[];
  } | null;
  winners?: { month: string; name: string }[];
}

@Injectable({ providedIn: 'root' })
export class StaffAwardsApiService extends BaseApiService {
  constructor(
    http: HttpClient,
    @Inject(ENVIRONMENT_CONFIG) env: EnvironmentConfig,
  ) {
    super(http, env);
  }

  mine(): Observable<MyScore> {
    return this.get<MyScore>(API_CONFIG.endpoints.staffAwards.mine);
  }
}
