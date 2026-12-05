import type { NextFunction, Request, Response } from 'express'
import type { UserRole } from '../auth/auth-provider.js'
import { ForbiddenError, UnauthorizedError } from '../errors/app-error.js'

// Autorización por rol. Siempre DESPUÉS de requireAuth: no se puede comprobar un rol sin saber quién eres.
// Uso: router.get('/x', requireAuth, requireRole('reception', 'admin'), handler)
export const requireRole =
  (...roles: UserRole[]) =>
  (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) throw new UnauthorizedError() // 401: no sabemos quién eres
    if (!roles.includes(req.user.role))
      throw new ForbiddenError('Insufficient permissions') // 403: sabemos quién eres y no puedes
    next()
  }
