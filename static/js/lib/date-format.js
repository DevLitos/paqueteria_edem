// Fecha y hora cortas en español (p. ej. "12/12/26, 10:35"). Las fechas llegan en ISO de la API.
const formatter = new Intl.DateTimeFormat('es-ES', { dateStyle: 'short', timeStyle: 'short' })

/**
 * @param {string | null | undefined} value Fecha ISO o null.
 * @param {string} [empty] Qué mostrar si no hay fecha.
 */
export function formatDateTime(value, empty = '—') {
  return value ? formatter.format(new Date(value)) : empty
}
