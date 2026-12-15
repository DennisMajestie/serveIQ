import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MyScore, StaffAwardsApiService } from '@serveiq/shared/data-access';
import { catchError, of } from 'rxjs';

const MEASURES: Record<string, { label: string; icon: string }> = {
  rating: { label: 'Guest ratings', icon: 'star' },
  speed: { label: 'Quick service', icon: 'bolt' },
  sales: { label: 'Sales per day', icon: 'payments' },
  reliability: { label: 'Few cancellations', icon: 'task_alt' },
  on_time: { label: 'Food ready on time', icon: 'timer' },
  dishes: { label: 'Dishes per day', icon: 'restaurant' },
};

/** This person's own score. Shows nothing unless the owner shares scores. */
@Component({
  selector: 'app-my-score-card',
  template: `
    @if (score(); as s) {
      <section class="card">
        <header>
          <span class="material-symbols-outlined" aria-hidden="true">trophy</span>
          <div>
            <strong>My score this month</strong>
            <p>
              @if (!s.me) {
                Your score starts after your first day of work this month.
              } @else if (s.me.qualified) {
                You have worked enough days to win.
              } @else {
                {{ s.me.days }} of {{ s.minDays }} days worked to be able to win.
              }
            </p>
          </div>
          @if (s.me) {
            <b class="total" [attr.aria-label]="s.me.score + ' out of 100'">{{ s.me.score }}</b>
          }
        </header>
        @for (m of measures(); track m.label) {
          <div class="row">
            <span class="material-symbols-outlined" aria-hidden="true">{{ m.icon }}</span>
            <span class="label">{{ m.label }}</span>
            <b>{{ m.points }} of {{ m.outOf }}</b>
            <span class="bar" aria-hidden="true"><i [style.width.%]="m.percent"></i></span>
          </div>
        }
        @for (won of s.winners; track won.month) {
          <p class="last">Last winner: <b>{{ won.name }}</b></p>
        }
      </section>
    }
  `,
  styles: `
    .card {
      margin-top: 20px;
      padding: 18px;
      border-radius: 24px;
      background: rgba(255, 255, 255, 0.06);
      color: #dce1fb;
    }
    header { display: flex; gap: 14px; align-items: center; }
    header div { flex: 1; min-width: 0; }
    header .material-symbols-outlined { font-size: 34px; color: #f59e0b; }
    strong { font-size: 16px; }
    p { margin-top: 3px; font-size: 14px; line-height: 1.4; color: #bccbb9; }
    .total { font-size: 34px; color: #4be277; }
    .row {
      display: grid;
      grid-template-columns: 24px 1fr auto;
      align-items: center;
      gap: 6px 10px;
      margin-top: 16px;
      font-size: 14px;
    }
    .row .material-symbols-outlined { font-size: 22px; color: #bccbb9; }
    .bar { grid-column: 2 / -1; height: 8px; border-radius: 99px; background: rgba(255, 255, 255, 0.1); }
    .bar i { display: block; height: 100%; border-radius: inherit; background: #4be277; }
    .last { margin-top: 16px; }
    .last b { color: #dce1fb; }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MyScoreCardComponent {
  // An extra on the page: if it cannot load, the page is simply without it.
  private readonly result = toSignal<MyScore | null>(
    inject(StaffAwardsApiService).mine().pipe(catchError(() => of(null))),
  );
  readonly score = computed(() => (this.result()?.shared ? this.result() : null));
  readonly measures = computed(() =>
    (this.score()?.me?.measures ?? [])
      .filter((m) => m.outOf > 0 && MEASURES[m.measure])
      .map((m) => ({ ...MEASURES[m.measure], points: m.points, outOf: m.outOf, percent: (m.points / m.outOf) * 100 })),
  );
}
