import type { AuthPayload } from './auth-provider.js'

// Lo mínimo de un usuario para decidir el acceso y construir req.user.
type AccessUser = {
  id: number
  email: string
  firstName: string
  lastName: string | null
  active: boolean
  isReception: boolean
}

// Única regla de acceso de la app: usuario activo y de recepción. La aplican el proveedor JWT
// (en cada petición) y el login (al emitir el token); el futuro login de Microsoft también.
export const hasReceptionAccess = (user: AccessUser) =>
  user.active && user.isReception

export const toAuthPayload = (user: AccessUser): AuthPayload => ({
  sub: String(user.id),
  email: user.email,
  name: [user.firstName, user.lastName].filter(Boolean).join(' '), // last_name puede ser NULL
})
