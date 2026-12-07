import { request } from '../api.js'

// FALTA DEL BACK: POST /auth/login no existe todavía (bloque 3.A).
// Contrato acordado: { email, password } → 200 { token } · 401 si las credenciales no son válidas
// · 403 si son válidas pero el usuario no es de recepción (único rol de la app).
// Hasta entonces responde 404 y el login muestra el error. Además, el seed guarda "!" como
// contraseña, así que nadie puede entrar hasta que 3.A añada contraseñas Argon2id al seed.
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
