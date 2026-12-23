import { ChangeDetectionStrategy, Component, DestroyRef, afterNextRender, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ICONS } from './landing-content';
import { LandingIconComponent } from './landing-icon.component';

/** Worded the way the chef screen says it. */
const SPOKEN = 'New order. Table 12. 2 Jollof rice, No onions. 1 Suya.';

/** The reasons to choose ServeIQ. Shares the card styles of the landing page. */
@Component({
  selector: 'app-landing-why',
  imports: [RouterLink, LandingIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="si-section" id="why">
      <div class="si-wrap">
        <div class="si-heading si-center si-reveal">
          <span class="si-eyebrow"><span class="si-dot"></span> Why ServeIQ</span>
          <h2 class="si-display si-h2">Built for how service <span class="si-grad">really goes.</span></h2>
          <p class="si-lead">Loud kitchens, weak internet, and cash that has to add up by closing.</p>
        </div>

        <div class="grid">
          <article class="si-card card wide si-reveal">
            <div class="scene voice">
              <img src="/assets/landing/dish-jollof.webp" width="112" height="112" loading="lazy" alt="" />
              <div>
                <p class="quote">“New order. Table 12. Two jollof rice, no onions. One suya.”</p>
                @if (canSpeak()) {
                  <button type="button" class="hear" (click)="speak()">
                    <span class="bars" [class.on]="speaking()" aria-hidden="true"><i></i><i></i><i></i><i></i></span>
                    {{ speaking() ? 'Playing' : 'Hear it' }}
                  </button>
                }
              </div>
            </div>
            <div class="si-card__copy">
              <h3>The kitchen hears every order</h3>
              <p>
                New orders are read aloud and shown with a photo of each dish. A cook who can’t stop to read
                still knows what to make.
              </p>
            </div>
          </article>

          <article class="si-card card si-reveal" data-delay="0.1">
            <div class="scene" aria-hidden="true">
              <div class="row"><b>No internet</b><span class="si-pill si-pill--wait">3 waiting</span></div>
              <div class="row"><b>Back online</b><span class="si-pill">All sent</span></div>
            </div>
            <div class="si-card__copy">
              <h3>No internet? Keep serving.</h3>
              <p>Orders and payments stay on the phone, then send themselves. Nothing is sent twice.</p>
              <a routerLink="/features/offline-mode">How offline mode works</a>
            </div>
          </article>

          <article class="si-card card si-reveal">
            <div class="scene" aria-hidden="true">
              <div class="row alert">
                <span class="si-ico"><app-landing-icon [path]="icons.bell" [size]="20" /></span>
                <span><b>New order, Table 12</b><small>Tap to open</small></span>
              </div>
            </div>
            <div class="si-card__copy">
              <h3>One place for every alert</h3>
              <p>Low stock, open tabs and voided bills show up in one notification inbox, so nothing gets missed.</p>
            </div>
          </article>

          <article class="si-card card si-reveal" data-delay="0.1">
            <div class="scene" aria-hidden="true">
              <div class="row"><b>Cash expected</b><span>₦186,000</span></div>
              <div class="row"><b>Cash counted</b><span>₦181,500</span></div>
              <div class="row short"><b>Short by</b><span>₦4,500</span></div>
            </div>
            <div class="si-card__copy">
              <h3>See the gap before you close</h3>
              <p>Count the cash when a shift ends and ServeIQ shows what is missing. Stock counts work the same way.</p>
            </div>
          </article>

          <article class="si-card card si-reveal" data-delay="0.2">
            <div class="scene" aria-hidden="true">
              <ol class="steps">
                <li class="done">Order received</li>
                <li class="now">Being cooked</li>
                <li>Ready</li>
              </ol>
            </div>
            <div class="si-card__copy">
              <h3>Guests need no app</h3>
              <p>They scan to see the menu, call a waiter and follow their food. Takeaway guests can order too.</p>
              <a routerLink="/features/qr-menu">See the guest menu</a>
            </div>
          </article>
        </div>
      </div>
    </section>
  `,
  styles: `
    .grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 1.5rem; }
    .card { display: flex; flex-direction: column; padding: 0.75rem; }
    .wide { grid-column: span 2; }
    .scene {
      display: flex; flex-direction: column; justify-content: center; gap: 0.5rem; height: 190px; padding: 1.1rem;
      border-radius: 20px; background: linear-gradient(160deg, #f7f3e6, #fcfaf4); font-size: 0.88rem;
    }
    .voice { flex-direction: row; align-items: center; justify-content: flex-start; gap: 1.5rem; padding: 1.1rem 2rem; background: var(--si-navy); color: #fff; }
    .voice img { flex: none; width: 112px; height: 112px; border-radius: 24px; object-fit: cover; }
    .quote { font: 600 1.3rem/1.35 'Space Grotesk', sans-serif; letter-spacing: -0.02em; text-wrap: balance; }
    .hear {
      display: inline-flex; align-items: center; gap: 0.7rem; min-height: 44px; margin-top: 0.9rem; padding: 0 1.3rem;
      border: 0; background: #fff; color: var(--si-ink); font-weight: 700; font-size: 0.92rem; cursor: pointer;
    }
    .hear:focus-visible { outline: 3px solid #fff; outline-offset: 3px; }
    .bars { display: flex; align-items: center; gap: 3px; height: 18px; }
    .bars i { width: 3px; height: 8px; border-radius: 3px; background: var(--si-orange-deep); }
    .bars i:nth-child(2) { height: 16px; }
    .bars i:nth-child(3) { height: 11px; }
    .row {
      display: flex; align-items: center; justify-content: space-between; gap: 0.75rem; padding: 0.62rem 0.9rem;
      border: 1px solid var(--si-line); border-radius: 14px; background: #fff;
    }
    .row.short { border-color: #f3c6c6; background: #fef3f3; color: #b42318; font-weight: 700; }
    .alert { justify-content: flex-start; padding: 0.9rem; box-shadow: var(--si-shadow-soft); }
    .alert small { display: block; color: var(--si-muted); }
    .steps { display: grid; gap: 0.85rem; list-style: none; padding-left: 0.5rem; color: var(--si-muted); }
    .steps li { display: flex; align-items: center; gap: 0.75rem; }
    .steps li::before { content: ''; width: 14px; height: 14px; border: 2px solid #d9cfa8; border-radius: 50%; background: #fff; }
    .steps .done::before { border-color: #166534; background: #166534; }
    .steps .now { color: var(--si-ink); font-weight: 700; }
    .steps .now::before { border-color: var(--si-orange-deep); box-shadow: 0 0 0 4px rgba(165, 138, 25, 0.2); }
    .card a { display: inline-block; margin-top: 0.8rem; color: var(--si-orange-deep); font-weight: 700; font-size: 0.92rem; text-decoration: underline; text-underline-offset: 4px; }
    @media (prefers-reduced-motion: no-preference) {
      .bars.on i { animation: bar 0.7s ease-in-out infinite alternate; }
      .bars.on i:nth-child(2n) { animation-delay: -0.35s; }
    }
    @keyframes bar { to { transform: scaleY(0.4); } }
    @media (max-width: 960px) {
      .grid { grid-template-columns: repeat(2, 1fr); }
    }
    @media (max-width: 640px) {
      .grid { grid-template-columns: 1fr; gap: 1rem; }
      .wide { grid-column: auto; }
      .scene { height: auto; min-height: 150px; }
      .voice { padding: 1.25rem; gap: 1rem; align-items: flex-start; }
      .voice img { width: 64px; height: 64px; border-radius: 16px; }
      .quote { font-size: 1.1rem; }
    }
  `,
})
export class LandingWhyComponent {
  protected readonly icons = ICONS;
  protected readonly speaking = signal(false);
  protected readonly canSpeak = signal(false);

  constructor() {
    afterNextRender(() => this.canSpeak.set('speechSynthesis' in window));
    inject(DestroyRef).onDestroy(() => {
      if (this.speaking()) speechSynthesis.cancel();
    });
  }

  protected speak(): void {
    speechSynthesis.cancel();
    const speech = new SpeechSynthesisUtterance(SPOKEN);
    speech.lang = 'en-NG';
    speech.rate = 0.85;
    speech.onend = speech.onerror = () => this.speaking.set(false);
    this.speaking.set(true);
    speechSynthesis.speak(speech);
  }
}
