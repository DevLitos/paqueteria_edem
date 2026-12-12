import { hasReceptionAccess } from '../auth/reception-access.js'
import { config } from '../config.js'
import {
  ForbiddenError,
  NotImplementedError,
  UnauthorizedError,
} from '../errors/app-error.js'
import { usersRepository } from '../repositories/users.repository.js'
import type { LoginInput } from '../schemas/auth.schema.js'
import { hashPassword, isPasswordHash, verifyPassword } from './password.js'
import { issueAccessToken } from './token.service.js'

// Hash de una contraseña que nadie tiene. Si el email no existe, o el usuario no tiene
// contraseña ("!"), se verifica contra él igualmente: el login tarda lo mismo y el tiempo
// de respuesta no delata qué emails existen.
const DUMMY_HASH = await hashPassword('dummy-password-for-timing')

export const authService = {
  // El servidor es la única fuente de verdad del modo: el front lo consulta aquí.
  // Solo el modo: el front no necesita nada más.
  getConfig: () => ({ mode: config.AUTH_MODE }),

  // POST /auth/login → { token }. 401 genérico si las credenciales no son válidas;
  // 403 solo si la contraseña es correcta pero el usuario no tiene acceso.
  async login({ email, password }: LoginInput) {
    const user = await usersRepository.findForLogin(email)
    const hasPassword = user !== null && isPasswordHash(user.passwordHash)
    const valid = await verifyPassword(
      password,
      hasPassword ? user.passwordHash : DUMMY_HASH,
    )
    if (!user || !hasPassword || !valid) {
      throw new UnauthorizedError('Invalid credentials')
    }

    // Solo tras una contraseña correcta se revela que no tiene acceso.
    if (!hasReceptionAccess(user)) throw new ForbiddenError('Access denied')
    return { token: issueAccessToken(user.id) }
  },

  // Con AUTH_MODE=microsoft: pendiente (plan, sección 7).
  microsoftLogin: () => {
    throw new NotImplementedError(
      'Microsoft authentication is not implemented yet',
    )
  },
}
