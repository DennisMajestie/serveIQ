import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { of, throwError } from 'rxjs';
import Swal from 'sweetalert2';
import { CustomerProfileComponent } from './customer-profile.component';
import { CustomersApiService } from '@serveiq/shared/data-access';
import { PermissionService } from '../core/permission.service';

describe('CustomerProfileComponent', () => {
  let component: CustomerProfileComponent;
  let fixture: any;
  let api: any;
  let permissions: any;
  let router: any;

  const profile = {
    customer: {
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
    },
    consent: { marketingConsent: true, source: 'qr' },
    stats: {
      totalVisits: 2,
      totalSpendKobo: 10000,
      lastVisitAt: '2026-02-01T00:00:00Z',
      pointsBalance: 40,
      availableRewards: 1,
    },
    visits: [],
    bills: [],
    activity: [],
  };

  beforeEach(async () => {
    api = {
      getProfile: vi.fn().mockReturnValue(of(profile)),
      update: vi.fn().mockReturnValue(of(profile)),
      setConsent: vi.fn().mockReturnValue(of(profile)),
    };
    permissions = { hasPermission: vi.fn().mockReturnValue(true) };
    router = { navigate: vi.fn() };

    await TestBed.configureTestingModule({
      imports: [CustomerProfileComponent],
      providers: [
        { provide: CustomersApiService, useValue: api },
        { provide: PermissionService, useValue: permissions },
        { provide: Router, useValue: router },
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { paramMap: convertToParamMap({ id: 'c-1' }) } },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(CustomerProfileComponent);
    component = fixture.componentInstance;
  });

  afterEach(() => vi.restoreAllMocks());

  it('loads the profile from the route id', async () => {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(api.getProfile).toHaveBeenCalledWith('c-1');
    expect(component.loading()).toBe(false);
    expect(component.profile()?.customer.fullName).toBe('Ada Okafor');
    expect(component.editName()).toBe('Ada Okafor');
  });

  it('shows an error when the profile cannot be loaded', async () => {
    api.getProfile.mockReturnValue(throwError(() => new Error('boom')));
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(component.loading()).toBe(false);
    expect(component.error()).toBe('boom');
  });

  it('toggles marketing consent through the API', async () => {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    await component.toggleConsent();

    expect(api.setConsent).toHaveBeenCalledWith('c-1', { marketingConsent: false });
  });

  it('saves profile edits', async () => {
    vi.spyOn(Swal, 'fire').mockResolvedValue({} as any);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    component.startEditing();
    component.editName.set('Ada Nwosu');
    await component.saveProfile();

    expect(api.update).toHaveBeenCalledWith('c-1', {
      fullName: 'Ada Nwosu',
      email: undefined,
    });
    expect(component.editing()).toBe(false);
  });

  it('hides edit controls without manage_customers permission', async () => {
    permissions.hasPermission.mockReturnValue(false);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const buttons: HTMLButtonElement[] = Array.from(
      fixture.nativeElement.querySelectorAll('button'),
    );
    expect(buttons.some(button => button.textContent?.includes('Edit profile'))).toBe(false);
  });

  it('navigates back to the customer list', () => {
    component.goBack();
    expect(router.navigate).toHaveBeenCalledWith(['/app/customers']);
  });
});
