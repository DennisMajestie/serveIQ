import { DOCUMENT, Injectable, inject } from '@angular/core';
import { Meta, Title } from '@angular/platform-browser';
import { RouterStateSnapshot, TitleStrategy } from '@angular/router';

const SITE = 'https://serveiqhq.com';

/**
 * Sets the title, description, canonical link and robots rule for each page.
 * A route is public when its data has a `description`. All others are kept out
 * of search results.
 */
@Injectable()
export class SeoTitleStrategy extends TitleStrategy {
  private readonly title = inject(Title);
  private readonly meta = inject(Meta);
  private readonly document = inject(DOCUMENT);

  override updateTitle(state: RouterStateSnapshot): void {
    let route = state.root;
    while (route.firstChild) route = route.firstChild;
    const description: string | undefined = route.data['description'];
    const title = this.buildTitle(state) ?? 'ServeIQ';

    this.title.setTitle(title);
    this.meta.updateTag({
      name: 'robots',
      content: description && !route.data['noindex'] ? 'index, follow, max-image-preview:large' : 'noindex',
    });
    this.canonical(description ? SITE + state.url.split(/[?#]/)[0] : null);
    if (!description) return;

    const url = SITE + state.url.split(/[?#]/)[0];
    this.meta.updateTag({ name: 'description', content: description });
    this.meta.updateTag({ property: 'og:title', content: title });
    this.meta.updateTag({ property: 'og:description', content: description });
    this.meta.updateTag({ property: 'og:url', content: url });
    this.meta.updateTag({ name: 'twitter:title', content: title });
    this.meta.updateTag({ name: 'twitter:description', content: description });
  }

  private canonical(href: string | null): void {
    let link = this.document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!href) {
      link?.remove();
      return;
    }
    if (!link) {
      link = this.document.createElement('link');
      link.setAttribute('rel', 'canonical');
      this.document.head.appendChild(link);
    }
    link.setAttribute('href', href);
  }
}
