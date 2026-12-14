import { ChangeDetectionStrategy, Component, EventEmitter, Input, OnInit, Output, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { CustomerProfile } from '@serveiq/shared/models';
import { CustomerApiService } from '../../../services/customer-api.service';

export interface CustomerRegisterFailure {
  status?: number;
  message: string;
}

@Component({
  selector: 'app-customer-register-form',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './customer-register-form.component.html',
  styleUrls: ['./customer-register-form.component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class CustomerRegisterFormComponent implements OnInit {
  private api = inject(CustomerApiService);

  @Input() branchId = '';
  @Input() source = 'qr';
  @Input() referralCode = '';
  @Input() requireBirthday = false;
  @Input() showBirthday = false;
  @Input() prefillName = '';
  @Input() defaultConsent = false;
  @Input() submitLabel = 'Join rewards';
  @Input() consentLabel = 'Send me occasional offers and updates';

  @Output() registered = new EventEmitter<CustomerProfile & { accessToken: string }>();
  @Output() failed = new EventEmitter<CustomerRegisterFailure>();

  readonly maxBirthdayDate = new Date().toISOString().slice(0, 10);
  submitting = signal(false);
  error = signal('');
  fullName = signal('');
  phoneNumber = signal('');
  email = signal('');
  dateOfBirth = signal('');
  marketingConsent = signal(false);

  ngOnInit() {
    this.fullName.set(this.prefillName);
    this.marketingConsent.set(this.defaultConsent);
  }

  submit() {
    const fullName = this.fullName().trim();
    const phoneNumber = this.phoneNumber().trim();
    const dob = this.dateOfBirth();

    const invalidDob = !!dob && dob > this.maxBirthdayDate;
    if (!fullName || !phoneNumber || (this.requireBirthday && !dob) || invalidDob) {
      this.error.set(
        this.requireBirthday
          ? 'Please add your name, phone number and a valid date of birth.'
          : invalidDob
            ? 'Please enter a valid date of birth or leave it blank.'
            : 'Enter your name and phone number to continue.',
      );
      return;
    }

    this.error.set('');
    this.submitting.set(true);
    this.api.registerCustomer({
      fullName,
      phoneNumber,
      dateOfBirth: (this.requireBirthday || this.showBirthday) ? (dob || undefined) : undefined,
      email: this.email().trim() || undefined,
      marketingConsent: this.marketingConsent(),
      referralCode: this.referralCode || undefined,
      branchId: this.branchId || undefined,
      source: this.source,
    }).subscribe({
      next: (res) => {
        if (res?.accessToken) this.api.setCustomerToken(res.accessToken);
        this.submitting.set(false);
        this.registered.emit(res);
      },
      error: (err) => {
        this.submitting.set(false);
        const status: number | undefined = err?.status ?? err?.statusCode;
        const body = err?.error ?? err;
        const metaMessage = body?.meta?.message;
        const raw = err?.serverMessage
          ?? (Array.isArray(metaMessage) ? metaMessage[0] : metaMessage)
          ?? body?.message
          ?? err?.message;
        const message = status === 409
          ? 'This phone number is already registered.'
          : (typeof raw === 'string' && raw ? raw : 'Could not register right now. Please try again.');
        this.error.set(message);
        this.failed.emit({ status, message });
      },
    });
  }
}
