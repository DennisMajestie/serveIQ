import { TestBed } from '@angular/core/testing';
import { PaidReceipt } from '@serveiq/shared/data-access';
import { of, throwError } from 'rxjs';
import { CustomerApiService } from '../services/customer-api.service';
import { ReceiptComponent } from './receipt.component';

const receipt: PaidReceipt = {
  receiptNumber: 'RCP-3F2A9C1E',
  businessName: 'Mama Put',
  branchName: 'Yaba',
  place: 'Table 5',
  currency: 'NGN',
  paidAt: '2026-12-14T12:00:00Z',
  paymentLabel: 'Online payment',
  items: [{ name: 'Jollof & fish', quantity: 2, subtotalKobo: 500000 }],
  subtotalKobo: 500000,
  serviceChargeKobo: 50000,
  taxKobo: 37500,
  deliveryFeeKobo: 0,
  discountKobo: 0,
  totalKobo: 587500,
};

describe('ReceiptComponent', () => {
  const api = { getReceipt: vi.fn() };
  const open = () => {
    const fixture = TestBed.createComponent(ReceiptComponent);
    fixture.componentRef.setInput('tabId', 'tab-1');
    fixture.componentRef.setInput('code', 'A7KM3');
    fixture.detectChanges();
    fixture.detectChanges();
    return fixture;
  };
  const tap = (fixture: ReturnType<typeof open>, name: string) => {
    const button = [
      ...(fixture.nativeElement as HTMLElement).querySelectorAll('button'),
    ].find((b) => b.textContent?.includes(name));
    button?.click();
    fixture.detectChanges();
  };
  const phone = (share: unknown, canShare = () => true) => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    Object.assign(navigator, { share, canShare });
  };

  beforeEach(() => {
    HTMLDialogElement.prototype.showModal = vi.fn();
    api.getReceipt.mockReset().mockReturnValue(of(receipt));
    TestBed.configureTestingModule({
      providers: [{ provide: CustomerApiService, useValue: api }],
    });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('shows what was paid, stamped PAID', () => {
    const text = open().nativeElement.textContent;
    expect(api.getReceipt).toHaveBeenCalledWith('tab-1', 'A7KM3');
    [
      'Mama Put',
      'RCP-3F2A9C1E',
      'Table 5',
      '2 × Jollof & fish',
      'VAT',
      '5,875.00',
      'Online payment',
      'PAID',
    ].forEach((part) => expect(text).toContain(part));
    expect(text).not.toContain('Discount');
  });

  it('writes the receipt out in WhatsApp where pictures cannot be shared', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    const go = vi.spyOn(window, 'open').mockReturnValue(window);
    const fixture = open();
    tap(fixture, 'Share on WhatsApp');
    const url = new URL(String(go.mock.calls[0][0]));
    expect(url.origin).toBe('https://wa.me');
    const message = url.searchParams.get('text');
    expect(message).toContain('2 x Jollof & fish');
    expect(message).toContain('PAID');
  });

  it('shares the picture from a phone, and leaves it there if they change their mind', async () => {
    const share = vi.fn().mockRejectedValue({ name: 'AbortError' });
    phone(share);
    const go = vi.spyOn(window, 'open');
    const fixture = open();
    const image = new File(['x'], 'r.png', { type: 'image/png' });
    (fixture.componentInstance as unknown as { image: File }).image = image;
    await fixture.componentInstance.share();
    expect(share).toHaveBeenCalledWith({ files: [image] });
    expect(go).not.toHaveBeenCalled();
  });

  it('can be tried again when it does not load', () => {
    api.getReceipt.mockReturnValue(throwError(() => ({ status: 0 })));
    const fixture = open();
    expect(fixture.nativeElement.textContent).toContain(
      'Your payment was received',
    );
    api.getReceipt.mockReturnValue(of(receipt));
    tap(fixture, 'Try again');
    expect(fixture.nativeElement.textContent).toContain('PAID');
  });
});
