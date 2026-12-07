// Pantalla de login: email + contraseña → token → pantalla de alta.

import { saveToken } from '../api.js'
import { toUserMessage } from '../lib/error-message.js'
import { login } from '../resources/auth.js'
import { hideMessage, setPending, showMessage } from '../ui/feedback.js'

const HOME_PAGE = 'receive.html'

const LOGIN_ERROR_MESSAGES = {
  401: 'Email o contraseña incorrectos.',
  // FALTA DEL BACK: mientras no exista POST /auth/login (3.A) la respuesta es 404.
  404: 'El inicio de sesión no está disponible en este momento.',
}

const form = document.querySelector('[data-login-form]')
const submitButton = form.querySelector('[data-submit]')
const formError = document.querySelector('[data-form-error]')
const expiredNotice = document.querySelector('[data-expired-notice]')

function showExpiredNotice() {
  const params = new URLSearchParams(globalThis.location.search)
  expiredNotice.hidden = params.get('expired') !== '1'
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

showExpiredNotice()
form.addEventListener('submit', handleSubmit)
