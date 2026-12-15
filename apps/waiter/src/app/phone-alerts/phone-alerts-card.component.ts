import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { PhoneAlertsService } from './phone-alerts.service';

/** Turn phone alerts on or off, and prove that they ring. */
@Component({
  selector: 'app-phone-alerts-card',
  template: `
    <section class="card" [class.on]="alerts.state() === 'on'">
      <header>
        <span class="material-symbols-outlined" aria-hidden="true">{{
          alerts.state() === 'on' ? 'notifications_active' : 'notifications_off'
        }}</span>
        <div>
          <strong>Phone alerts {{ alerts.state() === 'on' ? 'are on' : 'are off' }}</strong>
          <p>
            @switch (alerts.state()) {
              @case ('on') { This phone rings even when it is locked. }
              @case ('install') {
                First add this app to your home screen: tap Share, then Add to Home Screen. Then open
                it from there.
              }
              @case ('blocked') {
                This phone is blocking alerts. Open its Settings, find this app, and allow
                notifications.
              }
              @case ('unsupported') { This phone or browser cannot do alerts. Try Chrome. }
              @case ('checking') { Checking… }
              @default { Turn on to hear it when the phone is locked. }
            }
          </p>
        </div>
      </header>

      @if (tested()) {
        <p class="help" role="status">
          <b>Lock your phone now. It should ring in {{ tested() }} seconds.</b>
          No sound? Turn the volume up, turn off silent mode, and turn off battery saving for this
          app.
        </p>
      }

      @if (alerts.state() === 'off') {
        <button type="button" class="main" [disabled]="alerts.busy()" (click)="alerts.turnOn()">
          {{ alerts.busy() ? 'Turning on…' : 'Turn on' }}
        </button>
      }
      @if (alerts.state() === 'on') {
        <div class="two">
          <button type="button" class="main" [disabled]="testing()" (click)="test()">Test it</button>
          <button type="button" (click)="alerts.turnOff()">Turn off</button>
        </div>
      }
      @if (alerts.failed()) {
        <p class="help bad" role="alert">That did not work. Check the network and try again.</p>
      }
    </section>
  `,
  styles: `
    .card {
      padding: 18px;
      border-radius: 24px;
      background: rgba(255, 255, 255, 0.06);
      color: #dce1fb;
    }
    header { display: flex; gap: 14px; align-items: center; }
    header .material-symbols-outlined { font-size: 34px; color: #f59e0b; }
    .on header .material-symbols-outlined { color: #4be277; }
    strong { font-size: 16px; }
    p { margin-top: 3px; font-size: 14px; line-height: 1.4; color: #bccbb9; }
    button {
      width: 100%;
      min-height: 56px;
      margin-top: 14px;
      border-radius: 16px;
      background: rgba(255, 255, 255, 0.1);
      color: inherit;
      font-size: 16px;
      font-weight: 700;
      cursor: pointer;
    }
    button:focus-visible { outline: 3px solid #dce1fb; outline-offset: 2px; }
    button:disabled { opacity: 0.5; }
    .main { background: #4be277; color: #003915; }
    .two { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
    .help { margin-top: 14px; }
    .help b { display: block; color: #dce1fb; }
    .bad { color: #ffb4ab; }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PhoneAlertsCardComponent {
  readonly alerts = inject(PhoneAlertsService);
  readonly testing = signal(false);
  readonly tested = signal(0);

  async test() {
    this.testing.set(true);
    this.tested.set(await this.alerts.test());
    this.testing.set(false);
  }
}
