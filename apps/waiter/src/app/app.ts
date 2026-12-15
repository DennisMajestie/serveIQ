import { Component, OnInit, inject, ChangeDetectionStrategy } from '@angular/core';
import { RouterModule } from '@angular/router';
import { CommonModule } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { OfflineBannerComponent } from './shared/components/offline-banner/offline-banner.component';
import { OfflineSyncEngine, OfflineCacheService, ENVIRONMENT_CONFIG } from '@serveiq/shared/data-access';
import { revealIconsWhenFontReady } from '@serveiq/shared/models';
import { firstValueFrom } from 'rxjs';
import { WaiterCallAlertComponent } from './waiter-calls/waiter-call-alert.component';
import { PaymentAlertComponent } from './payments/payment-alert.component';
import { PhoneAlertsPromptComponent } from './phone-alerts/phone-alerts-prompt.component';
import { PhoneAlertsService } from './phone-alerts/phone-alerts.service';
import { WaiterCallAlertService } from './waiter-calls/waiter-call-alert.service';

@Component({
  standalone: true,
  imports: [CommonModule, RouterModule, OfflineBannerComponent, WaiterCallAlertComponent, PaymentAlertComponent, PhoneAlertsPromptComponent],
  selector: 'app-root',
  templateUrl: './app.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './app.scss',
})
export class App implements OnInit {
  protected title = 'waiter';
  private http = inject(HttpClient);
  private cache = inject(OfflineCacheService);
  private env = inject(ENVIRONMENT_CONFIG);
  private callAlert = inject(WaiterCallAlertService);
  private phoneAlerts = inject(PhoneAlertsService);

  async ngOnInit() {
    revealIconsWhenFontReady();
    this.callAlert.connect();
    this.phoneAlerts.start();
    await this.bootstrapOfflineCache();
  }

  private async bootstrapOfflineCache(): Promise<void> {
    try {
      const res = await firstValueFrom(this.http.get<any>(`${this.env.apiUrl}/api/v1/sync/full`));
      const data = res?.data ?? res;
      if (data) {
        this.cache.cacheAll('menu', data.menus ?? []);
        this.cache.cacheAll('tables', data.tables ?? []);
        this.cache.cacheAll('tabs', data.tabs ?? []);
        this.cache.cacheAll('orders', data.orders ?? []);
        this.cache.cacheAll('bills', data.bills ?? []);
      }
    } catch {
      console.log('Offline bootstrap unavailable — using cached data');
    }
  }
}
