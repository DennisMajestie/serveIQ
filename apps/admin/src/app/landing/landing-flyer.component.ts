import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Ad, ENVIRONMENT_CONFIG, PublicAdsApiService } from '@serveiq/shared/data-access';

@Component({
  selector: 'app-landing-flyer',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (flyer(); as ad) {
      <aside class="si-flyer" aria-label="Current promotion">
        <div class="si-wrap si-flyer__inner">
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
        </div>
      </aside>
    }
  `,
  styles: `
    .si-flyer { background: var(--si-navy); color: #fff; }
    .si-flyer__inner { display: flex; justify-content: center; padding: .6rem 0; }
    .si-flyer a { position: relative; display: block; width: min(100%, var(--si-max)); }
    .si-flyer img { width: 100%; max-height: 220px; object-fit: cover; border-radius: var(--si-radius-sm); }
    .si-flyer__badge {
      position: absolute; left: 1rem; bottom: 1rem;
      background: var(--si-orange); color: #111;
      padding: .35rem .8rem; border-radius: 999px;
      font-size: .8rem; font-weight: 700;
    }
  `,
})
export class LandingFlyerComponent {
  private readonly ads = inject(PublicAdsApiService);
  private readonly env = inject(ENVIRONMENT_CONFIG);
  private readonly destroyRef = inject(DestroyRef);

  readonly flyer = signal<Ad | null>(null);

  constructor() {
    afterNextRender(() => this.load());
  }

  load(): void {
    const branchId = this.env.publicAdsBranchId;
    if (!branchId) return;
    this.ads
      .getAds(branchId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (ads) => {
          const usable = ads.filter((a) => !!a.imageUrl);
          usable.sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
          this.flyer.set(usable[0] ?? null);
        },
        error: () => this.flyer.set(null),
      });
  }
}
