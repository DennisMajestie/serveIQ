import { Component, OnInit, OnDestroy, inject, signal, computed, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { CustomerApiService } from '../services/customer-api.service';
import { CartService } from '../services/cart.service';
import { httpStatus } from '../shared/guest';

type CallStatus = 'idle' | 'pending' | 'queued' | 'accepted' | 'arrived' | 'resolved' | 'cancelled';

@Component({
  selector: 'app-call-waiter',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './call-waiter.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrls: ['./call-waiter.component.scss'],
})
export class CallWaiterComponent implements OnInit, OnDestroy {
  private api = inject(CustomerApiService);
  private cart = inject(CartService);

  status = signal<CallStatus>('idle');
  callId = signal<string | null>(null);
  message = signal<string>('');
  error = signal<string>('');
  hasTable = computed(() => !!this.cart.tableId());
  // Only show for dine-in. Explicit takeaway always hides, even if a table_id
  // lingers in the session from an earlier QR scan. An undecided order type
  // shows only when a table is set (scanned QR).
  isDineIn = computed(
    () =>
      this.cart.orderType() !== 'takeaway' &&
      (this.hasTable() || this.cart.orderType() === 'dine_in'),
  );
  busy = signal(false);
  showTableInput = signal(false);
  tableNumber = signal('');
  tableError = signal('');

  private pollTimer: any = null;

  ngOnInit() {
    if (this.isDineIn() && this.hasTable()) {
      this.checkExisting();
    }
  }

  ngOnDestroy() {
    this.stopPolling();
  }

  /** Also used when the bill pop-up calls a waiter, so this card shows it. */
  checkExisting() {
    const tableId = this.cart.tableId();
    const branchId = this.cart.branchId();
    if (!tableId || !branchId) return;
    this.api.getWaiterCallByTable(tableId).subscribe({
      next: (res: any) => {
        const data = res?.data ?? res;
        if (data && ['pending', 'queued', 'accepted', 'arrived'].includes(data.status)) {
          this.callId.set(data.id);
          this.applyStatus(data.status, data.message);
          this.startPolling();
        }
      },
      error: () => undefined,
    });
  }

  call() {
    const tableId = this.cart.tableId();
    const branchId = this.cart.branchId();
    if (!branchId || this.busy()) return;

    if (!tableId) {
      this.showTableInput.set(true);
      this.tableError.set('');
      return;
    }

    this.doCall(tableId, branchId);
  }

  async resolveAndCall() {
    const number = this.tableNumber().trim();
    const branchId = this.cart.branchId();
    if (!number || !branchId || this.busy()) return;

    this.busy.set(true);
    this.tableError.set('');

    try {
      const res = await firstValueFrom(this.api.resolveTable(branchId, number));
      const tableId = res?.tableId;
      if (!tableId) throw new Error('No table ID returned');
      // Persist the resolved table so hasTable() flips true and the status
      // (confirmation) card renders after doCall — otherwise the template
      // stays on the no-table branch and never shows the confirmation.
      this.cart.setTableId(tableId);
      this.showTableInput.set(false);
      this.tableNumber.set('');
      this.doCall(tableId, branchId);
    } catch (err: any) {
      this.busy.set(false);
      this.tableError.set(err?.error?.message || 'Table not found. Check the number and try again.');
    }
  }

  private doCall(tableId: string, branchId: string) {
    this.busy.set(true);
    this.error.set('');
    this.api.callWaiter(branchId, tableId).subscribe({
      next: (res: any) => {
        const data = res?.data ?? res;
        this.callId.set(data?.id ?? null);
        this.applyStatus(data?.status ?? 'pending', data?.message ?? 'Your call has been sent to a waiter.');
        this.busy.set(false);
        this.startPolling();
      },
      error: (err: any) => {
        this.error.set(err?.error?.message || 'Could not reach a waiter. Try again.');
        this.busy.set(false);
      },
    });
  }

  cancel() {
    const tableId = this.cart.tableId();
    if (!tableId) return;
    this.busy.set(true);
    this.api.cancelWaiterCallByTable(tableId).subscribe({
      next: () => {
        this.reset();
        this.busy.set(false);
      },
      error: () => {
        // The waiter is still coming. Saying it was cancelled would be untrue.
        this.message.set('Could not cancel. Check your connection and try again.');
        this.busy.set(false);
      },
    });
  }

  private applyStatus(s: string, msg?: string) {
    this.status.set(s as CallStatus);
    if (msg) this.message.set(msg);
  }

  private startPolling() {
    this.stopPolling();
    this.pollTimer = setInterval(() => this.poll(), 4000);
  }

  private poll() {
    const id = this.callId();
    if (!id) return;
    this.api.getWaiterCallStatus(id).subscribe({
      next: (res: any) => {
        const data = res?.data ?? res;
        if (!data) {
          this.reset();
          return;
        }
        this.applyStatus(data.status, data.message);
        if (data.status === 'resolved' || data.status === 'cancelled') {
          this.stopPolling();
          if (data.status === 'resolved') {
            setTimeout(() => this.reset(), 4000);
          }
        }
      },
      error: (err) => {
        // Keep asking through a bad connection; stop only if the call is gone.
        if (httpStatus(err) === 404) this.reset();
      },
    });
  }

  private stopPolling() {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
  }

  private reset() {
    this.stopPolling();
    this.callId.set(null);
    this.status.set('idle');
    this.message.set('');
    this.error.set('');
  }

  buttonLabel = computed(() => {
    switch (this.status()) {
      case 'idle':
        return 'Call Waiter';
      case 'pending':
        return 'Finding a waiter…';
      case 'queued':
        return 'In queue…';
      case 'accepted':
        return 'Waiter on the way';
      case 'arrived':
        return 'Waiter arrived';
      default:
        return 'Call Waiter';
    }
  });
}
