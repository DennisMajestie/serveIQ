import {
  ApplicationConfig,
  ErrorHandler,
} from '@angular/core';
import { provideClientHydration } from '@angular/platform-browser';
import { provideRouter, TitleStrategy } from '@angular/router';
import {
  provideHttpClient,
  withInterceptorsFromDi,
  HTTP_INTERCEPTORS,
  withXhr
} from '@angular/common/http';
import { AuthInterceptor, ENVIRONMENT_CONFIG } from '@serveiq/shared/data-access';
import { appRoutes } from './app.routes';
import { environment } from '../environments/environment';
import { SeoTitleStrategy } from './core/seo-title.strategy';
import { ChunkErrorHandler } from './core/chunk-error-handler.class';

export const appConfig: ApplicationConfig = {
  providers: [
    provideRouter(appRoutes),
    provideClientHydration(),
    { provide: TitleStrategy, useClass: SeoTitleStrategy },
    provideHttpClient(withXhr(), withInterceptorsFromDi()),
    {
      provide: HTTP_INTERCEPTORS,
      useClass: AuthInterceptor,
      multi: true,
    },
    {
      provide: ENVIRONMENT_CONFIG,
      useValue: environment,
    },
    {
      provide: ErrorHandler,
      useClass: ChunkErrorHandler,
    },
  ],
};
