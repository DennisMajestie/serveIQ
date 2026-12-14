import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { parseTrackingCode, TRACKING_CODE_HINT } from '../shared/guest';

/**
 * Shown when a guest arrives without a restaurant in the link. There is nothing
 * sensible to guess, so it asks them to scan a code or enter a tracking code.
 */
@Component({
  selector: 'app-start-page',
  standalone: true,
  imports: [FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <main>
      <img src="/assets/brand/serveiq-logo.png" alt="ServeIQ" width="96" />
      <h1>Scan the QR code on your table</h1>
      <p>It opens the menu for the restaurant you are in. You can also use the link the restaurant sent you.</p>
      <form (ngSubmit)="track()">
        <label for="code">Already ordered? Enter your tracking code</label>
        <div>
          <input
            id="code"
            name="code"
            autocomplete="off"
            autocapitalize="characters"
            maxlength="16"
            placeholder="e.g. A7KM3"
            [(ngModel)]="code"
            [attr.aria-invalid]="!!error()"
            aria-describedby="code-error"
          />
          <button type="submit">Track order</button>
        </div>
        <p id="code-error" class="error" role="alert">{{ error() }}</p>
      </form>
    </main>
  `,
  styles: `
    main { min-height: 100dvh; max-width: 26rem; margin: auto; padding: 2rem 1.5rem; display: flex; flex-direction: column; justify-content: center; gap: 1rem; text-align: center; }
    img { margin: 0 auto 0.5rem; height: auto; }
    h1 { font-size: 1.5rem; line-height: 1.25; }
    p { color: var(--text-secondary); line-height: 1.5; }
    form { margin-top: 1.5rem; padding-top: 1.5rem; border-top: 1px solid var(--border); text-align: left; }
    label { display: block; margin-bottom: 0.5rem; font-weight: 600; }
    form div { display: flex; gap: 0.5rem; }
    input { flex: 1; min-width: 0; min-height: 48px; padding: 0 0.875rem; border: 1px solid var(--text-secondary); border-radius: 10px; font: inherit; text-transform: uppercase; }
    input::placeholder { text-transform: none; }
    button { min-height: 48px; padding: 0 1rem; border: 0; border-radius: 10px; background: var(--accent); color: var(--bg); font: inherit; font-weight: 600; cursor: pointer; }
    .error { min-height: 1.5em; margin-top: 0.5rem; color: var(--brand-accent); }
  `,
})
export class StartPageComponent {
  private router = inject(Router);
  code = '';
  error = signal('');

  track() {
    const code = parseTrackingCode(this.code);
    this.error.set(code ? '' : TRACKING_CODE_HINT);
    if (code) this.router.navigate(['/public/track', code]);
  }
}
