import { ForbiddenError, UnauthorizedError } from '../errors/app-error.js'
import { usersRepository } from '../repositories/users.repository.js'
import { verifyAccessToken } from '../services/token.service.js'
import type { AuthPayload, AuthProvider } from './auth-provider.js'
import { hasReceptionAccess, toAuthPayload } from './reception-access.js'

// Autentica cada petición con el JWT propio (Authorization: Bearer <token>), lo haya emitido
// el login local o, en el futuro, el de Microsoft.
export const jwtProvider: AuthProvider = {
  async authenticate(req): Promise<AuthPayload> {
    const header = req.headers.authorization
    if (!header?.startsWith('Bearer ')) {
      throw new UnauthorizedError('Missing or malformed token')
    }

    const userId = verifyAccessToken(header.slice('Bearer '.length))
    // Se recarga el usuario: el token solo dice quién es, no si sigue teniendo acceso.
    const user = await usersRepository.findAuthUserById(userId)
    if (!user) throw new UnauthorizedError('Invalid or expired token') // usuario borrado
    // 403 y no 401: sabemos quién es, pero no tiene acceso (de baja o no es de recepción).
    if (!hasReceptionAccess(user)) throw new ForbiddenError('Access denied')

    return toAuthPayload(user)
  },
}
