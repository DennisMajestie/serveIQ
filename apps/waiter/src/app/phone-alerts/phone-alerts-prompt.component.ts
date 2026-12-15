import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { PhoneAlertsService } from './phone-alerts.service';

/** Asks after login. The answer can be changed later in Profile. */
@Component({
  selector: 'app-phone-alerts-prompt',
  template: `
    @if (alerts.shouldAsk()) {
      <section class="ask" role="dialog" aria-label="Phone alerts">
        <span class="material-symbols-outlined" aria-hidden="true">notifications_active</span>
        <div>
          <strong>Ring when the phone is locked?</strong>
          <p>
            @if (alerts.state() === 'install') {
              Tap Share, then Add to Home Screen. Open the app from there.
            } @else {
              You will hear it as soon as there is something for you to do.
            }
          </p>
        </div>
        <div class="buttons">
          <button type="button" (click)="alerts.askLater()">Not now</button>
          @if (alerts.state() === 'off') {
            <button type="button" class="yes" [disabled]="alerts.busy()" (click)="alerts.turnOn()">
              Turn on
            </button>
          }
        </div>
        @if (alerts.failed()) {
          <p class="bad" role="alert">That did not work. Check the network and try again.</p>
        }
      </section>
    }
  `,
  styles: `
    .ask {
      position: fixed;
      z-index: 4000;
      left: 50%;
      bottom: calc(110px + env(safe-area-inset-bottom, 0px));
      transform: translateX(-50%);
      width: min(440px, calc(100vw - 24px));
      display: grid;
      grid-template-columns: auto 1fr;
      gap: 12px 14px;
      align-items: center;
      padding: 18px;
      border-radius: 24px;
      background: #191f31;
      color: #dce1fb;
      box-shadow: 0 12px 48px rgba(0, 0, 0, 0.7);
    }
    .material-symbols-outlined { font-size: 38px; color: #4be277; }
    strong { font-size: 17px; }
    p { font-size: 14px; line-height: 1.4; color: #bccbb9; }
    .buttons, .bad { grid-column: 1 / -1; }
    .buttons { display: flex; gap: 10px; }
    button {
      flex: 1;
      min-height: 56px;
      border-radius: 16px;
      background: rgba(255, 255, 255, 0.1);
      color: inherit;
      font-size: 16px;
      font-weight: 700;
      cursor: pointer;
    }
    button:focus-visible { outline: 3px solid #dce1fb; outline-offset: 2px; }
    .yes { background: #4be277; color: #003915; }
    .bad { color: #ffb4ab; }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PhoneAlertsPromptComponent {
  readonly alerts = inject(PhoneAlertsService);
}
