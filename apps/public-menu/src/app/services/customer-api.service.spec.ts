import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ENVIRONMENT_CONFIG } from '@serveiq/shared/data-access';
import { CustomerApiService } from './customer-api.service';

describe('CustomerApiService', () => {
  let service: CustomerApiService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    sessionStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ENVIRONMENT_CONFIG, useValue: { apiUrl: 'https://test-api.com' } },
      ],
    });
    service = TestBed.inject(CustomerApiService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  it('proves it is the same device when calling, checking and cancelling a waiter', () => {
    service.callWaiter('b-1', 't-1').subscribe();
    const call = httpMock.expectOne((r) => r.url.includes('/waiter-calls?branchId=b-1'));
    const session = call.request.body.customerSessionId;
    expect(session).toMatch(/^[0-9a-f]{32}$/);
    call.flush({ data: {} });

    service.getWaiterCallByTable('t-1').subscribe();
    httpMock.expectOne((r) => r.url.endsWith(`/waiter-calls/table/t-1?sessionId=${session}`)).flush({ data: null });

    service.cancelWaiterCallByTable('t-1').subscribe();
    const cancel = httpMock.expectOne((r) => r.url.endsWith('/waiter-calls/table/t-1/cancel'));
    expect(cancel.request.body).toEqual({ customerSessionId: session });
    cancel.flush({ data: {} });
  });
});
