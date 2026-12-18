import { Component, ChangeDetectionStrategy } from '@angular/core';
import { RouterLink } from '@angular/router';
import { SitePageComponent } from './site-page';
import { SiteFooterComponent } from './site-footer.component';
import { PageHeaderComponent } from './page-header.component';

interface SplitMode {
  name: string;
  description: string;
}

@Component({
  standalone: true,
  imports: [RouterLink, SiteFooterComponent, PageHeaderComponent],
  template: `
    <app-page-header
      eyebrow="Bill payments"
      title="One bill for the whole table"
      subtitle="ServeIQ keeps every order on one tab, so settling up is simple: take cash, card, transfer or USSD and close the bill once."
      [breadcrumbs]="[{ label: 'Home', url: '/' }, { label: 'Bill payments' }]"
    />
    <main class="split">
      <section class="modes">
        <div class="section-head">
          <h2 class="title">Ways to settle a table</h2>
        </div>
        <div class="mode-list">
          @for (mode of modes; track mode.name; let i = $index) {
            <article class="mode">
              <span class="mode-num">{{ i + 1 }}</span>
              <div>
                <h3>{{ mode.name }}</h3>
                <p>{{ mode.description }}</p>
              </div>
            </article>
          }
        </div>
      </section>

      <section class="how">
        <div class="section-head">
          <h2 class="title">How it works at the table</h2>
        </div>
        <ol class="how-list">
          <li><strong>Open a tab</strong> — the waiter opens one tab for the table and adds orders as they come.</li>
          <li><strong>Keep it itemised</strong> — every dish, quantity and request stays on that tab, so the bill is easy to check.</li>
          <li><strong>Take payment</strong> — cash, card, bank transfer or USSD is recorded against the bill.</li>
          <li><strong>Close the tab</strong> — once payment is settled, the bill shows "Paid" and the table is free again.</li>
        </ol>
      </section>

      <section class="cta-band">
        <h2>See how ServeIQ closes a bill</h2>
        <a class="btn" routerLink="/">Try the live demo</a>
      </section>
    </main>
    <app-site-footer />
  `,
  changeDetection: ChangeDetectionStrategy.Eager,
  styles: [
    `
      .split {
        max-width: 900px;
        margin: 0 auto;
        padding: 56px 24px 80px;
      }
      .section-head {
        text-align: center;
        margin-bottom: 32px;
      }
      .title {
        margin: 0;
        font-family: 'Space Grotesk', sans-serif;
        font-size: 1.6rem;
      }
      .mode-list {
        display: flex;
        flex-direction: column;
        gap: 20px;
      }
      .mode {
        display: flex;
        gap: 16px;
        align-items: flex-start;
        padding: 24px;
        border-radius: 20px;
        border: 1px solid color-mix(in srgb, var(--on-background) 10%, transparent);
        background: color-mix(in srgb, var(--surface-container) 55%, transparent);
      }
      .mode-num {
        flex-shrink: 0;
        width: 36px;
        height: 36px;
        display: flex;
        align-items: center;
        justify-content: center;
        border-radius: 10px;
        background: var(--primary);
        color: var(--on-primary);
        font-weight: 700;
        font-size: 0.9375rem;
      }
      .mode h3 {
        margin: 0 0 4px;
        font-family: 'Space Grotesk', sans-serif;
        font-size: 1.05rem;
      }
      .mode p {
        margin: 0;
        color: var(--secondary);
        font-size: 0.9375rem;
        line-height: 1.7;
      }
      .how {
        margin-top: 64px;
        padding: 40px 24px;
        border-radius: 24px;
        background: color-mix(in srgb, var(--surface-container) 60%, transparent);
      }
      .how-list {
        margin: 0 auto;
        max-width: 640px;
        padding-left: 22px;
        color: var(--secondary);
        font-size: 1rem;
        line-height: 2;
      }
      .how-list strong {
        color: var(--on-background);
      }
      .cta-band {
        margin-top: 64px;
        text-align: center;
        padding: 40px 24px;
        border-radius: 24px;
        background: color-mix(in srgb, var(--primary) 10%, transparent);
        border: 1px solid color-mix(in srgb, var(--primary) 30%, transparent);
      }
      .cta-band h2 {
        margin: 0 0 20px;
        font-family: 'Space Grotesk', sans-serif;
        font-size: 1.375rem;
      }
      .btn {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        height: 46px;
        padding: 0 28px;
        border-radius: 999px;
        background: var(--primary);
        color: var(--on-primary);
        text-decoration: none;
        font-weight: 600;
        transition: transform 0.2s, box-shadow 0.2s;
      }
      .btn:hover {
        transform: translateY(-1px);
        box-shadow: 0 12px 24px color-mix(in srgb, var(--primary) 30%, transparent);
      }
    `,
  ],
})
export class SplitPaymentsPageComponent extends SitePageComponent {
  readonly modes: SplitMode[] = [
    {
      name: 'One guest pays',
      description: 'The whole table settles on one bill, with cash, card, transfer or USSD recorded against it.',
    },
    {
      name: 'Separate tabs',
      description: 'Guests who want their own check get their own tab, itemised and easy to read.',
    },
    {
      name: 'Mixed payments',
      description: 'Take part by cash and part by transfer on the same bill. The totals stay clear at closing.',
    },
  ];
}