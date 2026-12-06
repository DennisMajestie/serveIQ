import { TestBed } from '@angular/core/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { CustomersApiService, ENVIRONMENT_CONFIG } from '@serveiq/shared/data-access';

describe('CustomersApiService', () => {
  let service: CustomersApiService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [HttpClientTestingModule],
      providers: [
        CustomersApiService,
        { provide: ENVIRONMENT_CONFIG, useValue: { apiUrl: 'https://test-api.com' } },
      ],
    });
    service = TestBed.inject(CustomersApiService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  it('lists customers with query params and keeps pagination meta', () => {
    service
      .list({ page: 2, limit: 20, search: 'Ada', status: 'active', source: 'qr', branchId: 'b-1' })
      .subscribe(result => {
        expect(result.data[0].fullName).toBe('Ada Okafor');
        expect(result.meta.total).toBe(1);
        expect(result.meta.totalPages).toBe(1);
      });

    const req = httpMock.expectOne(r => r.url === 'https://test-api.com/api/v1/customers');
    expect(req.request.method).toBe('GET');
    expect(req.request.params.get('page')).toBe('2');
    expect(req.request.params.get('limit')).toBe('20');
    expect(req.request.params.get('search')).toBe('Ada');
    expect(req.request.params.get('status')).toBe('active');
    expect(req.request.params.get('source')).toBe('qr');
    expect(req.request.params.get('branch_id')).toBe('b-1');
    req.flush({
      success: true,
      data: {
        data: [{ id: 'c-1', full_name: 'Ada Okafor' }],
        meta: { total: 1, page: 2, limit: 20, total_pages: 1 },
      },
    });
  });

  it('gets a customer profile by id', () => {
    service.getProfile('c-1').subscribe(result => {
      expect(result.customer.id).toBe('c-1');
    });

    const req = httpMock.expectOne('https://test-api.com/api/v1/customers/c-1');
    expect(req.request.method).toBe('GET');
    req.flush({ success: true, data: { customer: { id: 'c-1' } } });
  });

  it('registers a customer through the public endpoint with snake_case fields', () => {
    service
      .register({
        fullName: 'Ada Okafor',
        phoneNumber: '+2348012345678',
        email: 'ada@example.com',
        marketingConsent: true,
        referralCode: 'REF123',
        branchId: 'b-1',
        source: 'qr',
      })
      .subscribe(result => {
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
    req.flush({ success: true, data: { customer: { id: 'c-1' }, accessToken: 'signed-token' } });
  });

  it('sends the customer token to the me endpoint', () => {
    service.me('signed-token').subscribe(result => {
      expect(result.customer.id).toBe('c-1');
    });

    const req = httpMock.expectOne('https://test-api.com/api/v1/public/customers/me');
    expect(req.request.method).toBe('GET');
    expect(req.request.headers.get('x-customer-token')).toBe('signed-token');
    req.flush({ success: true, data: { customer: { id: 'c-1' } } });
  });

  it('updates a profile and consent', () => {
    service.update('c-1', { fullName: 'Ada Okafor' }).subscribe();
    const updateReq = httpMock.expectOne('https://test-api.com/api/v1/customers/c-1');
    expect(updateReq.request.method).toBe('PATCH');
    expect(updateReq.request.body).toEqual({ full_name: 'Ada Okafor' });
    updateReq.flush({ success: true, data: { customer: { id: 'c-1' } } });

    service.setConsent('c-1', { marketingConsent: false }).subscribe();
    const consentReq = httpMock.expectOne('https://test-api.com/api/v1/customers/c-1/consent');
    expect(consentReq.request.method).toBe('PATCH');
    expect(consentReq.request.body).toEqual({ marketing_consent: false });
    consentReq.flush({ success: true, data: { customer: { id: 'c-1' } } });
  });
});
