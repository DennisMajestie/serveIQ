import { RenderMode, ServerRoute } from '@angular/ssr';

/** Marketing pages are built as HTML so search engines and AI assistants can read them. */
export const serverRoutes: ServerRoute[] = [
  ...[
    '',
    'pricing',
    'about',
    'contact',
    'privacy',
    'terms',
    'features/qr-menu',
    'features/pos',
    'features/offline-mode',
    'features/split-payments',
    'compare/serveiq-vs-toast',
    'learn/bill-splitting-guide',
  ].map((path): ServerRoute => ({ path, renderMode: RenderMode.Prerender })),
  { path: '**', renderMode: RenderMode.Client },
];
