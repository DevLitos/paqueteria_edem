// Pantalla de login: email + contraseña → token → pantalla de alta.

import { saveToken } from '../api.js'
import { toUserMessage } from '../lib/error-message.js'
import { login } from '../resources/auth.js'
import { hideMessage, setPending, showMessage } from '../ui/feedback.js'

const HOME_PAGE = 'receive.html'
const ACCESS_DENIED_MESSAGE =
  'Acceso denegado: la aplicación es solo para el personal de recepción.'

const LOGIN_ERROR_MESSAGES = {
  401: 'Email o contraseña incorrectos.',
  403: ACCESS_DENIED_MESSAGE,
  // Con AUTH_MODE=microsoft el back no monta POST /auth/login.
  404: 'El inicio de sesión no está disponible en este momento.',
  429: 'Demasiados intentos fallidos. Espera unos minutos y vuelve a intentarlo.',
}

// Motivos con los que api.js devuelve al login (?reason=...).
const SESSION_NOTICES = {
  expired: { text: 'Tu sesión ha caducado. Vuelve a entrar.', modifier: 'banner--info' },
  denied: { text: ACCESS_DENIED_MESSAGE, modifier: 'banner--error' },
}

const form = document.querySelector('[data-login-form]')
const submitButton = form.querySelector('[data-submit]')
const formError = document.querySelector('[data-form-error]')
const sessionNotice = document.querySelector('[data-session-notice]')

function showSessionNotice() {
  const reason = new URLSearchParams(globalThis.location.search).get('reason')
  const notice = SESSION_NOTICES[reason]
  if (!notice) return
  sessionNotice.classList.add(notice.modifier)
  showMessage(sessionNotice, notice.text)
}

async function handleSubmit(event) {
  event.preventDefault()
  hideMessage(formError)
  const { email, password } = Object.fromEntries(new FormData(form))

  setPending(submitButton, true)
  try {
    const { token } = await login({ email: email.trim(), password })
    saveToken(token)
    globalThis.location.replace(HOME_PAGE)
  } catch (error) {
    showMessage(formError, toUserMessage(error, LOGIN_ERROR_MESSAGES))
    form.elements.password.focus()
  } finally {
    setPending(submitButton, false)
  }
}

showSessionNotice()
form.addEventListener('submit', handleSubmit)
