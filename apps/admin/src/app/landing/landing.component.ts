import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  DOCUMENT,
  ElementRef,
  NgZone,
  ViewEncapsulation,
  afterNextRender,
  computed,
  inject,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  APPS,
  CATEGORIES,
  DEVICES,
  FAQS,
  FLOOR_TABLES,
  ICONS,
  NAV,
  PAY_METHODS,
  PRODUCTS,
  Product,
  RECEIPTS,
  RIBBON,
  SAMPLE_MENU,
  SHOPS,
  SOURCES,
  STORY,
  TABLET_SHOTS,
} from './landing-content';
import { LandingFlyerComponent } from './landing-flyer.component';
import { LandingIconComponent } from './landing-icon.component';
import { LandingMobileComponent } from './landing-mobile.component';
import { LandingWhyComponent } from './landing-why.component';

@Component({
  selector: 'app-landing',
  standalone: true,
  imports: [
    RouterLink,
    LandingIconComponent,
    LandingWhyComponent,
    LandingFlyerComponent,
    LandingMobileComponent,
  ],
  templateUrl: './landing.component.html',
  styleUrl: './landing.component.scss',
  // Every class starts with "si-", so nothing leaks into the dashboard.
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LandingComponent {
  private readonly document = inject(DOCUMENT);

  protected readonly icons = ICONS;
  protected readonly nav = NAV;
  protected readonly ribbon = RIBBON;
  protected readonly floorTables = FLOOR_TABLES;
  protected readonly apps = APPS;
  protected readonly story = STORY;
  protected readonly shops = SHOPS;
  protected readonly sources = SOURCES;
  protected readonly devices = DEVICES;
  protected readonly receipts = RECEIPTS;
  protected readonly tabletShots = TABLET_SHOTS;
  protected readonly faqs = FAQS;
  protected readonly categories = CATEGORIES;
  protected readonly payMethods = PAY_METHODS;
  protected readonly sampleMenu = SAMPLE_MENU;
  protected readonly year = new Date().getFullYear();

  readonly menuOpen = signal(false);
  readonly demoTab = signal<'floor' | 'bill'>('floor');
  readonly shop = signal(0);
  readonly device = signal(0);
  readonly tablet = signal(TABLET_SHOTS.length - 1);
  readonly source = signal(0);
  readonly imported = signal(false);
  readonly online = signal(false);

  readonly category = signal<(typeof CATEGORIES)[number]>('All');
  readonly payMethod = signal<(typeof PAY_METHODS)[number]>('Cash');
  readonly lines = signal<{ product: Product; quantity: number }[]>([]);
  readonly charged = signal(false);

  readonly products = computed(() =>
    PRODUCTS.filter((p) => this.category() === 'All' || p.category === this.category()),
  );
  readonly total = computed(() =>
    this.lines().reduce((sum, l) => sum + l.product.price * l.quantity, 0),
  );
  readonly itemCount = computed(() => this.lines().reduce((sum, l) => sum + l.quantity, 0));

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const zone = inject(NgZone);
    const destroyRef = inject(DestroyRef);
    this.describeForSearch(destroyRef);

    let left = false;
    let stop: (() => void) | undefined;
    destroyRef.onDestroy(() => {
      left = true;
      stop?.();
    });
    afterNextRender(() => {
      if (window.matchMedia?.('(prefers-reduced-motion: no-preference)').matches !== true) return;
      // Outside Angular, so scrolling does not check the whole app each frame.
      zone.runOutsideAngular(async () => {
        const { startLandingAnimations } = await import('./landing-animations');
        if (!left) stop = startLandingAnimations(host);
      });
    });
  }

  /** Sample prices, so always naira. */
  protected money(amount: number): string {
    return '₦' + amount.toLocaleString('en-NG');
  }

  add(product: Product): void {
    // After a paid bill, the next dish starts a new one.
    const lines = this.charged() ? [] : this.lines();
    this.charged.set(false);
    const found = lines.some((l) => l.product === product);
    this.lines.set(
      found
        ? lines.map((l) => (l.product === product ? { ...l, quantity: l.quantity + 1 } : l))
        : [...lines, { product, quantity: 1 }],
    );
  }

  remove(product: Product): void {
    this.lines.update((lines) =>
      lines
        .map((l) => (l.product === product ? { ...l, quantity: l.quantity - 1 } : l))
        .filter((l) => l.quantity > 0),
    );
  }

  charge(): void {
    if (this.lines().length) this.charged.set(true);
  }

  newBill(): void {
    this.lines.set([]);
    this.charged.set(false);
  }

  jump(event: Event, id: string): void {
    event.preventDefault();
    this.menuOpen.set(false);
    const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    this.document.getElementById(id)?.scrollIntoView({ behavior: calm ? 'auto' : 'smooth' });
  }

  /** Angular drops script tags from templates, so this one is added by hand. */
  private describeForSearch(destroyRef: DestroyRef): void {
    // Already there when the page was built ahead of time.
    const script = this.document.getElementById('si-ld') ?? this.document.createElement('script');
    script.id = 'si-ld';
    script.setAttribute('type', 'application/ld+json');
    script.textContent = JSON.stringify([
      {
        '@context': 'https://schema.org',
        '@type': 'SoftwareApplication',
        name: 'ServeIQ',
        applicationCategory: 'BusinessApplication',
        operatingSystem: 'Web',
        url: 'https://serveiqhq.com/',
        description:
          'Restaurant POS made for Nigeria. It reads orders aloud in the kitchen, works without internet, and shows any cash gap at the end of a shift.',
        featureList: APPS.flatMap((a) => a.items),
        offers: { '@type': 'AggregateOffer', priceCurrency: 'NGN', lowPrice: '0', highPrice: '100000', offerCount: 3 },
      },
      {
        '@context': 'https://schema.org',
        '@type': 'Organization',
        name: 'ServeIQ',
        url: 'https://serveiqhq.com/',
        logo: 'https://serveiqhq.com/assets/brand/serveiq-logo.png',
        email: 'hello@serveiq.io',
        telephone: '+2347010361332',
      },
      {
        '@context': 'https://schema.org',
        '@type': 'FAQPage',
        mainEntity: FAQS.map((f) => ({
          '@type': 'Question',
          name: f.q,
          acceptedAnswer: { '@type': 'Answer', text: f.a },
        })),
      },
    ]);
    this.document.head.appendChild(script);
    destroyRef.onDestroy(() => script.remove());
  }
}
