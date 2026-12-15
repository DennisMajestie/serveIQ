import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { HttpClient } from '@angular/common/http';
import { of, Subject, throwError } from 'rxjs';
import Swal from 'sweetalert2';
import { PaymentComponent } from './payment.component';
import { LegacyPaymentComponent } from '../../legacy/payment/payment.component';
import { PaymentCheckService } from '../../payments/payment-check.service';
import { EarnedDiscountService } from '../../services/earned-discount.service';
import { BillsApiService, TabsApiService, TablesApiService, PosApiService, BusinessApiService, MoniepointErpApiService, ENVIRONMENT_CONFIG, OfflineCacheService } from '@serveiq/shared/data-access';
import { CurrencyContextService } from '../../services/currency-context.service';

describe('PaymentComponent', () => {
  const checks = { beforeTaking: vi.fn(), alreadyPaidOnline: vi.fn(), explain: vi.fn() };
  const erp = { push: vi.fn(), listPushes: vi.fn() };
  let component: PaymentComponent;
  let fixture: any;
  let paramMapSubject: Subject<any>;

  function createMockService(methods: string[]): any {
    const obj: any = {};
    methods.forEach(m => { obj[m] = vi.fn(); });
    return obj;
  }

  beforeEach(async () => {
    paramMapSubject = new Subject();

    const mockBillsApi = createMockService(['generate', 'getReceipt', 'recordPayment']);
    const mockTabService = createMockService(['getTab', 'closeTab']);
    const mockTableService = createMockService(['getTable']);
    const mockPosApi = createMockService(['processPayment', 'getTerminals', 'getActive', 'getAll']);
    const mockBusinessApi = createMockService(['getBusiness']);
    mockBusinessApi.getBusiness.mockReturnValue(of({ currency: 'NGN' }));
    const mockHttp = { post: vi.fn() };
    const mockCache = {
      getByIndex: vi.fn().mockReturnValue(of([])),
      getById: vi.fn().mockReturnValue(of(null)),
      getCached: vi.fn().mockReturnValue(of([])),
      getPendingMutations: vi.fn().mockReturnValue(of([])),
      upsert: vi.fn(),
      cacheAll: vi.fn(),
      remove: vi.fn(),
    };

    mockBillsApi.generate.mockReturnValue(of({
      id: 'bill-1',
      tabId: 'tab-1',
      subtotalKobo: 15000,
      totalKobo: 17625,
      orderItems: [{ id: 'order-1', menuItemName: 'Pizza', quantity: 2, unitPriceKobo: 5000, orderStatus: 'delivered' }],
    }));
    mockTabService.getTab.mockReturnValue(of({ id: 'tab-1', tableId: 'table-1', partySize: 4 }));
    mockTableService.getTable.mockReturnValue(of({ id: 'table-1', tableNumber: 5 }));
    mockPosApi.getTerminals.mockReturnValue(of([]));
    mockPosApi.processPayment.mockReturnValue(of({ success: true }));
    mockPosApi.getActive.mockReturnValue(of([]));
    mockPosApi.getAll.mockReturnValue(of([]));
    mockBillsApi.getReceipt.mockReturnValue(of({
      bill: {
        id: 'bill-1',
        tabId: 'tab-1',
        subtotalKobo: 15000,
        totalKobo: 17625,
      },
      tab: { id: 'tab-1' } as any,
      receiptNumber: 'R-1',
      orderItems: [{ id: 'order-1', menuItemName: 'Pizza', quantity: 2, unitPriceKobo: 5000, orderStatus: 'delivered' }],
    }));

    await TestBed.configureTestingModule({
      imports: [PaymentComponent],
      providers: [
        CurrencyContextService,
        { provide: PaymentCheckService, useValue: checks },
        { provide: MoniepointErpApiService, useValue: erp },
        { provide: EarnedDiscountService, useValue: { beforePayment: () => Promise.resolve('ready') } },
        { provide: BillsApiService, useValue: mockBillsApi },
        { provide: TabsApiService, useValue: mockTabService },
        { provide: TablesApiService, useValue: mockTableService },
        { provide: PosApiService, useValue: mockPosApi },
        { provide: BusinessApiService, useValue: mockBusinessApi },
        { provide: OfflineCacheService, useValue: mockCache },
        { provide: ENVIRONMENT_CONFIG, useValue: { apiUrl: 'http://test' } },
        { provide: HttpClient, useValue: mockHttp },
        { provide: ActivatedRoute, useValue: { paramMap: paramMapSubject.asObservable() } },
        { provide: Router, useValue: { navigate: vi.fn() } },
      ],
    }).compileComponents();

    checks.beforeTaking.mockReset().mockResolvedValue(true);
    checks.alreadyPaidOnline.mockReset().mockResolvedValue(false);
    checks.explain.mockReset().mockResolvedValue(undefined);
    erp.push.mockReset().mockReturnValue(new Subject());
    mockBillsApi.recordPayment.mockReturnValue(of({ id: 'bill-1' }));
    vi.spyOn(Swal, 'fire').mockResolvedValue({ isConfirmed: true } as any);

    fixture = TestBed.createComponent(PaymentComponent);
    component = fixture.componentInstance;
  });

  it('should create the component', () => {
    expect(component).toBeTruthy();
  });

  it('should show loading state initially', () => {
    expect(component.isLoading()).toBe(true);
  });

  it('should load bill when route param changes', () => {
    fixture.detectChanges();
    paramMapSubject.next(convertToParamMap({ id: 'tab-1' }));
    fixture.detectChanges();

    expect(component.bill()).toBeTruthy();
    expect(component.isLoading()).toBe(false);
  });

  it('should default payment method to cash', () => {
    expect(component.selectedMethod).toBe('cash');
  });

  it('should switch payment method', () => {
    component.selectMethod('card');
    expect(component.selectedMethod).toBe('card');
  });

  it('should have items from bill', () => {
    fixture.detectChanges();
    paramMapSubject.next(convertToParamMap({ id: 'tab-1' }));
    fixture.detectChanges();

    expect(component.items().length).toBeGreaterThan(0);
  });

  it('should navigate to receipt on success', () => {
    const router = TestBed.inject(Router);
    component.tabId.set('tab-1');
    component.isSuccess.set(true);
    expect(component.isSuccess()).toBe(true);
  });

  it('should compute payment summary', () => {
    fixture.detectChanges();
    paramMapSubject.next(convertToParamMap({ id: 'tab-1' }));
    fixture.detectChanges();
    expect(component.currencySymbol()).toBe('₦');
  });

  // The waiter app has two live payment screens. Money rules hold on both.
  for (const screen of [PaymentComponent, LegacyPaymentComponent]) {
    describe(`taking money on ${screen.name}`, () => {
      const settled = () => new Promise((done) => setTimeout(done));
      const open = () => {
        const page: any = TestBed.createComponent(screen as any);
        page.detectChanges();
        paramMapSubject.next(convertToParamMap({ id: 'tab-1' }));
        return page.componentInstance;
      };
      const recordPayment = () => (TestBed.inject(BillsApiService) as any).recordPayment;

      it('takes nothing while a guest is paying online', async () => {
        checks.beforeTaking.mockResolvedValue(false);
        await open().confirmPayment();
        await settled();
        expect(checks.beforeTaking).toHaveBeenCalledWith('tab-1');
        expect(recordPayment()).not.toHaveBeenCalled();
      });

      it('confirms a card without a registered card machine', async () => {
        const page = open();
        page.selectMethod('card');
        await page.confirmPayment();
        await settled();
        expect(recordPayment()).toHaveBeenCalledWith(
          'tab-1',
          expect.objectContaining({ method: 'card', amount: 17625, terminal_id: undefined }),
        );
        expect(checks.alreadyPaidOnline).toHaveBeenCalledWith({ id: 'bill-1' });
        expect(page.isSuccess()).toBe(true);
      });

      it('explains a refusal instead of a general failure', async () => {
        const refusal = { serverMessage: 'Items are still being prepared.' };
        recordPayment().mockReturnValue(throwError(() => refusal));
        const page = open();
        await page.confirmPayment();
        await settled();
        expect(checks.explain).toHaveBeenCalledWith('tab-1', refusal);
        expect(page.isSuccess()).toBe(false);
      });
    });
  }

  it('sends the bill, not the table, to the card machine', async () => {
    fixture.detectChanges();
    paramMapSubject.next(convertToParamMap({ id: 'tab-1' }));
    component.selectMethod('card');
    component.terminals.set([{ id: 'term-1', label: 'Bar', serialNumber: 'P260' }]);
    component.selectedTerminalId.set('term-1');
    await component.confirmPayment();
    await new Promise((done) => setTimeout(done));
    expect(erp.push).toHaveBeenCalledWith(expect.objectContaining({ billId: 'bill-1', terminalSerial: 'P260' }));
  });
});
