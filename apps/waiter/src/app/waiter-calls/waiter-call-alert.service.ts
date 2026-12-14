import { Injectable, inject, signal } from '@angular/core';
import { PaymentUpdate, RealtimeSocketService, WaiterCallSocketPayload } from '@serveiq/shared/data-access';
import { AuthService } from '@serveiq/shared/data-access';
import type { Socket } from 'socket.io-client';
import { PaymentAlertService } from '../payments/payment-alert.service';

export interface IncomingWaiterCall {
  id: string;
  tableId: string;
  assignedWaiterId?: string | null;
}

@Injectable({ providedIn: 'root' })
export class WaiterCallAlertService {
  private socketSvc = inject(RealtimeSocketService);
  private auth = inject(AuthService);
  private payments = inject(PaymentAlertService);

  /** Latest unhandled incoming call for THIS waiter (null when none). */
  readonly incoming = signal<IncomingWaiterCall | null>(null);

  /** True while the alert banner is visible for an incoming call. */
  readonly alertVisible = signal(false);

  private socket: Socket | null = null;
  private connecting: Promise<void> | null = null;
  private consumedIds = new Set<string>();
  private tokenSub?: { unsubscribe(): void };
  private myId: string | null = null;

  /** Connect the global socket and start listening for calls assigned to this waiter. */
  connect() {
    // The app bootstraps before the waiter logs in, so the token may not exist
    // yet. Reconnect as soon as a token becomes available (login / session
    // rehydrate) so the always-on alert socket stays live on every page.
    this.tokenSub?.unsubscribe();
    this.tokenSub = this.auth.token$.subscribe((token) => {
      this.myId = token ? this.decodeSub(token) : null;
      if (token) this.connectWithToken(token);
      else this.payments.stop();
    });
    const existing = this.auth.getToken();
    if (existing) {
      this.myId = this.decodeSub(existing);
      this.connectWithToken(existing);
    }
  }

  private decodeSub(token: string): string | null {
    try {
      const payload = JSON.parse(atob(token.split('.')[1]));
      return payload?.sub ?? null;
    } catch {
      return null;
    }
  }

  private connectWithToken(token: string): void {
    if (this.socket?.connected) return;
    if (this.connecting) return;
    this.connecting = (async () => {
      try {
        const socket = await this.socketSvc.connect(token);
        if (this.socket && this.socket.connected) return;
        this.socket = socket;
        this.payments.start(this.myId);
        socket.on('connect', () => this.payments.start(this.myId));
        socket.on('payment:updated', (p: PaymentUpdate) => this.payments.onUpdate(p));
        socket.on('bill:updated', (p: { tabId?: string | null; status?: string }) =>
          this.payments.onBill(p),
        );
        socket.on('waiter.request.created', (p: WaiterCallSocketPayload) => this.onCall(p));
        socket.on('waiter.request.assigned', (p: WaiterCallSocketPayload) => this.onCall(p));
        socket.on('waiter.request.accepted', (p: WaiterCallSocketPayload) =>
          this.onTakenByOther(p),
        );
        socket.on('waiter.request.resolved', (p: WaiterCallSocketPayload) => this.onTakenByOther(p));
        socket.on('waiter.request.cancelled', (p: WaiterCallSocketPayload) => this.onTakenByOther(p));
      } finally {
        this.connecting = null;
      }
    })();
  }

  private onCall(p: WaiterCallSocketPayload) {
    if (!p || !p.id) return;
    if (this.consumedIds.has(p.id)) return;
    this.consumedIds.add(p.id);
    this.incoming.set({ id: p.id, tableId: p.tableId, assignedWaiterId: p.assignedWaiterId });
    this.alertVisible.set(true);
  }

  /** A call left this waiter's queue (taken/accepted/resolved by someone else). */
  private onTakenByOther(p: WaiterCallSocketPayload) {
    if (!p || !p.id) return;
    if (this.incoming()?.id === p.id && p.assignedWaiterId !== this.myId) {
      this.dismiss();
    }
  }

  /** Dismiss the current alert (caller navigated away / accepted from elsewhere). */
  dismiss() {
    this.alertVisible.set(false);
    this.incoming.set(null);
  }

  resetFor(id: string) {
    this.alertVisible.set(false);
    if (this.incoming()?.id === id) this.incoming.set(null);
  }
}
