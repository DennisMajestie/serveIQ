import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ENVIRONMENT_CONFIG } from '@serveiq/shared/data-access';
import { environment } from '../../environments/environment';
import { LandingMobileComponent } from './landing-mobile.component';

describe('LandingMobileComponent', () => {
  let fixture: ReturnType<typeof TestBed.createComponent<LandingMobileComponent>>;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [LandingMobileComponent],
      providers: [
        provideRouter([]),
        { provide: ENVIRONMENT_CONFIG, useValue: { ...environment, publicAdsBranchId: '' } },
      ],
    });
    fixture = TestBed.createComponent(LandingMobileComponent);
    fixture.detectChanges();
  });

  it('opens and closes the menu', () => {
    const page = fixture.nativeElement as HTMLElement;
    const button = () => page.querySelector<HTMLButtonElement>('.sm-menu-btn')!;

    expect(button().getAttribute('aria-expanded')).toBe('false');
    expect(page.querySelector('.sm-mobile-nav')).toBeNull();

    button().click();
    fixture.detectChanges();
    expect(button().getAttribute('aria-expanded')).toBe('true');
    expect(page.querySelectorAll('.sm-mobile-nav a').length).toBeGreaterThan(0);

    button().click();
    fixture.detectChanges();
    expect(page.querySelector('.sm-mobile-nav')).toBeNull();
  });

  it('routes login and trial links to the real pages', () => {
    const links = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('a')).map((a) =>
      a.getAttribute('href'),
    );
    expect(links).toContain('https://www.serveiqhq.com/login');
    expect(links).toContain('https://www.serveiqhq.com/register');
  });
});
