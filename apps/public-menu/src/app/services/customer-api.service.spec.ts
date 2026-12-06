import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ENVIRONMENT_CONFIG } from '@serveiq/shared/data-access';
import {
  CUSTOMER_TOKEN_KEY,
  CustomerApiService,
} from './customer-api.service';

describe('CustomerApiService', () => {
  let service: CustomerApiService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        CustomerApiService,
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ENVIRONMENT_CONFIG, useValue: { apiUrl: 'https://test-api.com' } },
      ],
    });
    service = TestBed.inject(CustomerApiService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
    localStorage.clear();
  });

  it('registers a customer and returns the signed token', () => {
    service
      .registerCustomer({
        fullName: 'Ada Okafor',
        phoneNumber: '+2348012345678',
        email: 'ada@example.com',
        marketingConsent: true,
        referralCode: 'REF123',
        branchId: 'b-1',
        source: 'qr',
      })
      .subscribe(result => {
        expect(result.customer.id).toBe('c-1');
        expect(result.accessToken).toBe('signed-token');
      });

    const req = httpMock.expectOne('https://test-api.com/api/v1/public/customers/register');
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toMatchObject({
      full_name: 'Ada Okafor',
      phone_number: '+2348012345678',
      email: 'ada@example.com',
      marketing_consent: true,
      referral_code: 'REF123',
      branch_id: 'b-1',
      source: 'qr',
    });
    req.flush({
      success: true,
      data: { customer: { id: 'c-1' }, access_token: 'signed-token' },
    });
  });

  it('gets the current profile with the x-customer-token header', () => {
    service.getCustomerProfile('signed-token').subscribe(result => {
      expect(result.customer.id).toBe('c-1');
      expect(result.stats.pointsBalance).toBe(40);
    });

    const req = httpMock.expectOne('https://test-api.com/api/v1/public/customers/me');
    expect(req.request.method).toBe('GET');
    expect(req.request.headers.get('x-customer-token')).toBe('signed-token');
    req.flush({
      success: true,
      data: {
        customer: { id: 'c-1' },
        stats: { points_balance: 40 },
      },
    });
  });

  it('stores, reads and clears the customer token', () => {
    expect(service.getCustomerToken()).toBeNull();
    service.setCustomerToken('signed-token');
    expect(localStorage.getItem(CUSTOMER_TOKEN_KEY)).toBe('signed-token');
    expect(service.getCustomerToken()).toBe('signed-token');
    service.clearCustomerToken();
    expect(service.getCustomerToken()).toBeNull();
  });
});
