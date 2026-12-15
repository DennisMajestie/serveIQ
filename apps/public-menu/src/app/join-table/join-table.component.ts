import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { DatePipe } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize } from 'rxjs';
import { CartService } from '../services/cart.service';
import { CustomerApiService, TableRewards } from '../services/customer-api.service';
import { friendlyError, httpStatus } from '../shared/guest';
import { TableGuest, saveGuest, savedGuest } from './table-guest';

/** The server may still be settling the bill when the page hears it was paid. */
const REWARD_RETRY_MS = 4000;
const REWARD_RETRIES = 5;

/**
 * "Join this table": a guest leaves a name and number, and sees what they
 * earned once the bill is paid. Always optional, and never in the way of
 * tracking the food. Shows nothing where the restaurant has not turned it on.
 */
@Component({
  selector: 'app-join-table',
  standalone: true,
  imports: [DatePipe],
  templateUrl: './join-table.component.html',
  styleUrl: './join-table.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class JoinTableComponent {
  private readonly api = inject(CustomerApiService);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly cart = inject(CartService);

  readonly code = input.required<string>();
  readonly paid = input(false);

  readonly view = signal<TableRewards | null>(null);
  readonly name = signal('');
  readonly phone = signal('');
  readonly error = signal('');
  readonly sending = signal(false);
  readonly skipped = signal(false);
  readonly guestName = signal('');
  private retry?: ReturnType<typeof setTimeout>;

  readonly asking = computed(() => {
    const view = this.view();
    return !!view?.enabled && !!view.canJoin && !this.skipped() && !this.paid();
  });

  constructor() {
    effect(() => {
      const code = this.code();
      const paid = this.paid();
      untracked(() => {
        this.guestName.set(this.saved(code)?.name ?? '');
        this.skipped.set(sessionStorage.getItem(this.skipKey(code)) === '1');
        this.load(code, paid ? REWARD_RETRIES : 0);
      });
    });
    this.destroyRef.onDestroy(() => clearTimeout(this.retry));
  }

  private load(code: string, retries: number): void {
    clearTimeout(this.retry);
    this.api
      .getTableRewards(code, this.saved(code)?.token)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (view) => {
          this.view.set(view);
          if (view.enabled && view.joined && !view.paid) this.again(code, retries);
        },
        // An extra, so a failure stays quiet. The order is still on screen.
        error: () => this.again(code, retries),
      });
  }

  private again(code: string, retries: number): void {
    if (retries <= 0) return;
    this.retry = setTimeout(() => this.load(code, retries - 1), REWARD_RETRY_MS);
  }

  join(event: Event): void {
    event.preventDefault();
    if (this.sending()) return;
    const name = this.name().trim();
    const phone = this.phone().trim();
    if (!name || !phone) {
      this.error.set('Enter your name and phone number.');
      return;
    }
    const code = this.code();
    this.error.set('');
    this.sending.set(true);
    this.api
      .joinTable(code, name, phone)
      .pipe(
        finalize(() => this.sending.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (res) => {
          saveGuest(code, { token: res.guestToken, name });
          this.guestName.set(name);
          this.load(code, 0);
        },
        error: (err) => this.error.set(this.explain(err)),
      });
  }

  skip(): void {
    sessionStorage.setItem(this.skipKey(this.code()), '1');
    this.skipped.set(true);
  }

  private explain(err: unknown): string {
    const friendly = friendlyError(err) as {
      message?: string;
      error?: { meta?: { message?: string | string[] } };
    };
    const status = httpStatus(err);
    const detail = friendly?.error?.meta?.message;
    if (status >= 400 && status < 500 && status !== 429 && detail) {
      return Array.isArray(detail) ? detail[0] : detail;
    }
    return friendly?.message || 'Could not join. Please try again.';
  }

  private saved(code: string): TableGuest | null {
    return savedGuest(code);
  }

  private skipKey(code: string): string {
    return `serveiq_join_skipped_${code}`;
  }
}
