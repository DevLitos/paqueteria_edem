import type { AuthProvider } from './auth-provider.js'
import { jwtProvider } from './jwt.provider.js'

// Proveedor con el que requireAuth autentica las peticiones: siempre el JWT propio.
// AUTH_MODE no cambia esto, solo decide qué rutas de login se montan (auth.routes.ts).
export const authProvider: AuthProvider = jwtProvider
