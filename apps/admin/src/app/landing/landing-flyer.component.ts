import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Ad, PublicAdsApiService } from '@serveiq/shared/data-access';

@Component({
  selector: 'app-landing-flyer',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (ads().length > 0) {
      <aside class="si-flyer" aria-label="Current promotions">
        <div class="si-wrap si-flyer__inner">
          @if (currentAd(); as ad) {
            <a
              [href]="ad.linkUrl || '/'"
              [attr.target]="ad.linkUrl ? '_blank' : null"
              [attr.rel]="ad.linkUrl ? 'noopener noreferrer' : null"
            >
              <img [src]="ad.imageUrl" [alt]="ad.title || 'Promotion'" loading="eager" />
              @if (ad.title) {
                <span class="si-flyer__badge">{{ ad.title }}</span>
              }
            </a>
          }
        </div>
        @if (ads().length > 1) {
          <div class="si-flyer__dots" role="tablist" aria-label="Choose promotion">
            @for (ad of ads(); track ad.id; let i = $index) {
              <button
                type="button"
                class="si-flyer__dot"
                [class.is-active]="i === currentIndex()"
                [attr.aria-label]="'Promotion ' + (i + 1)"
                [attr.aria-selected]="i === currentIndex()"
                role="tab"
                (click)="select(i)"
              ></button>
            }
          </div>
        }
      </aside>
    }
  `,
  styles: `
    .si-flyer { background: var(--si-navy); color: #fff; padding-bottom: .55rem; }
    .si-flyer__inner { display: flex; justify-content: center; padding: .6rem 0; }
    .si-flyer a { position: relative; display: block; width: min(100%, var(--si-max)); }
    .si-flyer img { width: 100%; max-height: 220px; object-fit: cover; border-radius: var(--si-radius-sm); }
    .si-flyer__badge {
      position: absolute; left: 1rem; bottom: 1rem;
      background: var(--si-orange); color: #111;
      padding: .35rem .8rem; border-radius: 999px;
      font-size: .8rem; font-weight: 700;
    }
    .si-flyer__dots { display: flex; justify-content: center; gap: .45rem; margin-top: .35rem; }
    .si-flyer__dot {
      width: 9px; height: 9px; padding: 0; border: 0; border-radius: 999px;
      background: #ffffff55; cursor: pointer; transition: background .2s ease;
    }
    .si-flyer__dot.is-active { background: var(--si-orange); }
  `,
})
export class LandingFlyerComponent {
  private readonly adsApi = inject(PublicAdsApiService);
  private readonly destroyRef = inject(DestroyRef);

  readonly ads = signal<Ad[]>([]);
  readonly currentIndex = signal(0);
  readonly currentAd = signal<Ad | null>(null);
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor() {
    afterNextRender(() => this.load());
    this.destroyRef.onDestroy(() => this.stopTimer());
  }

  load(): void {
    this.adsApi
      .getLandingAds()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (rows) => {
          const usable = rows
            .filter((a) => !!a.imageUrl)
            .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
          this.ads.set(usable);
          this.currentIndex.set(0);
          this.currentAd.set(usable[0] ?? null);
          this.stopTimer();
          if (usable.length > 1) {
            this.timer = setInterval(() => this.advance(), 5000);
          }
        },
        error: () => {
          this.ads.set([]);
          this.currentAd.set(null);
          this.stopTimer();
        },
      });
  }

  select(index: number): void {
    const list = this.ads();
    if (index < 0 || index >= list.length) return;
    this.currentIndex.set(index);
    this.currentAd.set(list[index]);
    this.stopTimer();
    if (list.length > 1) {
      this.timer = setInterval(() => this.advance(), 5000);
    }
  }

  private advance(): void {
    const list = this.ads();
    if (list.length < 2) return;
    const next = (this.currentIndex() + 1) % list.length;
    this.currentIndex.set(next);
    this.currentAd.set(list[next]);
  }

  private stopTimer(): void {
    if (this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }
}
