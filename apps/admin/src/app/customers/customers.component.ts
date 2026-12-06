import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import Swal from 'sweetalert2';
import { PermissionService } from '../core/permission.service';
import {
  CustomersApiService,
  BranchesApiService,
} from '@serveiq/shared/data-access';
import { Customer, CustomerQuery } from '@serveiq/shared/models';

@Component({
  selector: 'app-customers',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './customers.component.html',
  styleUrls: ['./customers.component.scss'],
})
export class CustomersComponent implements OnInit {
  private api = inject(CustomersApiService);
  private branchesApi = inject(BranchesApiService);
  private router = inject(Router);
  protected permissions = inject(PermissionService);

  customers = signal<Customer[]>([]);
  branches = signal<any[]>([]);
  branchId = signal('');
  search = signal('');
  status = signal('');
  page = signal(1);
  meta = signal({ total: 0, page: 1, limit: 20, totalPages: 0 });
  loading = signal(true);

  ngOnInit() {
    this.branchId.set(
      localStorage.getItem('branchId') || localStorage.getItem('activeBranchId') || ''
    );
    this.loadBranches();
    this.load();
  }

  async loadBranches() {
    try {
      const list = await this.branchesApi.list().toPromise();
      this.branches.set(list ?? []);
    } catch {
      /* non-critical */
    }
  }

  onBranchChange(event: Event) {
    this.branchId.set((event.target as HTMLSelectElement).value);
    this.page.set(1);
    this.load();
  }

  onSearch(event: Event) {
    this.search.set((event.target as HTMLInputElement).value.trim());
    this.page.set(1);
    this.load();
  }

  applyFilter() {
    this.page.set(1);
    this.load();
  }

  async load() {
    this.loading.set(true);
    const query: CustomerQuery = {
      page: this.page(),
      limit: 20,
      branchId: this.branchId() || undefined,
      search: this.search() || undefined,
      status: this.status() || undefined,
    };
    try {
      const res = await this.api.list(query).toPromise();
      this.customers.set(res?.data ?? []);
      if (res?.meta) this.meta.set(res.meta);
    } catch (err: any) {
      Swal.fire({
        icon: 'error',
        title: 'Load failed',
        text: err?.serverMessage || err?.message || 'Could not load customers',
      });
    } finally {
      this.loading.set(false);
    }
  }

  changePage(delta: number) {
    const next = this.page() + delta;
    if (next < 1 || next > (this.meta().totalPages || 1)) return;
    this.page.set(next);
    this.load();
  }

  openProfile(customer: Customer) {
    this.router.navigate(['/app/customers', customer.id]);
  }

  async register() {
    const { value, isConfirmed } = await Swal.fire({
      title: 'Register customer',
      html: `
        <input id="cw-name" class="swal2-input" placeholder="Full name" autocomplete="name">
        <input id="cw-phone" class="swal2-input" placeholder="Phone number" type="tel" autocomplete="tel">
        <input id="cw-email" class="swal2-input" placeholder="Email (optional)" type="email" autocomplete="email">
        <label style="display:flex;gap:8px;align-items:center;text-align:left;margin-top:8px">
          <input id="cw-consent" type="checkbox"> Receive marketing messages
        </label>
      `,
      focusConfirm: false,
      showCancelButton: true,
      preConfirm: () => {
        const fullName = (document.getElementById('cw-name') as HTMLInputElement)?.value.trim();
        const phoneNumber = (document.getElementById('cw-phone') as HTMLInputElement)?.value.trim();
        const email = (document.getElementById('cw-email') as HTMLInputElement)?.value.trim();
        const marketingConsent = (document.getElementById('cw-consent') as HTMLInputElement)?.checked;
        if (!fullName || !phoneNumber) {
          Swal.showValidationMessage('Name and phone are required');
          return false;
        }
        return { fullName, phoneNumber, email: email || undefined, marketingConsent: !!marketingConsent };
      },
    });
    if (!isConfirmed || !value) return;
    try {
      await this.api.create(value).toPromise();
      Swal.fire({ icon: 'success', title: 'Customer registered', timer: 1500, showConfirmButton: false });
      this.load();
    } catch (err: any) {
      Swal.fire({
        icon: 'error',
        title: 'Failed to register',
        text: err?.serverMessage || err?.message || 'Could not register customer',
      });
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
