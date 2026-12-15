import { TestBed } from '@angular/core/testing';
import { BillsApiService, BusinessApiService, RewardsApiService } from '@serveiq/shared/data-access';
import { of, throwError } from 'rxjs';
import Swal from 'sweetalert2';
import { EarnedDiscountService } from './earned-discount.service';

describe('EarnedDiscountService', () => {
  const getBusiness = vi.fn();
  const applyDiscount = vi.fn();
  const tableGuests = vi.fn();
  const setPayer = vi.fn();
  const apply = vi.fn();
  const yes = { isConfirmed: true, isDenied: false } as any;
  const no = { isConfirmed: false, isDenied: true } as any;
  const back = { isConfirmed: false, isDenied: false } as any;
  const bill = (over: object = {}) =>
    ({ id: 'b1', subtotalKobo: 500000, discountKobo: 0, totalKobo: 587500, ...over }) as any;
  const guest = (id: string, amountKobo = 0) => ({
    id,
    name: id,
    phoneLast4: '1234',
    reward: amountKobo ? { id: `r-${id}`, percent: 15, amountKobo } : null,
  });
  const seated = (...guests: object[]) =>
    tableGuests.mockReturnValue(of({ enabled: true, payerGuestId: null, guests }));
  let service: EarnedDiscountService;
  let fire: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.restoreAllMocks();
    [getBusiness, applyDiscount, tableGuests, setPayer, apply].forEach((m) => m.mockReset());
    getBusiness.mockReturnValue(of({ discountPercent: 10, discountMinOrderAmount: 500000 }));
    tableGuests.mockReturnValue(of({ enabled: false, payerGuestId: null, guests: [] }));
    fire = vi.spyOn(Swal, 'fire');
    TestBed.configureTestingModule({
      providers: [
        { provide: BillsApiService, useValue: { applyDiscount } },
        { provide: BusinessApiService, useValue: { getBusiness } },
        { provide: RewardsApiService, useValue: { tableGuests, setPayer, apply } },
      ],
    });
    service = TestBed.inject(EarnedDiscountService);
  });

  it('says nothing when there is nothing to settle', async () => {
    expect(await service.beforePayment('t1', bill({ subtotalKobo: 499999 }))).toBe('ready');
    expect(await service.beforePayment('t1', bill({ discountKobo: 100 }))).toBe('ready');
    expect(await service.beforePayment('t1', bill({ paidAt: '2026-12-14' }))).toBe('ready');
    expect(await service.beforePayment('t1', null)).toBe('ready');
    expect(fire).not.toHaveBeenCalled();
  });

  it('never blocks payment when the lookups fail', async () => {
    getBusiness.mockReturnValue(throwError(() => new Error('offline')));
    tableGuests.mockReturnValue(throwError(() => new Error('offline')));
    expect(await service.beforePayment('t1', bill())).toBe('ready');
  });

  it('applies the spending discount and hands back the new bill', async () => {
    fire.mockResolvedValue(yes);
    applyDiscount.mockReturnValue(of(bill({ totalKobo: 537500 })));
    expect(await service.beforePayment('t1', bill())).toMatchObject({ totalKobo: 537500 });
    expect(applyDiscount).toHaveBeenCalledWith('t1', { discountPercent: 10 });
  });

  it('asks once, and tells turning it down apart from going back', async () => {
    fire.mockResolvedValueOnce(back);
    expect(await service.beforePayment('t1', bill())).toBe('stop');
    fire.mockResolvedValueOnce(no);
    expect(await service.beforePayment('t1', bill())).toBe('ready');
    expect(await service.beforePayment('t1', bill())).toBe('ready');
    expect(fire).toHaveBeenCalledTimes(2);
    expect(applyDiscount).not.toHaveBeenCalled();
  });

  it('offers a reward first when it is worth more than the spending discount', async () => {
    seated(guest('Efe', 75000));
    fire.mockResolvedValue(yes);
    apply.mockReturnValue(of({ bill: bill({ totalKobo: 512500 }), used: 'reward' }));
    expect(await service.beforePayment('t1', bill())).toMatchObject({ totalKobo: 512500 });
    expect(apply).toHaveBeenCalledWith('t1', 'r-Efe');
    expect((fire.mock.calls[0][0] as any).text).toContain('1234');
  });

  it('does not offer a reward that is worth less, or over a discount set by hand', async () => {
    seated(guest('Efe', 50000));
    fire.mockResolvedValueOnce(no);
    await service.beforePayment('t1', bill());
    expect((fire.mock.calls[0][0] as any).titleText).toContain('This bill has earned');
    expect(fire).toHaveBeenCalledTimes(1);

    seated(guest('Efe', 75000));
    const manual = bill({ id: 'b2', discountKobo: 1000, discountType: 'manual' });
    expect(await service.beforePayment('t1', manual)).toBe('ready');
    expect(fire).toHaveBeenCalledTimes(1);
  });

  it('asks who is paying when several guests joined', async () => {
    const small = bill({ subtotalKobo: 1000 });
    seated(guest('Efe'), guest('Femi'));
    setPayer.mockReturnValue(of({ payerGuestId: 'Femi' }));
    fire.mockResolvedValueOnce({ ...yes, value: 'Femi' });
    expect(await service.beforePayment('t1', small)).toBe('ready');
    expect(setPayer).toHaveBeenCalledWith('t1', 'Femi');

    fire.mockResolvedValueOnce(no);
    expect(await service.beforePayment('t1', small)).toBe('ready');
    expect(setPayer).toHaveBeenCalledTimes(1);
  });

  it('still takes the payment when the payer cannot be saved', async () => {
    seated(guest('Efe'), guest('Femi'));
    setPayer.mockReturnValue(throwError(() => new Error('offline')));
    fire.mockResolvedValue({ ...yes, value: 'Femi' });
    expect(await service.beforePayment('t1', bill({ subtotalKobo: 1000 }))).toBe('ready');
  });

  it('shows guest names as plain text', async () => {
    seated({ ...guest('a'), name: '<img src=x>' }, guest('b'));
    fire.mockResolvedValue(no);
    await service.beforePayment('t1', bill({ subtotalKobo: 1000 }));
    expect((fire.mock.calls[0][0] as any).inputOptions.get('a')).not.toContain('<');
  });

  it('stops and explains when the backend refuses', async () => {
    fire.mockResolvedValue(yes);
    applyDiscount.mockReturnValue(throwError(() => ({ serverMessage: 'Cannot modify a paid bill' })));
    expect(await service.beforePayment('t1', bill())).toBe('stop');
    expect((fire.mock.calls.at(-1)![0] as any).text).toContain('Cannot modify a paid bill');
  });
});
