import { Component, inject, signal, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { CartService } from '../services/cart.service';
import { CustomerApiService } from '../services/customer-api.service';
import { CallWaiterComponent } from '../call-waiter/call-waiter.component';
import { showApiErrorToast } from '@serveiq/shared/data-access';
import { requestChoices } from '@serveiq/shared/models';
import { SpecialRequestComponent } from '@serveiq/shared/ui';
import { friendlyError, httpStatus } from '../shared/guest';

@Component({
  selector: 'app-cart-page',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, CallWaiterComponent, SpecialRequestComponent],
  templateUrl: './cart-page.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrls: ['./cart-page.component.scss'],
})
export class CartPageComponent {
  cartService = inject(CartService);
  private api = inject(CustomerApiService);
  private router = inject(Router);

  protected readonly requestChoices = requestChoices;

  placing = false;
  placed = false;
  customerName = '';
  partySize = 1;
  showTypeModal = signal(false);
  showPickupModal = signal(false);
  showConfirmModal = signal(false);
  selectedType = signal<'dine_in' | 'takeaway'>(this.cartService.orderType() ?? 'dine_in');

  incrementPartySize(): void {
    this.partySize = Math.min(20, this.partySize + 1);
  }

  decrementPartySize(): void {
    this.partySize = Math.max(1, this.partySize - 1);
  }

  // ── Dispatch (home delivery) ──────────────────────────────────────────────
  pickupMode = signal<'self' | 'dispatch'>(this.cartService.pickupMode() ?? 'self');
  deliveryName = '';
  deliveryPhone = '';
  deliveryAddress = '';
  deliveryNotes = '';

  get orderType() {
    return this.cartService.orderType();
  }

  get deliveryEnabled() {
    return this.cartService.deliveryEnabled();
  }

  get showFulfillment() {
    return this.deliveryEnabled &&
      (this.selectedType() === 'takeaway' || !this.cartService.orderType());
  }

  get deliveryFeeKobo() {
    return this.pickupMode() === 'dispatch' && this.selectedType() === 'takeaway'
      ? this.cartService.deliveryFeeKobo()
      : 0;
  }

  get subtotalKobo() {
    return this.cartService.items().reduce((sum, i) => sum + i.priceKobo * i.quantity, 0);
  }

  get vatKobo() {
    return Math.round(this.subtotalKobo * this.cartService.taxRate() / 100);
  }

  get serviceChargeKobo() {
    return Math.round(this.subtotalKobo * this.cartService.serviceChargePercent() / 100);
  }

  get totalKobo() {
    return this.subtotalKobo + this.vatKobo + this.serviceChargeKobo + this.deliveryFeeKobo;
  }

  get taxRate() {
    return this.cartService.taxRate();
  }

  get serviceChargePercent() {
    return this.cartService.serviceChargePercent();
  }

  openTypeModal() {
    this.showPickupModal.set(false);
    this.showTypeModal.set(true);
  }

  onPlaceOrder() {
    if (this.cartService.orderType()) {
      this.showConfirmModal.set(true);
    } else {
      this.showPickupModal.set(false);
      this.showTypeModal.set(true);
    }
  }

  confirmType(type: 'dine_in' | 'takeaway') {
    // Takeaway with delivery enabled: ask Self Pickup vs Home Delivery first.
    if (type === 'takeaway' && this.deliveryEnabled) {
      this.showPickupModal.set(true);
      return;
    }
    this.finishType(type, null);
  }

  confirmPickup(mode: 'self' | 'dispatch') {
    this.finishType('takeaway', mode);
  }

  private finishType(type: 'dine_in' | 'takeaway', pickup: 'self' | 'dispatch' | null) {
    this.showPickupModal.set(false);
    this.showTypeModal.set(false);
    this.selectedType.set(type);
    this.cartService.setOrderType(type);
    if (pickup) {
      this.pickupMode.set(pickup);
      this.cartService.setPickupMode(pickup);
    }
    if (type === 'dine_in' && !this.cartService.tableId() && !this.cartService.tabId()) {
      showApiErrorToast({ message: 'No table selected. Please scan the QR code at your table.' }, 'Table not found');
      return;
    }
    this.showConfirmModal.set(true);
  }

  confirmPlaceOrder() {
    if (this.pickupMode() === 'dispatch') {
      if (!this.deliveryPhone.trim() || !this.deliveryAddress.trim()) {
        showApiErrorToast(
          { message: 'Phone number and delivery address are required for home delivery' },
          'Delivery details missing',
        );
        return;
      }
      this.cartService.setPickupMode('dispatch');
      this.cartService.setDeliveryDetails({
        fullName: this.deliveryName.trim() || undefined,
        phone: this.deliveryPhone.trim(),
        address: this.deliveryAddress.trim(),
        notes: this.deliveryNotes.trim() || undefined,
      });
    } else {
      this.cartService.setPickupMode('self');
      this.cartService.setDeliveryDetails(null);
    }
    this.showConfirmModal.set(false);
    this.placeOrder();
  }

  placeOrder(tabType?: 'dine_in' | 'takeaway') {
    if (this.placing || this.cartService.items().length === 0) return;

    const branchId = this.cartService.branchId();
    if (!branchId) {
      showApiErrorToast({ message: 'No branch selected' }, 'Session expired. Please reload the menu.');
      return;
    }

    const effectiveType = tabType || this.cartService.orderType() || 'dine_in';
    this.placing = true;
    const existingTabId = this.cartService.tabId();
    const existingCode = this.cartService.trackingCode();

    const doPlaceOrders = (tabId: string, trackingCode: string) => {
      const items = this.cartService.items().map(i => ({
        menu_item_id: i.menuItemId,
        quantity: i.quantity,
        notes: i.notes || undefined,
      }));
      const meta: any = {
        branch_id: branchId,
        client_order_key: this.cartService.orderAttemptKey(),
      };
      if (this.customerName) meta.customer_name = this.customerName;
      if (this.partySize) meta.party_size = this.partySize;
      if (effectiveType === 'takeaway') {
        const mode = this.pickupMode();
        meta.pickup_mode = mode;
        if (mode === 'dispatch') {
          meta.delivery_details = {
            full_name: this.deliveryName.trim() || undefined,
            phone: this.deliveryPhone.trim(),
            address: this.deliveryAddress.trim(),
            notes: this.deliveryNotes.trim() || undefined,
          };
        }
      }

      this.api.placeOrder(tabId, trackingCode, items, meta).subscribe({
        next: () => {
          this.placed = true;
          this.cartService.clearCart();
          this.router.navigate(['/public/status']);
        },
        error: (err) => {
          showApiErrorToast(friendlyError(err), 'Your order was not placed. Please try again.');
          this.placing = false;
        },
      });
    };

    if (existingTabId && existingCode) {
      // Verify the stored tab is still open before reusing it. sessionStorage
      // keeps the tab across page visits, so a paid/closed tab from an earlier
      // order would otherwise be reused and fail with "Tab is not open".
      this.api.getTabStatus(existingTabId, existingCode).subscribe({
        next: (tab) => {
          if (tab?.status === 'open') {
            doPlaceOrders(existingTabId, existingCode);
          } else {
            this.cartService.clearTabSession();
            this.openFreshTab(effectiveType, branchId, doPlaceOrders);
          }
        },
        error: (err) => {
          // Only start over when the server says this order is gone. On a bad
          // connection the last attempt may have arrived, and a fresh order
          // would send the food twice.
          if ([400, 403, 404].includes(httpStatus(err))) {
            this.cartService.clearTabSession();
            this.openFreshTab(effectiveType, branchId, doPlaceOrders);
            return;
          }
          showApiErrorToast(friendlyError(err), 'Your order was not placed. Please try again.');
          this.placing = false;
        },
      });
    } else {
      this.openFreshTab(effectiveType, branchId, doPlaceOrders);
    }
  }

  private openFreshTab(
    effectiveType: 'dine_in' | 'takeaway',
    branchId: string,
    doPlaceOrders: (tabId: string, trackingCode: string) => void,
  ) {
    const tableId = effectiveType === 'dine_in' ? (this.cartService.tableId() || undefined) : undefined;
    const pickupMode = effectiveType === 'takeaway' ? this.pickupMode() : 'self';
    const deliveryDetails = pickupMode === 'dispatch'
      ? {
          full_name: this.deliveryName.trim() || undefined,
          phone: this.deliveryPhone.trim(),
          address: this.deliveryAddress.trim(),
          notes: this.deliveryNotes.trim() || undefined,
        }
      : undefined;
    this.api.openTab(branchId, tableId, this.customerName || undefined, this.partySize, effectiveType, pickupMode, deliveryDetails).subscribe({
      next: (tab) => {
        this.cartService.setSession(tab.id, tab.trackingCode, branchId);
        doPlaceOrders(tab.id, tab.trackingCode);
      },
      error: (err) => {
        showApiErrorToast(friendlyError(err), 'Your order was not placed. Please try again.');
        this.placing = false;
      },
    });
  }
}