import { request } from '../api.js'

// POST /auth/login: { email, password } → 200 { token }
// · 400 si los datos no son válidos · 401 si las credenciales no son válidas (mismo mensaje
// exista o no el email) · 403 si son válidas pero el usuario no tiene acceso (no es de
// recepción o está dado de baja) · 429 tras demasiados intentos fallidos desde la misma IP
// · 404 con AUTH_MODE=microsoft, donde esta ruta no se monta.
// redirectOnAuthError: false porque aquí un 401/403 se muestra en el formulario.
export function login({ email, password }) {
  return request('/auth/login', {
    method: 'POST',
    body: { email, password },
    redirectOnAuthError: false,
  })
}

// GET /auth/me → { user: { sub, email, name } } · 403 si el usuario no es de recepción.
export async function fetchCurrentUser() {
  const { user } = await request('/auth/me')
  return user
}
