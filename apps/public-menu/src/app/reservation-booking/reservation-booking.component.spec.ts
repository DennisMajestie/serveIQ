import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { ReservationsApiService } from '@serveiq/shared/data-access';
import { of, throwError } from 'rxjs';
import { ReservationBookingComponent } from './reservation-booking.component';

describe('ReservationBookingComponent', () => {
  const slot = { start: '2026-12-16T11:00:00.000Z', end: '2026-12-16T12:30:00.000Z', availableTables: 1 };
  const checkAvailability = vi.fn();
  const create = vi.fn();

  function open() {
    TestBed.configureTestingModule({
      imports: [ReservationBookingComponent],
      providers: [
        { provide: ReservationsApiService, useValue: { checkAvailability, create } },
        {
          provide: ActivatedRoute,
          useValue: {
            paramMap: of(convertToParamMap({ branchId: 'b1' })),
            queryParams: of({ date: '2026-12-16', party: 2 }),
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(ReservationBookingComponent);
    fixture.detectChanges();
    return fixture;
  }

  beforeEach(() => {
    checkAvailability.mockReset().mockReturnValue(of({ slots: [slot] }));
    create.mockReset();
  });

  it('books without an email and shows the code', async () => {
    create.mockReturnValue(
      of({ customerName: 'Ada', partySize: 2, reservationTime: slot.start, status: 'pending', confirmationCode: 'ABCD2345' }),
    );
    const fixture = open();
    await fixture.whenStable();
    const page = fixture.componentInstance;
    page.selectSlot(slot);
    page.form.update((f) => ({ ...f, customerName: ' Ada ', customerPhone: '08011112222' }));
    await page.submit();
    fixture.detectChanges();
    expect(create.mock.calls[0][0]).toMatchObject({ customerName: 'Ada', customerEmail: undefined });
    expect(fixture.nativeElement.textContent).toContain('ABCD2345');
    // Nothing is promised until the restaurant accepts it.
    expect(fixture.nativeElement.textContent).toContain('Booking request sent');
  });

  it('checks the times again when the party size changes', async () => {
    const fixture = open();
    await fixture.whenStable();
    fixture.componentInstance.incrementPartySize();
    expect(checkAvailability).toHaveBeenLastCalledWith(expect.objectContaining({ partySize: 3 }));
  });

  it('says when the restaurant does not take bookings', async () => {
    checkAvailability.mockReturnValue(throwError(() => ({ status: 400 })));
    const fixture = open();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('not taking table bookings');
  });
});
