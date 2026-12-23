import { InjectionToken } from '@angular/core';

export interface EnvironmentConfig {
  apiUrl: string;
  nemotronUrl: string;
  publicMenuBaseUrl: string;
  adminBaseUrl?: string;
  production: boolean;
  publicAdsBranchId?: string;
}

export const ENVIRONMENT_CONFIG = new InjectionToken<EnvironmentConfig>('ENVIRONMENT_CONFIG');