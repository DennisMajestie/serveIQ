import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, TitleStrategy, provideRouter } from '@angular/router';
import { SeoTitleStrategy } from './seo-title.strategy';

@Component({ template: '' })
class PageComponent {}

describe('SeoTitleStrategy', () => {
  const robots = () => document.head.querySelector('meta[name="robots"]')?.getAttribute('content');
  const canonical = () => document.head.querySelector('link[rel="canonical"]')?.getAttribute('href');

  it('gives public pages their own address and keeps the rest out of search', async () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'pricing', title: 'Plans', data: { description: 'Plans in naira.' }, component: PageComponent },
          { path: 'old', title: 'Old', data: { description: 'Old page.', noindex: true }, component: PageComponent },
          { path: 'app', component: PageComponent },
        ]),
        { provide: TitleStrategy, useClass: SeoTitleStrategy },
      ],
    });
    const router = TestBed.inject(Router);

    await router.navigateByUrl('/pricing?ref=ad');
    expect(document.title).toBe('Plans');
    expect(canonical()).toBe('https://serveiqhq.com/pricing');
    expect(robots()).toContain('index, follow');

    await router.navigateByUrl('/old');
    expect(robots()).toBe('noindex');

    await router.navigateByUrl('/app');
    expect(canonical()).toBeUndefined();
    expect(robots()).toBe('noindex');
  });
});
