// Cabecera compartida de las pantallas protegidas: usuario actual y cerrar sesión.
// La protección la da el servidor: si /auth/me (o cualquier petición) responde 401 (sin sesión)
// o 403 (no es de recepción), api.js borra el token y vuelve al login con el motivo.

import { goToLogin } from './api.js'
import { toUserMessage } from './lib/error-message.js'
import { fetchCurrentUser } from './resources/auth.js'
import { showMessage } from './ui/feedback.js'

export async function initShell() {
  const userName = document.querySelector('[data-user-name]')
  const shellError = document.querySelector('[data-shell-error]')
  document
    .querySelector('[data-action="logout"]')
    .addEventListener('click', () => goToLogin())

  try {
    const user = await fetchCurrentUser()
    userName.textContent = user.name
  } catch (error) {
    showMessage(shellError, toUserMessage(error))
  }
}
