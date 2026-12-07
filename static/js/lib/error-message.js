// Traduce un error de la API a un mensaje comprensible en español.
// El back responde en inglés ({ error: '...' }); al usuario no se le muestran esos textos crudos.

const STATUS_MESSAGES = {
  0: 'No se pudo conectar con el servidor. Comprueba la conexión e inténtalo de nuevo.',
  400: 'Hay datos que no son válidos. Revisa el formulario.',
  401: 'Tu sesión ha caducado. Vuelve a entrar.',
  403: 'Acceso denegado: la aplicación es solo para el personal de recepción.',
  404: 'No se ha encontrado lo que buscabas.',
  409: 'La operación entra en conflicto con los datos actuales.',
  429: 'Demasiadas peticiones. Espera un momento y vuelve a intentarlo.',
}

const SERVER_ERROR_MESSAGE = 'Error del servidor. Inténtalo de nuevo en unos minutos.'
const UNKNOWN_ERROR_MESSAGE = 'Ha ocurrido un error inesperado. Inténtalo de nuevo.'

/**
 * @param {unknown} error Normalmente un ApiError (tiene `status`).
 * @param {Record<number, string>} [overrides] Mensajes propios de la pantalla por código HTTP.
 * @returns {string}
 */
export function toUserMessage(error, overrides = {}) {
  const status = error?.status
  if (typeof status !== 'number') return UNKNOWN_ERROR_MESSAGE
  if (status in overrides) return overrides[status]
  if (status >= 500) return SERVER_ERROR_MESSAGE
  return STATUS_MESSAGES[status] ?? UNKNOWN_ERROR_MESSAGE
}
