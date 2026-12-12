import type { NextFunction, Request, Response } from 'express'
import { authProvider } from '../auth/index.js'
import type { AuthPayload } from '../auth/auth-provider.js'

// Añade `user` al tipo Request de Express para poder usar req.user con tipos.
declare global {
  namespace Express {
    interface Request {
      user?: AuthPayload
    }
  }
}

// Delega en el proveedor JWT (auth/index.ts): deja el usuario en req.user y el resto
// de la API solo lee eso. Es también la única autorización: el proveedor rechaza con 403
// a quien no es de recepción o está inactivo, así que no hay requireRole.
// Express 5 envía al errorHandler los errores de funciones async.
export async function requireAuth(
  req: Request,
  _res: Response,
  next: NextFunction,
) {
  req.user = await authProvider.authenticate(req)
  next()
}
