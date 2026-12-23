import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ENVIRONMENT_CONFIG } from '@serveiq/shared/data-access';
import { environment } from '../../environments/environment';
import { LandingComponent } from './landing.component';

describe('LandingComponent', () => {
  let fixture: ComponentFixture<LandingComponent>;
  const page = () => fixture.nativeElement as HTMLElement;
  const tap = (label: string) => {
    const button = Array.from(page().querySelectorAll('button')).find((b) =>
      (b.getAttribute('aria-label') ?? b.textContent ?? '').includes(label),
    );
    if (!button) throw new Error(`No "${label}" button`);
    button.click();
    fixture.detectChanges();
  };
  const bill = () => page().querySelector('.si-demo-bill')?.textContent ?? '';

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: ENVIRONMENT_CONFIG, useValue: { ...environment, publicAdsBranchId: '' } },
      ],
    });
    fixture = TestBed.createComponent(LandingComponent);
    fixture.detectChanges();
  });

  it('closes a sample bill, then starts a new one', () => {
    tap('Live bill');
    expect(page().querySelector<HTMLButtonElement>('.si-charge')?.disabled).toBe(true);
    tap('Jollof rice');
    tap('Jollof rice');
    tap('Chapman');
    expect(bill()).toContain('₦11,200');
    tap('Remove one Chapman');
    tap('Charge ₦9,000');
    expect(bill()).toContain('₦9,000 paid by cash');

    tap('Pepper soup');
    expect(bill()).toContain('Open');
    expect(bill()).toContain('Charge ₦5,800');
  });

  it('leads to sign-up, log-in and plans', () => {
    const links = Array.from(page().querySelectorAll('a')).map((a) => a.getAttribute('href'));
    [
      'https://www.serveiqhq.com/register',
      'https://www.serveiqhq.com/login',
      '/pricing',
      '/privacy',
      '/terms',
    ].forEach((href) => expect(links).toContain(href));
  });

  it('describes the page for search engines only while it is open', () => {
    const data = () => document.head.querySelectorAll('script[type="application/ld+json"]').length;
    expect(data()).toBe(1);
    fixture.destroy();
    expect(data()).toBe(0);
  });
});
