import { Component, inject, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { NetworkService } from '@serveiq/shared/data-access';
import { OfflineSyncEngine } from '@serveiq/shared/data-access';

@Component({
  selector: 'app-offline-banner',
  standalone: true,
  imports: [CommonModule],
  template: `
    @if (!network.isOnline()) {
      <div class="offline-banner">
        <span>You are offline — changes will sync when connected</span>
      </div>
    }
    @if (sync.pendingCount() > 0 && network.isOnline()) {
      <div class="sync-banner" (click)="sync.processSync()">
        <span>{{ sync.pendingCount() }} pending change{{ sync.pendingCount() !== 1 ? 's' : '' }} — tap to sync now</span>
      </div>
    }
    @if (sync.lastSyncError()) {
      <div class="sync-error-banner">
        <span>Sync error: {{ sync.lastSyncError() }}</span>
      </div>
    }
  `,
  changeDetection: ChangeDetectionStrategy.Eager,
  styles: [`
    .offline-banner { background: #f59e0b; color: #020617; text-align: center; padding: 8px 16px; font-size: 13px; font-weight: 700; }
    .sync-banner { background: #4be277; color: #020617; text-align: center; padding: 8px 16px; font-size: 13px; font-weight: 700; cursor: pointer; }
    .sync-error-banner { background: #ef4444; color: #ffffff; text-align: center; padding: 8px 16px; font-size: 13px; font-weight: 700; }
  `]
})
export class OfflineBannerComponent {
  protected network = inject(NetworkService);
  protected sync = inject(OfflineSyncEngine);
}
