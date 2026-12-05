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

// Agnóstico al proveedor (mock o microsoft): deja el usuario en req.user y el resto
// de la API solo lee eso. Express 5 envía al errorHandler los errores de funciones async.
export async function requireAuth(
  req: Request,
  _res: Response,
  next: NextFunction,
) {
  req.user = await authProvider.authenticate(req)
  next()
}
