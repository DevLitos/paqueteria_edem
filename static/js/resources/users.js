import { request } from '../api.js'

/**
 * GET /users?search= → array de destinatarios activos que coinciden (máx. 10):
 * [{ id, firstName, lastName, email, type }]
 * `search` se divide en palabras en el back: todas deben aparecer en nombre, apellido o email.
 * @param {string} text
 * @param {{ signal?: AbortSignal }} [options] Para cancelar la búsqueda anterior.
 */
export function searchUsers(text, { signal } = {}) {
  return request(`/users?search=${encodeURIComponent(text)}`, { signal })
}

export function createUser(data) {
  return request('/users', { method: 'POST', body: data })
}

export function importUsers(users) {
  return request('/users/import', { method: 'POST', body: { users } })
}
