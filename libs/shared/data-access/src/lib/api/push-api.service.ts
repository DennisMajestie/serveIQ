import { Inject, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { BaseApiService } from './base-api.service';
import { API_CONFIG } from './api.config';
import { ENVIRONMENT_CONFIG, EnvironmentConfig } from './environment.token';

/** Alerts on a staff phone while the app is closed. */
@Injectable({ providedIn: 'root' })
export class PushApiService extends BaseApiService {
  constructor(
    http: HttpClient,
    @Inject(ENVIRONMENT_CONFIG) env: EnvironmentConfig,
  ) {
    super(http, env);
  }

  key(): Observable<{ publicKey: string }> {
    return this.get<{ publicKey: string }>(API_CONFIG.endpoints.push.key);
  }

  /** Rings this phone in a few seconds. */
  test(endpoint: string): Observable<{ seconds: number }> {
    return this.post<{ seconds: number }>(API_CONFIG.endpoints.push.test, {
      endpoint,
    });
  }

  // HttpClient directly: the shared post() renames keys, and these must reach
  // the server exactly as the browser made them.
  subscribe(phone: PushSubscriptionJSON): Observable<unknown> {
    return this.http.post(
      this.apiUrl + API_CONFIG.endpoints.push.subscribe,
      { endpoint: phone.endpoint, keys: phone.keys },
      { headers: this.defaultHeaders },
    );
  }

  /** Sent by the browser itself, so it survives the page change on logout. */
  unsubscribe(endpoint: string): void {
    void fetch(this.apiUrl + API_CONFIG.endpoints.push.unsubscribe, {
      method: 'POST',
      keepalive: true,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ endpoint }),
    }).catch(() => undefined);
  }
}
