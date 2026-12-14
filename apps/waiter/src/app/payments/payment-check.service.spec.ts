import { TestBed } from '@angular/core/testing';
import {
  AuthService,
  BusinessApiService,
  CheckoutApiService,
} from '@serveiq/shared/data-access';
import { of, throwError } from 'rxjs';
import Swal from 'sweetalert2';
import { PaymentCheckService } from './payment-check.service';

describe('PaymentCheckService', () => {
  const api = { state: vi.fn(), release: vi.fn(), paidByCard: vi.fn() };
  const yes = { isConfirmed: true } as any;
  const no = { isConfirmed: false } as any;
  const ada = {
    live: {
      payerName: 'Ada',
      providerLabel: 'Paystack',
      amountKobo: 500000,
      startedAt: '',
    },
  };
  const down = {
    details: { meta: { code: 'PROVIDER_UNAVAILABLE' } },
    serverMessage: 'Not responding.',
  };
  let role = 'waiter';
  let service: PaymentCheckService;
  let fire: ReturnType<typeof vi.spyOn>;
  const said = () =>
    fire.mock.calls.map(([o]: any[]) => `${o.titleText} ${o.text}`).join(' | ');

  beforeEach(() => {
    vi.restoreAllMocks();
    Object.values(api).forEach((m) => m.mockReset());
    role = 'waiter';
    api.state.mockReturnValue(of(ada));
    fire = vi.spyOn(Swal, 'fire').mockResolvedValue(yes);
    TestBed.configureTestingModule({
      providers: [
        { provide: CheckoutApiService, useValue: api },
        { provide: AuthService, useValue: { getTokenRole: () => role } },
        {
          provide: BusinessApiService,
          useValue: { getBusiness: () => of({ currency: 'NGN' }) },
        },
      ],
    });
    service = TestBed.inject(PaymentCheckService);
  });

  it('asks nothing when nobody is paying online, or when offline', async () => {
    api.state.mockReturnValue(of({ live: null }));
    expect(await service.beforeTaking('t1')).toBe(true);
    api.state.mockReturnValue(throwError(() => new Error('offline')));
    expect(await service.beforeTaking('t1')).toBe(true);
    expect(fire).not.toHaveBeenCalled();
  });

  it('names who is paying, and waits unless staff stop it', async () => {
    fire.mockResolvedValue(no);
    expect(await service.beforeTaking('t1')).toBe(false);
    expect(said()).toContain('Ada is paying this bill online');
    expect(said()).toContain('5,000');
    expect(api.release).not.toHaveBeenCalled();

    fire.mockResolvedValue(yes);
    api.release.mockReturnValue(of({ released: true, paid: false }));
    expect(await service.beforeTaking('t1')).toBe(true);
    expect(api.release).toHaveBeenCalledWith('t1', false);
  });

  it('takes no money when the online payment had already arrived', async () => {
    api.release.mockReturnValue(of({ released: true, paid: true }));
    expect(await service.beforeTaking('t1')).toBe(false);
    expect(said()).toContain('Do not take any money');
  });

  it('lets only a supervisor stop a payment nobody can check', async () => {
    api.release.mockReturnValueOnce(throwError(() => down));
    expect(await service.beforeTaking('t1')).toBe(false);
    expect(said()).toContain('A supervisor can stop it');
    expect(api.release).toHaveBeenCalledTimes(1);

    role = 'supervisor';
    api.release
      .mockReturnValueOnce(throwError(() => down))
      .mockReturnValueOnce(of({ released: true, paid: false }));
    expect(await service.beforeTaking('t1')).toBe(true);
    expect(api.release).toHaveBeenLastCalledWith('t1', true);
  });

  it('tells staff to give the money back when the guest paid online first', async () => {
    expect(
      await service.alreadyPaidOnline({ idempotencyKey: 'manual-1' } as any),
    ).toBe(false);
    expect(await service.alreadyPaidOnline({ offline: true } as any)).toBe(
      false,
    );
    expect(
      await service.alreadyPaidOnline({
        idempotencyKey: 'checkout-SVQ1',
      } as any),
    ).toBe(true);
    expect(said()).toContain('give it back');
  });

  it('completes a takeaway card payment only after staff confirm it', async () => {
    const order = {
      groupKey: 'SVQ-A7KM-3PX',
      place: 'Order SVQ-A7KM-3PX',
      amountKobo: 500000,
    } as any;
    api.state.mockReturnValue(of({ live: null }));
    api.paidByCard.mockReturnValue(of({ id: 'b1' }));
    fire.mockResolvedValue(no);
    expect(await service.completeOrder(order)).toBe(false);
    expect(api.paidByCard).not.toHaveBeenCalled();
    fire.mockResolvedValue(yes);
    expect(await service.completeOrder(order)).toBe(true);
    expect(api.paidByCard).toHaveBeenCalledWith('SVQ-A7KM-3PX');
  });
});
