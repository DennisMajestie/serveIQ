import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { of, throwError } from 'rxjs';
import { Ad, ENVIRONMENT_CONFIG, PublicAdsApiService } from '@serveiq/shared/data-access';
import { environment } from '../../environments/environment';
import { LandingFlyerComponent } from './landing-flyer.component';

describe('LandingFlyerComponent', () => {
  const ad: Ad = {
    id: 'ad-1',
    title: 'Happy Hour',
    imageUrl: 'https://example.com/flyer.png',
    linkUrl: 'https://example.com/offer',
    isActive: true,
    sortOrder: 1,
  };

  const setup = () => {
    TestBed.configureTestingModule({
      imports: [LandingFlyerComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ENVIRONMENT_CONFIG, useValue: environment },
      ],
    });
    const getLandingAds = vi.spyOn(PublicAdsApiService.prototype, 'getLandingAds');
    const fixture: ComponentFixture<LandingFlyerComponent> = TestBed.createComponent(
      LandingFlyerComponent,
    );
    return { fixture, getLandingAds };
  };

  afterEach(() => vi.restoreAllMocks());

  it('fetches universal ads with no branch and renders the first as a linked banner', () => {
    const { fixture, getLandingAds } = setup();
    getLandingAds.mockReturnValue(of([ad]));

    fixture.componentInstance.load();
    fixture.detectChanges();

    expect(getLandingAds).toHaveBeenCalledTimes(1);
    const banner = fixture.nativeElement.querySelector('.si-flyer');
    expect(banner).toBeTruthy();
    expect(banner.querySelector('a').getAttribute('href')).toBe(ad.linkUrl);
    expect(banner.querySelector('img').getAttribute('src')).toBe(ad.imageUrl);
    expect(banner.querySelector('.si-flyer__badge').textContent).toContain('Happy Hour');
    expect(fixture.nativeElement.querySelector('.si-flyer__dots')).toBeNull();
  });

  it('shows all usable ads sorted by sortOrder with dots and supports manual selection', () => {
    const { fixture, getLandingAds } = setup();
    getLandingAds.mockReturnValue(
      of([
        { ...ad, id: 'ad-2', title: 'No image', imageUrl: undefined, sortOrder: 0 },
        { ...ad, id: 'ad-3', title: 'Later', sortOrder: 5 },
        { ...ad, id: 'ad-4', title: 'First', sortOrder: 2 },
      ]),
    );

    fixture.componentInstance.load();
    fixture.detectChanges();

    expect(fixture.componentInstance.ads().map((a) => a.id)).toEqual(['ad-4', 'ad-3']);
    expect(fixture.componentInstance.currentAd()?.id).toBe('ad-4');
    expect(fixture.nativeElement.querySelectorAll('.si-flyer__dot').length).toBe(2);
    expect(fixture.nativeElement.textContent).toContain('First');

    fixture.componentInstance.select(1);
    fixture.detectChanges();
    expect(fixture.componentInstance.currentAd()?.id).toBe('ad-3');
    expect(fixture.nativeElement.textContent).toContain('Later');
  });

  it('shows nothing when there are no usable ads', () => {
    const { fixture, getLandingAds } = setup();
    getLandingAds.mockReturnValue(of([]));

    fixture.componentInstance.load();
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.si-flyer')).toBeNull();
  });

  it('shows nothing when the request fails', () => {
    const { fixture, getLandingAds } = setup();
    getLandingAds.mockReturnValue(throwError(() => new Error('offline')));

    fixture.componentInstance.load();
    fixture.detectChanges();

    expect(fixture.componentInstance.currentAd()).toBeNull();
    expect(fixture.nativeElement.querySelector('.si-flyer')).toBeNull();
  });
});
