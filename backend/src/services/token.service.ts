import jwt from 'jsonwebtoken'
import { z } from 'zod'
import { config } from '../config.js'
import { UnauthorizedError } from '../errors/app-error.js'

// Único sitio donde se firma y verifica el JWT propio. El login local lo usa y el futuro
// flujo de Microsoft lo reutilizará sin cambios (MSAL-auth-integration.md §11).
// Solo lleva `sub` (id del usuario, string por el RFC 7519): nombre, email y acceso se
// recargan de la BD en cada petición, así que desactivar a alguien surte efecto al momento.
const payloadSchema = z.object({ sub: z.string().regex(/^\d+$/) })

export function issueAccessToken(userId: number) {
  return jwt.sign({ sub: String(userId) }, config.JWT_SECRET, {
    algorithm: 'HS256',
    expiresIn: config.JWT_TTL_MINUTES * 60, // en segundos
  })
}

// Devuelve el id del usuario o lanza 401. Sin detalles: no ayudamos al atacante.
export function verifyAccessToken(token: string): number {
  try {
    // algorithms fijado: no se aceptan tokens firmados con otro algoritmo (ni "none")
    const decoded = jwt.verify(token, config.JWT_SECRET, {
      algorithms: ['HS256'],
    })
    return Number(payloadSchema.parse(decoded).sub)
  } catch {
    throw new UnauthorizedError('Invalid or expired token')
  }
}
