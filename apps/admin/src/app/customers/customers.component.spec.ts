import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { of } from 'rxjs';
import { CustomersComponent } from './customers.component';
import { BranchesApiService, CustomersApiService } from '@serveiq/shared/data-access';
import { PermissionService } from '../core/permission.service';

describe('CustomersComponent', () => {
  let component: CustomersComponent;
  let fixture: any;
  let api: any;
  let router: any;
  let permissions: any;

  const customer = {
    id: 'c-1',
    businessId: 'b-1',
    originBranchId: 'br-1',
    fullName: 'Ada Okafor',
    phoneNumber: '+2348012345678',
    phoneLast4: '5678',
    customerCode: 'CU-1',
    referralCode: 'REF-1',
    status: 'active',
    source: 'qr',
    registeredAt: '2026-01-01T00:00:00Z',
    createdAt: '2026-01-01T00:00:00Z',
  };

  beforeEach(async () => {
    localStorage.clear();
    localStorage.setItem('branchId', 'br-1');

    api = {
      list: vi.fn().mockReturnValue(
        of({
          data: [customer],
          meta: { total: 1, page: 1, limit: 20, totalPages: 1 },
        }),
      ),
    };
    router = { navigate: vi.fn() };
    permissions = { hasPermission: vi.fn().mockReturnValue(true) };

    await TestBed.configureTestingModule({
      imports: [CustomersComponent],
      providers: [
        { provide: CustomersApiService, useValue: api },
        { provide: BranchesApiService, useValue: { list: vi.fn().mockReturnValue(of([])) } },
        { provide: PermissionService, useValue: permissions },
        { provide: Router, useValue: router },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(CustomersComponent);
    component = fixture.componentInstance;
  });

  afterEach(() => localStorage.clear());

  it('loads customers for the active branch', async () => {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(api.list).toHaveBeenCalledWith(
      expect.objectContaining({ page: 1, limit: 20, branchId: 'br-1' }),
    );
    expect(component.customers()).toHaveLength(1);
    expect(component.customers()[0].fullName).toBe('Ada Okafor');
    expect(component.meta().total).toBe(1);
    expect(component.loading()).toBe(false);
  });

  it('passes search and status filters to the API', async () => {
    component.search.set('Ada');
    component.status.set('active');
    await component.load();

    expect(api.list).toHaveBeenLastCalledWith(
      expect.objectContaining({ search: 'Ada', status: 'active' }),
    );
  });

  it('opens the customer profile on row click', () => {
    component.openProfile(customer as any);
    expect(router.navigate).toHaveBeenCalledWith(['/app/customers', 'c-1']);
  });

  it('changes page within bounds', async () => {
    component.meta.set({ total: 40, page: 1, limit: 20, totalPages: 2 });
    component.changePage(1);
    await fixture.whenStable();

    expect(component.page()).toBe(2);
    expect(api.list).toHaveBeenLastCalledWith(expect.objectContaining({ page: 2 }));

    component.changePage(1);
    expect(component.page()).toBe(2);
  });

  it('hides the register button without manage_customers permission', async () => {
    permissions.hasPermission.mockReturnValue(false);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const buttons: HTMLButtonElement[] = Array.from(
      fixture.nativeElement.querySelectorAll('button'),
    );
    expect(buttons.some(button => button.textContent?.includes('Register Customer'))).toBe(false);
  });

  it('formats kobo and dates for display', () => {
    expect(component.formatKobo(10000)).toBe('₦100.00');
    expect(component.formatDate(null)).toBe('—');
  });
});
