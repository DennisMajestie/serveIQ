import { Component, OnInit, OnDestroy, inject, signal, computed, effect, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { CartService } from '../services/cart.service';
import { CustomerApiService, PaymentMethod, PaymentInitResponse, TabStatusResponse } from '../services/customer-api.service';
import { CallWaiterComponent } from '../call-waiter/call-waiter.component';
import { savedGuest } from '../join-table/table-guest';
import { JoinTableComponent } from '../join-table/join-table.component';
import { friendlyError, httpStatus, TRACKING_CODE_HINT } from '../shared/guest';
import {
  PublicAdsApiService,
  Ad,
  showApiErrorToast,
  ENVIRONMENT_CONFIG,
} from '@serveiq/shared/data-access';
import { io, Socket } from 'socket.io-client';
import { Subscription, finalize } from 'rxjs';

/** Normal gap between refreshes, and the longest gap while the server is unreachable. */
const POLL_MS = 8000;
const POLL_MAX_MS = 60000;

/** Orders the kitchen will not make. They are not waited for or paid for. */
const DROPPED = ['declined', 'cancelled'];
const SERVED = ['delivered', 'completed'];

type StatusStep = 'ordering' | 'pending_approval' | 'preparing' | 'ready' | 'on_the_way' | 'payment' | 'paid' | 'declined';

interface Stage {
  key: string;
  label: string;
  icon: string;
  done: boolean;
}

@Component({
  selector: 'app-status-page',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, CallWaiterComponent, JoinTableComponent],
  templateUrl: './status-page.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrls: ['./status-page.component.scss'],
})
export class StatusPageComponent implements OnInit, OnDestroy {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private api = inject(CustomerApiService);
  private adsApi = inject(PublicAdsApiService);
  cartService = inject(CartService);

  tabData = signal<TabStatusResponse | null>(null);
  paymentInfo = signal<PaymentInitResponse | null>(null);
  /** True once the server or the live channel says the money arrived. */
  private paymentConfirmed = signal(false);
  readonly moneyTaken = computed(
    () => this.paymentConfirmed() || this.tabData()?.status === 'paid',
  );
  selectedTerminalId = signal<string | null>(null);
  loading = signal(true);
  error = signal(false);
  polling = signal(false);
  /** The last refresh failed, so what is on screen may be out of date. */
  offline = signal(false);
  initializingPayment = signal(false);
  errorMessage = signal('');

  // ── Cash-at-counter flow ───────────────────────────────────────────────────
  // Customer taps cash → a confirmation modal opens; once confirmed the request
  // is held pending supervisor confirmation at the counter. `cashPending` drives
  // the "Waiting to confirm pay" loader until the supervisor confirms (payment
  // status flips to 'paid' via polling/socket). `showCashModal` gates the tap
  // so a customer can't spam the supervisor before confirming.
  cashSubmitting = signal(false);
  cashPending = signal(false);
  showCashModal = signal(false);

  // ── Pay-before-release reminder (prepaid takeaway) ────────────────────────
  // When a branch policy holds takeaway orders until the customer pays
  // (`pending_payment_approval`), a one-time informational modal tells the
  // customer to pay so the kitchen can start. Shown only once per session.
  showPaymentModal = signal(false);
  private paymentModalShown = false;

  // ── Dispatch delivery confirmation (rider handed over, awaiting customer) ──
  deliveryConfirming = signal(false);
  readonly needsDeliveryConfirm = computed(
    () => this.tabData()?.delivery?.status === 'handed_over',
  );

  // ── Review modal (shown after payment success) ─────────────────────────────
  showReviewModal = signal(false);
  reviewRating = signal(0);
  reviewComment = signal('');
  reviewSubmitting = signal(false);
  reviewSubmitted = signal(false);
  private celebratedPayment = false;

  /**
   * Ask for a review once the guest has both paid and eaten. Takeaway is paid
   * before cooking, so asking at payment meant rating food nobody had tasted.
   */
  private reviewWatcher = effect(() => {
    const code = this.cartService.trackingCode();
    if (!code || !this.moneyTaken() || !this.isServed()) return;
    const key = `serveiq_review_asked_${code}`;
    if (localStorage.getItem(key)) return;
    localStorage.setItem(key, '1');
    this.reviewTimer = setTimeout(() => this.showReviewModal.set(true), 2500);
  });
  private reviewTimer?: ReturnType<typeof setTimeout>;


  ads = signal<Ad[]>([]);
  currentAdIndex = signal(0);
  adRotateInterval: ReturnType<typeof setInterval> | null = null;

  private pollSub?: Subscription;
  private pollTimer?: ReturnType<typeof setTimeout>;
  private paymentSub?: Subscription;
  private env = inject(ENVIRONMENT_CONFIG);
  private paymentSocket?: Socket;

  // ── Pickup alert (client-side only) ───────────────────────────────────────
  readonly pickupConfirmed = signal(false);
  readonly pickupReady = computed(() =>
    !this.isDispatchTab() && this.step() === 'ready' && !this.pickupConfirmed(),
  );

  /** Orders that are still going to the guest. */
  private readonly activeOrders = computed(() =>
    (this.tabData()?.orders ?? []).filter(
      (o) => !DROPPED.includes((o.orderStatus || '').toLowerCase()),
    ),
  );

  /** Everything the guest is getting has arrived. Replaces the progress stepper. */
  readonly isServed = computed(() => {
    const orders = this.activeOrders();
    return orders.length > 0 && orders.every((o) => SERVED.includes((o.orderStatus || '').toLowerCase()));
  });

  private servedCelebrated = false;
  private servedWatcher = effect(() => {
    if (this.isServed() && !this.servedCelebrated) {
      this.servedCelebrated = true;
      this.playSuccessChime();
      this.launchConfetti();
    }
  });

  private pickupTimer?: ReturnType<typeof setInterval>;
  private audioCtx?: AudioContext | null;
  private canvas?: HTMLCanvasElement | null;
  private anim?: number;
  private gestureCleanup?: () => void;

  /** Chrome blocks `navigator.vibrate` until the user has gestured on the frame;
   *  set on first pointer/key interaction so alarm ticks don't log interventions. */
  private hasUserGesture = false;

  /** A held-before-payment order exists (branch policy = prepay). This is the
   *  only client-side signal that payment gates the kitchen. */
  readonly heldForPayment = computed(() => {
    const tab = this.tabData();
    if (!tab || tab.orders.length === 0) return false;
    return tab.orders.some(
      o => (o.orderStatus || '').toLowerCase() === 'pending_payment_approval',
    );
  });

  /** One-time pay-before-release modal. Fires when held orders appear and has
   *  already been dismissed in this session. */
  private paymentModalWatcher = effect(() => {
    if (this.heldForPayment() && !this.paymentModalShown) {
      this.paymentModalShown = true;
      this.showPaymentModal.set(true);
    }
  });

  closePaymentModal() {
    this.showPaymentModal.set(false);
  }

  private pickupWatcherEffect = effect(() => {
    if (this.pickupReady()) {
      this.startPickupAlarm();
    } else if (!this.pickupConfirmed()) {
      this.stopPickupAlarm();
    }
  });

  /** Vibration is only permitted once the user has gestured on the frame;
   *  calling earlier logs a Chrome intervention. */
  private canVibrate(): boolean {
    return this.hasUserGesture &&
      typeof navigator !== 'undefined' &&
      'vibrate' in navigator;
  }

  private startPickupAlarm() {
    this.stopPickupAlarm();
    // Beep every ~1.5s while waiting, plus vibration pulse on mobile.
    if (this.canVibrate()) {
      navigator.vibrate?.(300);
    }
    this.playPickupBeep();
    this.pickupTimer = setInterval(() => {
      if (this.canVibrate()) {
        navigator.vibrate?.([80, 60, 80]);
      }
      this.playPickupBeep();
    }, 1500);
  }

  private stopPickupAlarm() {
    if (this.pickupTimer) {
      clearInterval(this.pickupTimer);
      this.pickupTimer = undefined;
    }
    if (this.canVibrate()) {
      navigator.vibrate?.(0);
    }
  }

  private audio(): AudioContext | null {
    if (this.audioCtx) {
      if (this.audioCtx.state === 'suspended') void this.audioCtx.resume();
      return this.audioCtx;
    }
    try {
      const Ctor = window.AudioContext || (window as any).webkitAudioContext;
      if (!Ctor) return null;
      this.audioCtx = new Ctor();
      return this.audioCtx;
    } catch {
      return null;
    }
  }

  private playPickupBeep() {
    const ctx = this.audio();
    if (!ctx) return;
    [0, 0.22].forEach((offset) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = 'sine';
      o.frequency.value = 880;
      o.connect(g);
      g.connect(ctx.destination);
      const t0 = ctx.currentTime + offset;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(0.16, t0 + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.14);
      o.start(t0);
      o.stop(t0 + 0.16);
    });
  }

  private playSuccessChime() {
    const ctx = this.audio();
    if (!ctx) return;
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
      const t0 = ctx.currentTime + i * 0.16;
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = 'triangle';
      o.frequency.value = freq;
      g.connect(ctx.destination);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(0.2, t0 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.4);
      o.start(t0);
      o.stop(t0 + 0.45);
    });
  }

  goBackToMenu() {
    const branchId = this.cartService.branchId();
    const target = branchId ? `/public/menu/${branchId}` : '/';
    this.router.navigateByUrl(target);
  }

  confirmPickup() {
    const tabId = this.cartService.tabId();
    const trackingCode = this.cartService.trackingCode();
    if (!tabId || !trackingCode) return;

    this.api.confirmReceived(tabId, trackingCode).subscribe({
      next: (updated) => {
        this.pickupConfirmed.set(true);
        this.stopPickupAlarm();
        this.playSuccessChime();
        this.launchConfetti();
        if (updated) this.tabData.set(updated);
      },
      error: (err) => {
        const msg =
          err?.serverMessage ||
          err?.error?.message ||
          err?.message ||
          'Could not confirm receipt';
        showApiErrorToast(friendlyError(err), 'Confirm received failed');
        if (msg.toLowerCase().includes('not open')) {
          this.error.set(true);
          this.errorMessage.set(msg);
        }
      },
    });
  }

  /** Dispatch delivery: the customer confirms they received the order. This is
   *  the final step the backend needs before the delivery is marked delivered. */
  confirmDelivery() {
    const tab = this.tabData();
    const tabId = this.cartService.tabId();
    const trackingCode = this.cartService.trackingCode();
    const deliveryId = tab?.delivery?.id;
    if (!tabId || !trackingCode || !deliveryId || this.deliveryConfirming()) return;

    this.deliveryConfirming.set(true);
    this.api.confirmDelivery(tabId, trackingCode, deliveryId).subscribe({
      next: (updated) => {
        this.deliveryConfirming.set(false);
        if (updated) this.tabData.set(updated);
      },
      error: (err) => {
        this.deliveryConfirming.set(false);
        const msg =
          err?.serverMessage ||
          err?.error?.message ||
          err?.message ||
          'Could not confirm your delivery';
        showApiErrorToast(friendlyError(err), 'Confirm delivery failed');
        if (msg.toLowerCase().includes('not awaiting')) {
          // Stale prompt — the delivery may already be confirmed elsewhere.
          this.api.getTabStatus(tabId, trackingCode).subscribe({
            next: (fresh) => this.tabData.set(fresh),
          });
        }
      },
    });
  }

  private launchConfetti() {
    // Cancel any in-flight confetti animation before starting a new one
    if (this.anim !== undefined) cancelAnimationFrame(this.anim);
    if (this.canvas) { this.canvas.remove(); this.canvas = null; }

    const w = window.innerWidth;
    const h = window.innerHeight;
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'confetti-canvas';
    // Inline styles: component SCSS is view-encapsulated and the canvas lives
    // on <body>, so scoped `.confetti-canvas` rules would never apply.
    Object.assign(this.canvas.style, {
      position: 'fixed',
      top: '0',
      left: '0',
      width: '100vw',
      height: '100vh',
      zIndex: '9999',
      pointerEvents: 'none',
    });
    this.canvas.width = w;
    this.canvas.height = h;
    document.body.appendChild(this.canvas);
    const ctx = this.canvas.getContext('2d');
    if (!ctx || !this.canvas) { this.canvas?.remove(); return; }

    const colors = ['#4be277', '#f59e0b', '#ef4444', '#3b82f6', '#a78bfa', '#fbbf24'];
    const parts = Array.from({ length: 140 }, () => ({
      x: Math.random() * this.canvas!.width,
      y: Math.random() * h - h,
      w: 6 + Math.random() * 6,
      h: 10 + Math.random() * 8,
      vy: 2 + Math.random() * 3.5,
      vx: (Math.random() - 0.5) * 2,
      rot: Math.random() * Math.PI * 2,
      vr: (Math.random() - 0.5) * 0.2,
      color: colors[Math.floor(Math.random() * colors.length)],
    }));
    const start = performance.now();
    const tick = (now: number) => {
      const elapsed = now - start;
      ctx.clearRect(0, 0, this.canvas!.width, this.canvas!.height);
      for (const p of parts) {
        p.x += p.vx;
        p.y += p.vy;
        p.rot += p.vr;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        ctx.restore();
      }
      if (elapsed < 5500) {
        this.anim = requestAnimationFrame(tick);
      } else {
        this.canvas?.remove();
        this.canvas = null;
      }
    };
    this.anim = requestAnimationFrame(tick);
  }

  private onPaymentPaid() {
    if (this.celebratedPayment) return;
    this.celebratedPayment = true;
    this.cashPending.set(false);
    this.paymentConfirmed.set(true);
    this.playSuccessChime();
    this.launchConfetti();
  }

  /** Cash-at-counter: register the customer's intent to pay with cash. The order
   *  is held pending supervisor confirmation; the existing payment poll flips the
   *  status to 'paid' once the supervisor confirms at the counter. */
  confirmCash() {
    const tabId = this.cartService.tabId();
    const trackingCode = this.cartService.trackingCode();
    // Guard against duplicate submissions while a request is already in flight
    // or already pending supervisor confirmation.
    if (!tabId || !trackingCode || this.cashPending() || this.cashSubmitting()) return;

    this.notePaying();
    this.cashSubmitting.set(true);
    this.api.submitCashIntent(tabId, trackingCode).pipe(
      finalize(() => this.cashSubmitting.set(false)),
    ).subscribe({
      next: () => {
      this.cashPending.set(true);
      this.connectPaymentSocket(tabId, trackingCode);
      },
      error: (err) => {
        showApiErrorToast(friendlyError(err), 'Cash payment request failed');
      },
    });
  }

  setRating(rating: number) {
    this.reviewRating.set(rating);
  }

  closeReviewModal() {
    this.showReviewModal.set(false);
    this.reviewSubmitted.set(false);
  }

  submitReview() {
    const tabId = this.cartService.tabId();
    const trackingCode = this.cartService.trackingCode();
    const rating = this.reviewRating();
    if (!tabId || !trackingCode || rating < 1) return;

    this.reviewSubmitting.set(true);
    this.api.submitReview(tabId, trackingCode, { rating, comment: this.reviewComment() }).subscribe({
      next: () => {
        this.reviewSubmitting.set(false);
        this.reviewSubmitted.set(true);
      },
      error: (err) => {
        this.reviewSubmitting.set(false);
        showApiErrorToast(friendlyError(err), 'Failed to submit review');
      },
    });
  }

  readonly currentAd = computed(() => {
    const list = this.ads();
    return list.length > 0 ? list[this.currentAdIndex() % list.length] : null;
  });

  readonly stages = computed((): Stage[] => {
    const tab = this.tabData();
    if (!tab) return [];
    const o = tab.orders;
    const isTakeaway = tab.tabType === 'takeaway';
    const any = (pred: (s: string) => boolean) => o.some(x => pred((x.orderStatus || '').toLowerCase()));
    const inProgress = (s: string) => ['approved', 'assigned_to_department', 'preparing', 'ready_for_pickup', 'out_for_delivery', 'delivered'].includes(s);
    const preparing = any(inProgress);
    const ready = any(s => ['ready_for_pickup', 'out_for_delivery', 'delivered'].includes(s));
    const onTheWay = any(s => ['out_for_delivery', 'delivered'].includes(s));
    const delivered = any(s => s === 'delivered');
    return [
      { key: 'received', label: 'Received', icon: 'receipt_long', done: o.length > 0 },
      { key: 'approved', label: 'Approved', icon: 'thumb_up', done: any(inProgress) },
      { key: 'preparing', label: 'Preparing', icon: 'cooking', done: preparing },
      { key: 'ready', label: 'Ready', icon: 'route', done: ready },
      // Dispatch (home delivery) adds Out for Delivery + Delivered legs;
      // self-takeaway ends on the boxed order; dine-in ends on the served meal.
      ...(isTakeaway && !this.isDispatchTab()
        ? [{ key: 'delivered', label: 'Boxed', icon: 'takeout_dining', done: delivered }]
        : [
            { key: 'on_the_way', label: this.isDispatchTab() ? 'Out for Delivery' : 'On Its Way', icon: 'delivery_dining', done: onTheWay },
            { key: 'delivered', label: 'Delivered', icon: this.isDispatchTab() ? 'package_2' : 'restaurant', done: delivered },
          ]),
    ];
  });

  readonly currentStageKey = computed(() => {
    const s = this.stages();
    for (let i = s.length - 1; i >= 0; i--) {
      if (s[i].done) return s[i].key;
    }
    return s[0]?.key ?? 'received';
  });

  /** Home-delivery order: the customer asked for dispatch, or the backend has
   *  already created a delivery record for this tab. */
  isDispatchTab(): boolean {
    const tab = this.tabData();
    return tab?.pickupMode === 'dispatch' || tab?.delivery != null;
  }

  readonly step = computed((): StatusStep => {
    const tab = this.tabData();
    if (!tab) return 'ordering';
    const status = (s: any) => (s || '').toLowerCase();
    const o = tab.orders;
    const any = (pred: (s: string) => boolean) => o.some(x => pred(status(x.orderStatus)));

    if (o.length > 0 && this.activeOrders().length === 0) return 'declined';

    // Prepaid takeaway is only "paid" once the food has actually been collected.
    // Before that, keep showing Prep/Ready so the customer watches progress even
    // though money already went through.
    const served = this.isServed();
    if (this.moneyTaken()) {
      if (served) return 'paid';
    } else if (served || any(s => s === 'pending_payment_approval')) {
      // Staff can only settle a bill when nothing on it is still being made.
      return 'payment';
    }

    if (any(s => s === 'out_for_delivery')) return 'on_the_way';
    if (any(s => s === 'ready_for_pickup')) return 'ready';
    if (any(s => ['preparing', 'assigned_to_department', 'approved'].includes(s))) return 'preparing';
    return 'pending_approval';
  });

  readonly progressWidth = computed(() => {
    const steps: StatusStep[] = ['pending_approval', 'preparing', 'ready', 'on_the_way', 'payment', 'paid', 'declined'];
    const idx = steps.indexOf(this.step());
    return idx >= 0 ? ((idx + 1) / steps.length) * 100 : 10;
  });

  ngOnInit() {
    const markGesture = () => { this.hasUserGesture = true; };
    const gestureCleanup = () => {
      window.removeEventListener('pointerdown', markGesture);
      window.removeEventListener('keydown', markGesture);
    };
    window.addEventListener('pointerdown', markGesture, { once: true });
    window.addEventListener('keydown', markGesture, { once: true });
    this.gestureCleanup = gestureCleanup;

    const codeParam = this.route.snapshot.paramMap.get('code')?.trim().toUpperCase();
    const tabId = this.cartService.tabId();
    const trackingCode = this.cartService.trackingCode();

    if (codeParam) {
      const branchId =
        this.route.snapshot.queryParamMap.get('branch_id') ??
        this.cartService.branchId() ??
        undefined;
      this.api.getTrackingByCode(codeParam, branchId).subscribe({
        next: (data) => {
          this.loading.set(false);
          if (data.tabId) {
            this.cartService.setSession(data.tabId, codeParam, data.branchId);
            this.startPolling(data.tabId, codeParam);
          }
          this.setTabFromTracking(data);
          if (data.branchId) this.loadAds(data.branchId);
        },
        error: (err) => {
          this.loading.set(false);
          this.error.set(true);
          this.errorMessage.set(
            httpStatus(err) === 404
              ? `We could not find that order. ${TRACKING_CODE_HINT}`
              : (friendlyError(err) as { message?: string }).message || 'Could not load your order. Please try again.',
          );
        },
      });
    } else if (tabId && trackingCode) {
      this.loading.set(false);
      this.startPolling(tabId, trackingCode);
      const branchId = this.cartService.branchId();
      if (branchId) this.loadAds(branchId);
    } else {
      this.loading.set(false);
      this.error.set(true);
      this.errorMessage.set('No active order found. Please scan the QR code to start.');
    }
  }

  ngOnDestroy() {
    if (this.gestureCleanup) this.gestureCleanup();
    this.stopPolling();
    if (this.reviewTimer) clearTimeout(this.reviewTimer);
    this.reviewWatcher.destroy();
    this.pickupWatcherEffect.destroy();
    this.servedWatcher.destroy();
    this.paymentModalWatcher.destroy();
    this.stopPickupAlarm();
    if (this.anim !== undefined) cancelAnimationFrame(this.anim);
    if (this.canvas) {
      this.canvas.remove();
      this.canvas = null;
    }
    if (this.audioCtx && this.audioCtx.state !== 'closed') void this.audioCtx.close();
    this.audioCtx = null;
    if (this.adRotateInterval) {
      clearInterval(this.adRotateInterval);
      this.adRotateInterval = null;
    }
    this.disconnectPaymentSocket();
  }

  private loadAds(branchId: string) {
    this.adsApi.getAds(branchId).subscribe({
      next: (ads) => {
        this.ads.set(ads);
        if (ads.length > 1 && !this.adRotateInterval) {
          this.adRotateInterval = setInterval(() => {
            this.currentAdIndex.update(i => i + 1);
          }, 5000);
        }
      },
      error: () => this.ads.set([]),
    });
  }

  private startPolling(tabId: string, trackingCode: string) {
    this.stopPolling();
    this.polling.set(true);
    this.refresh(tabId, trackingCode, POLL_MS);
    this.restoreCashRequest(tabId, trackingCode);
    this.connectPaymentSocket(tabId, trackingCode);
  }

  /**
   * Fetch the order, then schedule the next fetch. Each failure doubles the
   * wait up to a minute, so a restaurant full of phones on bad Wi-Fi does not
   * hammer the server, and the page always recovers by itself.
   */
  private refresh(tabId: string, trackingCode: string, wait: number) {
    const next = (ms: number) => {
      this.pollTimer = setTimeout(() => {
        // Nobody is looking. Check again shortly without using their data.
        if (document.hidden) next(POLL_MS);
        else this.refresh(tabId, trackingCode, ms);
      }, ms);
    };
    this.pollSub = this.api.getTabStatus(tabId, trackingCode).subscribe({
      next: (data) => {
        const before = this.tabData()?.status;
        this.offline.set(false);
        this.tabData.set(data);
        this.cartService.setCurrency(data.currency);
        if (data.status === 'paid') {
          this.cashPending.set(false);
          // Backup for the live channel, which mobile networks often drop.
          // Reopening an order that was paid earlier is not news.
          if (before && before !== 'paid') this.onPaymentPaid();
        }
        next(POLL_MS);
      },
      error: (err) => {
        if (httpStatus(err) === 404 || httpStatus(err) === 403) {
          this.stopPolling();
          this.error.set(true);
          this.errorMessage.set('This order is no longer active. It may have been completed or cancelled.');
          return;
        }
        this.offline.set(true);
        next(Math.min(wait * 2, POLL_MAX_MS));
      },
    });
  }

  /** After a reload, remember that staff are already coming for the cash. */
  private restoreCashRequest(tabId: string, trackingCode: string) {
    this.paymentSub = this.api.getPaymentStatus(tabId, trackingCode).subscribe({
      next: (res) => this.cashPending.set(res.paymentStatus === 'pending_cash'),
      // Not essential: the guest can still ask again.
      error: () => undefined,
    });
  }

  private stopPolling() {
    if (this.pollTimer) clearTimeout(this.pollTimer);
    this.pollTimer = undefined;
    this.pollSub?.unsubscribe();
    this.paymentSub?.unsubscribe();
    this.polling.set(false);
  }

  private setTabFromTracking(data: any) {
    this.cartService.setCurrency(data.currency);
    const subtotalKobo =
      data.orders?.reduce?.((s: number, o: any) => s + (o.subtotalKobo || 0), 0) || 0;
    const mapped: TabStatusResponse = {
      id: data.tabId,
      tableId: '',
      status: data.tabStatus,
      customerName: '',
      partySize: 1,
      tabType: data.tabType || '',
      trackingCode: '',
      trackingGeneratedAt: data.trackingGeneratedAt,
      openedAt: '',
      currency: data.currency,
      totalKobo: Number(data.totalKobo ?? subtotalKobo),
      subtotalKobo: Number(data.subtotalKobo ?? subtotalKobo),
      serviceChargeKobo: Number(data.serviceChargeKobo ?? 0),
      taxKobo: Number(data.taxKobo ?? 0),
      discountKobo: Number(data.discountKobo ?? 0),
      serviceChargePercent: data.serviceChargePercent == null ? undefined : Number(data.serviceChargePercent),
      taxRatePercent: data.taxRatePercent == null ? undefined : Number(data.taxRatePercent),
      discountPercent: data.discountPercent == null ? undefined : Number(data.discountPercent),
      discountMinOrderAmount: data.discountMinOrderAmount == null ? undefined : Number(data.discountMinOrderAmount),
      discountAward: data.discountAward ?? null,
      orders: (data.orders || []).map((o: any) => ({
        id: o.id,
        menuItemId: o.menuItemId || '',
        menuItemName: o.menuItemName || null,
        quantity: o.quantity,
        subtotalKobo: o.subtotalKobo || 0,
        orderStatus: (o.orderStatus || '').toLowerCase(),
        createdAt: o.createdAt,
      })),
    };
    this.tabData.set(mapped);
  }

  payNow() {
    const tabId = this.cartService.tabId();
    const trackingCode = this.cartService.trackingCode();
    if (!tabId || !trackingCode) return;

    this.initializingPayment.set(true);
    this.api.initializePayment(tabId, trackingCode).pipe(finalize(() => this.initializingPayment.set(false))).subscribe({
      next: (res) => {
        this.paymentInfo.set(res);
        this.cartService.setCurrency(res.currency);
        this.selectedTerminalId.set(null);
        this.connectPaymentSocket(tabId, trackingCode);
      },
      error: (err) => {
        showApiErrorToast(friendlyError(err), 'Could not load the payment options. Please try again.');
      },
    });
  }

  /** If this guest joined the table, record that they are the one paying. */
  private notePaying() {
    const code = this.cartService.trackingCode();
    const guest = code ? savedGuest(code) : null;
    // Staff can still record it, so a failure must not get in the way of paying.
    if (code && guest) this.api.markPaying(code, guest.token).subscribe({ error: () => undefined });
  }

  selectTerminal(id: string) {
    this.selectedTerminalId.set(this.selectedTerminalId() === id ? null : id);
    if (id !== 'cash' && this.selectedTerminalId()) this.notePaying();
    if (id === 'cash' && this.selectedTerminalId() === 'cash') {
      // Tapping cash opens a confirmation modal instead of submitting straight
      // away, so a customer can't accidentally spam the supervisor. Submission
      // only happens once the customer confirms.
      this.showCashModal.set(true);
    }
  }

  confirmRequestCash() {
    this.showCashModal.set(false);
    this.confirmCash();
  }

  cancelRequestCash() {
    this.showCashModal.set(false);
  }

  copiedAccount = signal<string | null>(null);

  copyAccount(accountNumber: string) {
    navigator.clipboard.writeText(accountNumber).then(() => {
      this.copiedAccount.set(accountNumber);
      setTimeout(() => this.copiedAccount.set(null), 2000);
    });
  }

  readonly selectedTerminal = computed<PaymentMethod | null>(() => {
    const id = this.selectedTerminalId();
    if (!id) return null;
    return this.paymentInfo()?.paymentMethods.find(m => m.id === id) ?? null;
  });

  selectedTerminalLabel(): string {
    const id = this.selectedTerminalId();
    if (!id) return '';
    if (id === 'cash') return 'Cash';
    return this.selectedTerminal()?.label || 'POS terminal';
  }

  /** The bill's own discount, as a percentage, only when it really is one. */
  discountPercentLabel(tab: TabStatusResponse): string {
    const percent = tab.discountPercent;
    const isPercentage =
      !!percent && tab.discountKobo === Math.round(((tab.subtotalKobo ?? 0) * percent) / 100);
    return isPercentage ? `(${percent}%)` : '';
  }

  /** Connect to the public realtime channel and wait for a `paymentConfirmed`
   *  push for this tab. The regular refresh also
   *  reports payment, so a dropped connection only makes it slower. Safe to call more than once;
   *  only one socket is ever opened. */
  private connectPaymentSocket(tabId: string, trackingCode: string) {
    if (this.paymentSocket) return;
    // In production `apiUrl` is empty (REST is proxied via Vercel's /api/v1
    // rewrite), so the socket must target the real backend origin directly —
    // Vercel does not proxy /socket.io. Fall back to the backend when apiUrl is blank.
    const base =
      (this.env.apiUrl && this.env.apiUrl.trim()) ||
      'https://serveiq-backend.onrender.com';
    const socket: Socket = io(`${base}/public`, {
      transports: ['websocket'],
      reconnection: true,
    });
    this.paymentSocket = socket;
    socket.on('connect', () =>
      socket.emit('subscribe:tab', { tabId, trackingCode }),
    );
    socket.on('paymentConfirmed', () => {
      this.disconnectPaymentSocket();
      this.onPaymentPaid();
    });
    socket.on('delivery:status', (data: { status?: string; delivery_id?: string }) => {
      // Show the customer's confirm prompt the instant the rider hands the order
      // over, without waiting for the next 8s poll.
      this.patchDeliveryStatus(data?.status, data?.delivery_id);
    });
  }

  private patchDeliveryStatus(status?: string, deliveryId?: string) {
    const tab = this.tabData();
    if (!tab || !tab.delivery) return;
    if (deliveryId && tab.delivery.id !== deliveryId) return;
    if (!status) return;
    this.tabData.set({
      ...tab,
      delivery: { ...tab.delivery, status },
    });
  }

  private disconnectPaymentSocket() {
    if (this.paymentSocket) {
      this.paymentSocket.removeAllListeners();
      this.paymentSocket.disconnect();
      this.paymentSocket = undefined;
    }
  }

  isDeclined(status: string): boolean {
    return status?.toLowerCase().includes('declined');
  }

  statusClass(status: string): string {
    const s = status?.toLowerCase() || '';
    if (s.includes('pending')) return 'status-pending';
    if (s === 'approved') return 'status-approved';
    if (s === 'preparing') return 'status-preparing';
    if (s === 'ready_for_pickup' || s === 'out_for_delivery') return 'status-ready';
    if (s === 'delivered') return 'status-delivered';
    if (s.includes('declined')) return 'status-declined';
    return '';
  }

  formatStatus(status: string): string {
    const s = status?.toLowerCase() || '';
    const labels: Record<string, string> = {
      pending_supervisor_approval: 'Pending',
      pending_payment_approval: 'Awaiting Payment',
      approved: 'Approved',
      preparing: 'Preparing',
      ready_for_pickup: 'Ready',
      out_for_delivery: 'On Its Way',
      delivered: 'Delivered',
      declined: 'Declined',
    };
    return labels[s] || s.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
  }

  get orderStatusLabel(): string {
    if (this.isServed() && !this.moneyTaken()) return 'Delivered, ready to pay';
    const s = this.step();
    if (this.isServed() && this.moneyTaken()) return 'Delivered';
    const labels: Record<string, string> = {
      ordering: 'Ordering',
      pending_approval: 'Pending Approval',
      preparing: 'Being Prepared',
      ready: 'Ready for Pickup',
      on_the_way: 'On Its Way',
      payment: 'Awaiting Payment',
      paid: 'Paid',
      declined: 'Order Not Accepted',
    };
    return labels[s] || s;
  }

  get orderTypeLabel(): string {
    if (this.isDispatchTab()) return 'Home Delivery';
    return this.tabData()?.tabType === 'takeaway' ? 'Takeaway' : 'Dine In';
  }

  get isTakeawayOrder(): boolean {
    return this.tabData()?.tabType === 'takeaway';
  }

  deliveryStatusLabel(status?: string): string {
    const s = (status || '').toLowerCase();
    const labels: Record<string, string> = {
      pending: 'Looking for a rider',
      accepted: 'Rider assigned',
      out_for_delivery: 'On its way',
      handed_over: 'Confirm delivery',
      delivered: 'Delivered',
      cancelled: 'Cancelled',
    };
    return labels[s] || s.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
  }

  deliveryStatusClass(status?: string): string {
    const s = (status || '').toLowerCase();
    if (s === 'delivered') return 'delivered';
    if (s === 'handed_over') return 'handed-over';
    if (s === 'accepted' || s === 'out_for_delivery') return 'accepted';
    if (s === 'cancelled') return 'cancelled';
    return 'pending';
  }

  deliverySubtitle(status?: string): string {
    const s = (status || '').toLowerCase();
    if (s === 'accepted') return 'Your rider has been assigned';
    if (s === 'out_for_delivery') return 'Your rider is on the way';
    if (s === 'handed_over') return 'Your rider has arrived — confirm you got it';
    if (s === 'delivered') return 'Delivered — enjoy your meal!';
    if (s === 'cancelled') return 'Delivery cancelled';
    return 'We are finding a rider for you';
  }

  initialsOf(name: string): string {
    return (name || '')
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map(p => p.charAt(0))
      .join('')
      .toUpperCase();
  }

  get orderStatusIcon(): string {
    if (this.isServed()) return '🎉';
    const s = this.step();
    const icons: Record<string, string> = {
      ordering: '📋',
      pending_approval: '⏳',
      preparing: '👨‍🍳',
      ready: '✅',
      on_the_way: '🛵',
      payment: '💳',
      paid: '🎉',
      declined: '🙏',
    };
    return icons[s] || '📋';
  }
}