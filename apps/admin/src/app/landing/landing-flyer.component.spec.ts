import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { of, throwError } from 'rxjs';
import {
  Ad,
  ENVIRONMENT_CONFIG,
  PublicAdsApiService,
} from '@serveiq/shared/data-access';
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

  const setup = (branchId: string) => {
    TestBed.configureTestingModule({
      imports: [LandingFlyerComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: ENVIRONMENT_CONFIG,
          useValue: { ...environment, publicAdsBranchId: branchId },
        },
      ],
    });
    const getAds = vi.spyOn(TestBed.inject(PublicAdsApiService), 'getAds');
    const fixture: ComponentFixture<LandingFlyerComponent> = TestBed.createComponent(LandingFlyerComponent);
    return { fixture, getAds };
  };

  it('renders the first usable ad as a linked banner with its title', () => {
    const { fixture, getAds } = setup('branch-1');
    getAds.mockReturnValue(of([ad]));

    fixture.componentInstance.load();
    fixture.detectChanges();

    expect(getAds).toHaveBeenCalledWith('branch-1');
    const banner = fixture.nativeElement.querySelector('.si-flyer');
    expect(banner).toBeTruthy();
    expect(banner.querySelector('a').getAttribute('href')).toBe(ad.linkUrl);
    expect(banner.querySelector('img').getAttribute('src')).toBe(ad.imageUrl);
    expect(banner.querySelector('.si-flyer__badge').textContent).toContain('Happy Hour');
  });

  it('picks the lowest sort order and skips ads without an image', () => {
    const { fixture, getAds } = setup('branch-1');
    getAds.mockReturnValue(
      of([
        { ...ad, id: 'ad-2', title: 'No image', imageUrl: undefined, sortOrder: 0 },
        { ...ad, id: 'ad-3', title: 'Later', sortOrder: 5 },
        { ...ad, id: 'ad-4', title: 'First', sortOrder: 2 },
      ]),
    );

    fixture.componentInstance.load();
    fixture.detectChanges();

    expect(fixture.componentInstance.flyer()?.id).toBe('ad-4');
    expect(fixture.nativeElement.textContent).toContain('First');
  });

  it('shows nothing when there are no usable ads', () => {
    const { fixture, getAds } = setup('branch-1');
    getAds.mockReturnValue(of([]));

    fixture.componentInstance.load();
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.si-flyer')).toBeNull();
  });

  it('shows nothing when the request fails', () => {
    const { fixture, getAds } = setup('branch-1');
    getAds.mockReturnValue(throwError(() => new Error('offline')));

    fixture.componentInstance.load();
    fixture.detectChanges();

    expect(fixture.componentInstance.flyer()).toBeNull();
    expect(fixture.nativeElement.querySelector('.si-flyer')).toBeNull();
  });

  it('does not fetch when no landing branch is configured', () => {
    const { fixture, getAds } = setup('');

    fixture.componentInstance.load();
    fixture.detectChanges();

    expect(getAds).not.toHaveBeenCalled();
    expect(fixture.nativeElement.querySelector('.si-flyer')).toBeNull();
  });
});
