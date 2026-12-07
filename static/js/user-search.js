// Buscador de destinatario para el formulario de alta (lo monta el 2.C).
// TODO: cuando exista api.js (1.C), usar su función de petición (token incluido) en vez de fetch.

const DEBOUNCE_MS = 300

/**
 * Conecta un <input> con GET /api/v1/users?search y pinta las coincidencias en `results` (un <ul>).
 * - onSelect(user): al elegir uno; user.id es el recipientId del alta.
 * - onClear(): al volver a escribir, para olvidar el elegido y no enviar el paquete a otra persona.
 */
export function setupUserSearch({ input, results, onSelect, onClear }) {
  let timer
  let controller

  input.addEventListener('input', () => {
    onClear?.()
    clearTimeout(timer)
    timer = setTimeout(() => search(input.value.trim()), DEBOUNCE_MS)
  })

  async function search(text) {
    // Cancela la petición anterior para que no pise a la nueva.
    controller?.abort()

    // Sin texto no se busca: se limpia la lista.
    if (!text) {
      results.replaceChildren()
      return
    }

    controller = new AbortController()

    try {
      const res = await fetch(`/api/v1/users?search=${encodeURIComponent(text)}`, {
        signal: controller.signal,
      })
      if (!res.ok) throw new Error(`Error al buscar destinatarios (${res.status})`)
      render(await res.json())
    } catch (error) {
      if (error.name !== 'AbortError') console.error(error)
    }
  }

  function render(users) {
    if (users.length === 0) {
      const empty = document.createElement('li')
      empty.textContent = 'Sin resultados'
      results.replaceChildren(empty)
      return
    }

    results.replaceChildren(
      ...users.map(user => {
        const fullName = `${user.firstName} ${user.lastName ?? ''}`.trim()
        const item = document.createElement('li')
        const button = document.createElement('button')
        button.type = 'button'
        // textContent y no innerHTML: los datos vienen de la BD.
        button.textContent = `${fullName} · ${user.email}`
        button.addEventListener('click', () => {
          input.value = fullName
          results.replaceChildren()
          onSelect(user)
        })
        item.append(button)
        return item
      }),
    )
  }
}
