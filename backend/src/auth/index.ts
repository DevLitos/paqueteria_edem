import { config } from '../config.js';
import type { AuthProvider } from './auth-provider.js';
import { microsoftProvider } from './microsoft.provider.js';
import { mockProvider } from './mock.provider.js';

// Único sitio donde se mira AUTH_MODE para elegir proveedor.
export const authProvider: AuthProvider =
  config.AUTH_MODE === 'microsoft' ? microsoftProvider : mockProvider;
