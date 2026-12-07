// Mensajes y estado "pendiente" de los controles. Solo toca el DOM.

/** Muestra un mensaje como texto (nunca como HTML). */
export function showMessage(element, text) {
  element.textContent = text
  element.hidden = false
}

export function hideMessage(element) {
  element.textContent = ''
  element.hidden = true
}

/**
 * Deshabilita el botón mientras hay una petición en curso (evita el doble envío).
 * Si el botón tiene data-pending-label, cambia su texto mientras espera.
 */
export function setPending(button, isPending) {
  button.dataset.idleLabel ??= button.textContent
  button.disabled = isPending
  button.setAttribute('aria-busy', String(isPending))
  const pendingLabel = button.dataset.pendingLabel ?? button.dataset.idleLabel
  button.textContent = isPending ? pendingLabel : button.dataset.idleLabel
}
