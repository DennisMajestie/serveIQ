import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import Swal from 'sweetalert2';
import { PermissionService } from '../core/permission.service';
import { CustomersApiService } from '@serveiq/shared/data-access';
import {
  CustomerProfile,
  UpdateConsentRequest,
  UpdateCustomerRequest,
} from '@serveiq/shared/models';

@Component({
  selector: 'app-customer-profile',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './customer-profile.component.html',
  styleUrls: ['./customer-profile.component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class CustomerProfileComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private api = inject(CustomersApiService);
  protected permissions = inject(PermissionService);

  profile = signal<CustomerProfile | null>(null);
  loading = signal(true);
  error = signal('');
  savingConsent = signal(false);
  editing = signal(false);
  editName = signal('');
  editEmail = signal('');

  ngOnInit() {
    const id = this.route.snapshot.paramMap.get('id');
    if (!id) {
      this.error.set('Missing customer id');
      this.loading.set(false);
      return;
    }
    this.load(id);
  }

  async load(id: string) {
    this.loading.set(true);
    this.error.set('');
    try {
      const data = await this.api.getProfile(id).toPromise();
      this.profile.set(data ?? null);
      this.editName.set(data?.customer.fullName ?? '');
      this.editEmail.set(data?.customer.email ?? '');
    } catch (err: any) {
      this.error.set(err?.serverMessage || err?.message || 'Could not load customer profile');
    } finally {
      this.loading.set(false);
    }
  }

  goBack() {
    this.router.navigate(['/app/customers']);
  }

  startEditing() {
    this.editing.set(true);
  }

  cancelEditing() {
    const current = this.profile();
    this.editName.set(current?.customer.fullName ?? '');
    this.editEmail.set(current?.customer.email ?? '');
    this.editing.set(false);
  }

  async saveProfile() {
    const current = this.profile();
    if (!current || !this.editName().trim()) return;
    const payload: UpdateCustomerRequest = {
      fullName: this.editName().trim(),
      email: this.editEmail().trim() || undefined,
    };
    try {
      const data = await this.api.update(current.customer.id, payload).toPromise();
      this.profile.set(data ?? current);
      this.editing.set(false);
      Swal.fire({ icon: 'success', title: 'Profile updated', timer: 1400, showConfirmButton: false });
    } catch (err: any) {
      Swal.fire({
        icon: 'error',
        title: 'Update failed',
        text: err?.serverMessage || err?.message || 'Could not update customer',
      });
    }
  }

  async toggleConsent() {
    const current = this.profile();
    if (!current) return;
    const payload: UpdateConsentRequest = {
      marketingConsent: !current.consent.marketingConsent,
    };
    this.savingConsent.set(true);
    try {
      const data = await this.api.setConsent(current.customer.id, payload).toPromise();
      this.profile.set(data ?? current);
    } catch (err: any) {
      Swal.fire({
        icon: 'error',
        title: 'Consent update failed',
        text: err?.serverMessage || err?.message || 'Could not update consent',
      });
    } finally {
      this.savingConsent.set(false);
    }
  }

  async copyReferral() {
    const code = this.profile()?.customer.referralCode;
    if (!code || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(code);
      Swal.fire({ icon: 'success', title: 'Referral code copied', timer: 1200, showConfirmButton: false });
    } catch {
      Swal.fire({ icon: 'info', title: 'Referral code', text: code });
    }
  }

  formatKobo(kobo: number): string {
    return `₦${((kobo || 0) / 100).toLocaleString('en-NG', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  }

  formatDate(value?: string | Date | null): string {
    if (!value) return '—';
    return new Date(value).toLocaleDateString('en-NG');
  }
}
