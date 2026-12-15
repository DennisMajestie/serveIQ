import { TestBed } from '@angular/core/testing';
import { StaffAwardsApiService } from '@serveiq/shared/data-access';
import { of, throwError } from 'rxjs';
import { MyScoreCardComponent } from './my-score-card.component';

describe('My score card', () => {
  const show = (mine: () => unknown) => {
    TestBed.configureTestingModule({
      providers: [{ provide: StaffAwardsApiService, useValue: { mine } }],
    });
    const fixture = TestBed.createComponent(MyScoreCardComponent);
    fixture.detectChanges();
    return (fixture.nativeElement as HTMLElement).textContent!.replace(/\s+/g, ' ').trim();
  };

  it('shows the points and the days still needed', () => {
    const text = show(() => of({
      shared: true, minDays: 10, winners: [{ month: '2026-11', name: 'Ada' }],
      me: { score: 71.5, days: 4, qualified: false, measures: [
        { measure: 'speed', points: 20, outOf: 30 },
        { measure: 'rating', points: 0, outOf: 0 },
      ] },
    }));
    expect(text).toContain('71.5');
    expect(text).toContain('4 of 10 days');
    expect(text).toContain('20 of 30');
    expect(text).not.toContain('Guest ratings');
    expect(text).toContain('Last winner: Ada');
  });

  it('shows nothing when the owner keeps scores private or it cannot load', () => {
    expect(show(() => of({ shared: false }))).toBe('');
    TestBed.resetTestingModule();
    expect(show(() => throwError(() => new Error('offline')))).toBe('');
  });
});
