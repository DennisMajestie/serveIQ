import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { CartService } from '../services/cart.service';
import { CustomerApiService } from '../services/customer-api.service';
import { JoinTableComponent } from './join-table.component';
import { savedGuest } from './table-guest';

describe('JoinTableComponent', () => {
  const offer = { payerPercent: 10, payerMaxKobo: 0, welcomePercent: 5, welcomeMaxKobo: 0, validDays: 60 };
  const open = { enabled: true, canJoin: true, joined: false, paid: false, offer, reward: null };
  const getTableRewards = vi.fn();
  const joinTable = vi.fn();
  let fixture: ComponentFixture<JoinTableComponent>;

  function show(view: object, paid = false) {
    getTableRewards.mockReturnValue(of(view));
    fixture = TestBed.createComponent(JoinTableComponent);
    fixture.componentRef.setInput('code', 'CODE1');
    fixture.componentRef.setInput('paid', paid);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }
  const submit = () => {
    fixture.nativeElement.querySelector('form').dispatchEvent(new Event('submit', { cancelable: true }));
    fixture.detectChanges();
  };

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    getTableRewards.mockReset();
    joinTable.mockReset();
    TestBed.configureTestingModule({
      imports: [JoinTableComponent],
      providers: [
        { provide: CustomerApiService, useValue: { getTableRewards, joinTable } },
        { provide: CartService, useValue: { formatKobo: (k: number) => `₦${k / 100}` } },
      ],
    });
  });

  it('shows nothing where the restaurant has not turned it on', () => {
    expect(show({ enabled: false }).textContent?.trim()).toBe('');
  });

  it('stays quiet when the offer cannot be loaded', () => {
    getTableRewards.mockReturnValue(throwError(() => new Error('offline')));
    fixture = TestBed.createComponent(JoinTableComponent);
    fixture.componentRef.setInput('code', 'CODE1');
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent.trim()).toBe('');
  });

  it('joins and remembers the guest on this phone', () => {
    const host = show(open);
    expect(host.textContent).toContain('10% off');
    joinTable.mockReturnValue(of({ joined: true, guestToken: 'tok' }));
    getTableRewards.mockReturnValue(of({ ...open, joined: true, canJoin: false }));
    fixture.componentInstance.name.set(' Ada ');
    fixture.componentInstance.phone.set('08012345678');
    submit();
    expect(joinTable).toHaveBeenCalledWith('CODE1', 'Ada', '08012345678');
    expect(savedGuest('CODE1')).toEqual({ token: 'tok', name: 'Ada' });
    expect(getTableRewards).toHaveBeenLastCalledWith('CODE1', 'tok');
    expect(host.textContent).toContain("You've joined, Ada");
  });

  it('asks for both details before sending', () => {
    const host = show(open);
    submit();
    expect(joinTable).not.toHaveBeenCalled();
    expect(host.querySelector('[role=alert]')?.textContent).toContain('name and phone');
  });

  it('can be skipped, and stays skipped', () => {
    const host = show(open);
    (host.querySelector('.join-no') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(host.textContent?.trim()).toBe('');
    expect(show(open).textContent?.trim()).toBe('');
  });

  it('shows what was earned, with its limit and last day', () => {
    const reward = { type: 'payer', percent: 10, maxDiscountKobo: 300000, expiresAt: '2027-02-12T10:00:00Z' };
    const host = show({ ...open, canJoin: false, joined: true, paid: true, reward }, true);
    expect(host.textContent).toContain("You've earned 10% off");
    expect(host.textContent).toContain('₦3000');
    expect(host.textContent).toContain('12 February 2027');
    expect(host.querySelector('.join-prompt.earned .join-badge')).toBeTruthy();
    expect(host.querySelector('.join-prompt.earned .join-percent')?.textContent).toContain('10% off');
    expect(host.querySelector('.join-reward-detail')?.textContent).toContain('₦3000');
  });
});
