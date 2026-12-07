// Buscador de destinatario: conecta un <input> con una función de búsqueda y pinta las
// coincidencias en una lista. Solo toca el DOM: la llamada a la API se inyecta con `search`
// (en la pantalla, `searchUsers` de resources/users.js), así que aquí no hay fetch ni token.

import { formatFullName } from '../lib/full-name.js'

const DEBOUNCE_MS = 300

const STATUS_SEARCHING = 'Buscando…'
const STATUS_NO_RESULTS = 'Sin resultados'

function resultsStatus(count) {
  return count === 1 ? '1 resultado' : `${count} resultados`
}

/**
 * @param {object} options
 * @param {HTMLInputElement} options.input Campo donde se escribe.
 * @param {HTMLElement} options.results Lista (un <ul>) donde se pintan las coincidencias.
 * @param {HTMLElement} options.status Región `role="status"` donde se anuncia el estado:
 *   buscando, nº de resultados, sin resultados o el destinatario elegido.
 * @param {(text: string, options: { signal: AbortSignal }) => Promise<Array>} options.search
 *   Hace la búsqueda; debe aceptar `signal` para poder cancelarla.
 * @param {(user: object) => void} options.onSelect Al elegir uno; user.id es el ownerId del alta.
 * @param {() => void} [options.onClear] Al volver a escribir: hay que olvidar el elegido para
 *   no enviar el paquete a otra persona.
 * @param {(error: unknown) => void} [options.onError] Si la búsqueda falla (no si se cancela).
 * @returns {{ reset: () => void }} `reset` cancela lo pendiente y vacía lista y estado.
 */
export function setupUserSearch({ input, results, status, search, onSelect, onClear, onError }) {
  let timer
  let controller

  function setStatus(text) {
    status.textContent = text
  }

  // Cancela el debounce pendiente y la petición en curso: una respuesta tardía no debe pintar
  // resultados de un texto que ya no está en el campo.
  function cancelPending() {
    clearTimeout(timer)
    controller?.abort()
  }

  input.addEventListener('input', () => {
    cancelPending()
    onClear?.()
    timer = setTimeout(() => runSearch(input.value.trim()), DEBOUNCE_MS)
  })

  async function runSearch(text) {
    // Sin texto no se busca: se limpia la lista.
    if (!text) {
      results.replaceChildren()
      setStatus('')
      return
    }

    const current = new AbortController()
    controller = current
    setStatus(STATUS_SEARCHING)

    try {
      render(await search(text, { signal: current.signal }))
    } catch (error) {
      if (error?.name === 'AbortError') return // cancelada: la búsqueda nueva manda
      results.replaceChildren()
      setStatus('')
      onError?.(error)
    }
  }

  function render(users) {
    setStatus(users.length === 0 ? STATUS_NO_RESULTS : resultsStatus(users.length))

    results.replaceChildren(
      ...users.map(user => {
        const fullName = formatFullName(user)
        const item = document.createElement('li')
        item.className = 'user-search__item'
        const button = document.createElement('button')
        button.type = 'button'
        button.className = 'user-search__option'
        // textContent y no innerHTML: los datos vienen de la BD.
        button.textContent = `${fullName} · ${user.email}`
        button.addEventListener('click', () => {
          input.value = fullName
          results.replaceChildren()
          setStatus(`Destinatario elegido: ${user.email}`)
          onSelect(user)
        })
        item.append(button)
        return item
      }),
    )
  }

  return {
    reset() {
      cancelPending()
      results.replaceChildren()
      setStatus('')
    },
  }
}
