import { config } from '../config.js'
import { ForbiddenError, UnauthorizedError } from '../errors/app-error.js'
import { usersRepository } from '../repositories/users.repository.js'
import type { AuthPayload, AuthProvider } from './auth-provider.js'

// Modo demo: sin contraseña ni token. Siempre "entra" el usuario DEMO_USER_EMAIL,
// que debe existir en users (lo crea el seed). Aplica la misma regla de acceso que tendrá
// el login real: activo y de recepción; si no, 403.
export const mockProvider: AuthProvider = {
  async authenticate(): Promise<AuthPayload> {
    const user = await usersRepository.findByEmail(config.DEMO_USER_EMAIL)
    if (!user) throw new UnauthorizedError('Demo user not found') // 401: no existe
    // 403: la app es solo para recepción (inactivos y destinatarios no entran).
    if (!user.active || !user.isReception) throw new ForbiddenError('Access denied')

    return {
      sub: String(user.id),
      email: user.email,
      name: [user.firstName, user.lastName].filter(Boolean).join(' '), // last_name puede ser NULL
    }
  },
}
