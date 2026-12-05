import { config } from '../config.js'
import { ForbiddenError, UnauthorizedError } from '../errors/app-error.js'
import { usersRepository } from '../repositories/users.repository.js'
import type { AuthPayload, AuthProvider, UserRole } from './auth-provider.js'

// La tabla users no tiene columna de rol: se deduce de is_admin y type.
//   is_admin = true      -> admin
//   type = 'staff'       -> reception (personal de EDEM)
//   resto (student, entrepreneur) -> recipient (solo reciben paquetes, no operan la app)
function roleOf(user: { isAdmin: boolean; type: unknown }): UserRole {
  if (user.isAdmin) return 'admin'
  return String(user.type).toLowerCase() === 'staff' ? 'reception' : 'recipient'
}

// Modo demo: sin contraseña ni token. Siempre "entra" el usuario DEMO_USER_EMAIL,
// que debe existir en users (lo crea el seed del bloque 1.B).
export const mockProvider: AuthProvider = {
  async authenticate(): Promise<AuthPayload> {
    const user = await usersRepository.findByEmail(config.DEMO_USER_EMAIL)
    if (!user) throw new UnauthorizedError('Demo user not found') // 401: no existe
    if (!user.active) throw new ForbiddenError('Demo user is inactive') // 403: desactivado (columna active)

    const role = roleOf(user)
    // Tener cuenta no basta: solo recepción o admin pueden operar la app.
    if (role !== 'reception' && role !== 'admin') {
      throw new ForbiddenError('Demo user must have reception or admin role')
    }

    return {
      sub: String(user.id),
      email: user.email,
      name: [user.firstName, user.lastName].filter(Boolean).join(' '), // first_name + last_name (last_name puede ser NULL)
      role,
    }
  },
}
