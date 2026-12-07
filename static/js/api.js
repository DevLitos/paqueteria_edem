// Cliente HTTP único del front: todas las peticiones a /api/v1 pasan por aquí.
// - El token se guarda en un único sitio (sessionStorage) y se envía solo si existe.
// - Un 401 (sin sesión o caducada) o un 403 (el usuario no es de recepción) borra el token y
//   devuelve al login con el motivo: el servidor decide si hay sesión y si hay acceso.
// - Los errores (de red o HTTP) se lanzan como ApiError; quien llama decide el mensaje.

const BASE_URL = '/api/v1'
const TOKEN_KEY = 'paqueteria.token'
const LOGIN_PAGE = 'index.html'

// Hay un solo rol (recepción) y lo comprueba requireAuth: un 403 siempre es "acceso denegado".
const AUTH_ERROR_REASONS = { 401: 'expired', 403: 'denied' }

export class ApiError extends Error {
  /**
   * @param {{ status: number, message: string, details?: unknown }} data
   *   status 0 = no se pudo contactar con el servidor.
   */
  constructor({ status, message, details = null }) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.details = details
  }
}

export function saveToken(token) {
  sessionStorage.setItem(TOKEN_KEY, token)
}

function getToken() {
  return sessionStorage.getItem(TOKEN_KEY)
}

function clearToken() {
  sessionStorage.removeItem(TOKEN_KEY)
}

/**
 * Cierra la sesión local y vuelve al login.
 * @param {{ reason?: 'expired' | 'denied' }} [options] El login muestra el aviso correspondiente.
 */
export function goToLogin({ reason } = {}) {
  clearToken()
  globalThis.location.replace(reason ? `${LOGIN_PAGE}?reason=${reason}` : LOGIN_PAGE)
}

function buildHeaders(hasBody) {
  const headers = { Accept: 'application/json' }
  if (hasBody) headers['Content-Type'] = 'application/json'
  const token = getToken()
  if (token) headers.Authorization = `Bearer ${token}`
  return headers
}

// Las respuestas de error pueden no ser JSON (p. ej. el 404 por defecto de Express).
async function readPayload(response) {
  if (response.status === 204) return null
  try {
    return await response.json()
  } catch (error) {
    // Una cancelación a mitad de lectura no es "cuerpo no JSON": se propaga.
    if (error?.name === 'AbortError') throw error
    return null
  }
}

/**
 * Hace una petición a la API y devuelve el cuerpo JSON (o null si no hay).
 * @param {string} path Ruta relativa a /api/v1, p. ej. '/packages'.
 * @param {{ method?: string, body?: unknown, redirectOnAuthError?: boolean, signal?: AbortSignal }} [options]
 *   redirectOnAuthError: false en el propio login, donde un 401 es "credenciales inválidas" y un
 *   403 se muestra en el formulario.
 *   signal: permite cancelar la petición (p. ej. la búsqueda anterior al teclear otra letra).
 * @throws {ApiError} Si se cancela con `signal`, se lanza el AbortError original, no un ApiError.
 */
export async function request(
  path,
  { method = 'GET', body, redirectOnAuthError = true, signal } = {},
) {
  const hasBody = body !== undefined
  let response
  try {
    response = await fetch(`${BASE_URL}${path}`, {
      method,
      headers: buildHeaders(hasBody),
      body: hasBody ? JSON.stringify(body) : undefined,
      signal,
    })
  } catch (error) {
    // Cancelar no es un fallo de red: quien cancela debe poder distinguirlo y no mostrar error.
    if (error?.name === 'AbortError') throw error
    throw new ApiError({ status: 0, message: 'Network error' })
  }

  const payload = await readPayload(response)
  if (response.ok) return payload

  const reason = AUTH_ERROR_REASONS[response.status]
  if (reason && redirectOnAuthError) goToLogin({ reason })
  throw new ApiError({
    status: response.status,
    message: payload?.error ?? response.statusText,
    details: payload?.details,
  })
}
