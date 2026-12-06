import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { CustomerProfile } from '@serveiq/shared/models';
import { CustomerApiService } from '../services/customer-api.service';

@Component({
  selector: 'app-customer-rewards',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './customer-rewards.component.html',
  styleUrls: ['./customer-rewards.component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class CustomerRewardsComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private customerApi = inject(CustomerApiService);

  profile = signal<CustomerProfile | null>(null);
  loading = signal(true);
  submitting = signal(false);
  error = signal('');
  copied = signal(false);

  branchId = signal('');
  fullName = signal('');
  phoneNumber = signal('');
  email = signal('');
  marketingConsent = signal(false);
  referralCode = signal('');

  ngOnInit() {
    this.branchId.set(
      this.route.snapshot.paramMap.get('branchId') ||
        sessionStorage.getItem('serveiq_branch_id') ||
        ''
    );
    this.referralCode.set(this.route.snapshot.queryParamMap.get('ref') || '');

    const token = this.customerApi.getCustomerToken();
    if (!token) {
      this.loading.set(false);
      return;
    }
    this.customerApi.getCustomerProfile(token).subscribe({
      next: profile => {
        this.profile.set(profile);
        this.loading.set(false);
      },
      error: () => {
        this.customerApi.clearCustomerToken();
        this.error.set('Your rewards session expired. Please sign in again.');
        this.loading.set(false);
      },
    });
  }

  register() {
    this.error.set('');
    if (!this.fullName().trim() || !this.phoneNumber().trim()) {
      this.error.set('Enter your name and phone number to continue.');
      return;
    }
    this.submitting.set(true);
    this.customerApi
      .registerCustomer({
        fullName: this.fullName().trim(),
        phoneNumber: this.phoneNumber().trim(),
        email: this.email().trim() || undefined,
        marketingConsent: this.marketingConsent(),
        referralCode: this.referralCode() || undefined,
        branchId: this.branchId() || undefined,
        source: 'qr',
      })
      .subscribe({
        next: response => {
          this.customerApi.setCustomerToken(response.accessToken);
          this.profile.set(response);
          this.submitting.set(false);
        },
        error: () => {
          this.error.set('Could not register right now. Please try again.');
          this.submitting.set(false);
        },
      });
  }

  signOut() {
    this.customerApi.clearCustomerToken();
    this.profile.set(null);
    this.error.set('');
    this.fullName.set('');
    this.phoneNumber.set('');
    this.email.set('');
    this.marketingConsent.set(false);
  }

  async copyReferral() {
    const code = this.profile()?.customer.referralCode;
    if (!code || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(code);
      this.copied.set(true);
      setTimeout(() => this.copied.set(false), 2000);
    } catch {
      this.copied.set(false);
    }
  }

  formatKobo(kobo: number): string {
    return `₦${((kobo || 0) / 100).toLocaleString('en-NG', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  }

  formatDate(value?: string | null): string {
    if (!value) return '—';
    return new Date(value).toLocaleDateString('en-NG');
  }
}
