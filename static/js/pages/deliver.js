import { initShell } from '../app.js'
import { toUserMessage } from '../lib/error-message.js'
import { formatFullName } from '../lib/full-name.js'
import { formatPackageCode } from '../lib/package-code.js'
import { deliverPackage, verifyPickupCode } from '../resources/packages.js'
import { hideMessage, setPending, showMessage } from '../ui/feedback.js'

const ERROR_MESSAGES = {
  400: 'El código tiene que ser de 7 dígitos.',
  404: 'Código incorrecto. Compruébalo con el destinatario.',
  409: 'Este paquete ya se entregó.',
  410: 'El código ha caducado. Hay que reenviar el aviso al destinatario.',
  429: 'Demasiados intentos fallidos. Espera un minuto.',
}
const INVALID_CODE_MESSAGE = 'Escribe solo los 7 dígitos del código.'

const form = document.querySelector('[data-code-form]')
const codeInput = form.querySelector('[data-code]')
const verifyButton = form.querySelector('[data-verify]')
const formError = form.querySelector('[data-form-error]')
const success = document.querySelector('[data-success]')
const result = document.querySelector('[data-result]')
const resultTitle = result.querySelector('[data-result-title]')
const resultCode = result.querySelector('[data-field="code"]')
const resultOwner = result.querySelector('[data-field="owner"]')
const resultLocation = result.querySelector('[data-field="location"]')
const deliverError = result.querySelector('[data-deliver-error]')
const deliverButton = result.querySelector('[data-action="deliver"]')
const cancelButton = result.querySelector('[data-action="cancel"]')

let verifiedCode = null

function hideResult() {
  verifiedCode = null
  result.hidden = true
  hideMessage(deliverError)
}

function resetForm() {
  hideResult()
  form.reset()
  codeInput.focus()
}

async function handleVerify(event) {
  event.preventDefault()
  hideMessage(formError)
  hideMessage(success)
  hideResult()

  const code = codeInput.value.replace(/\s/g, '')
  if (!/^\d{7}$/.test(code)) {
    showMessage(formError, INVALID_CODE_MESSAGE)
    codeInput.focus()
    return
  }

  setPending(verifyButton, true)
  try {
    const found = await verifyPickupCode(code)
    verifiedCode = code
    resultCode.textContent = formatPackageCode(found.id)
    resultOwner.textContent = formatFullName(found.owner)
    resultLocation.textContent = found.location?.code ?? '—'
    result.hidden = false
    resultTitle.focus()
  } catch (error) {
    showMessage(formError, toUserMessage(error, ERROR_MESSAGES))
  } finally {
    setPending(verifyButton, false)
  }
}

async function handleDeliver() {
  hideMessage(deliverError)

  setPending(deliverButton, true)
  try {
    const delivered = await deliverPackage(verifiedCode)
    const time = new Date(delivered.deliveredAt).toLocaleTimeString('es-ES', {
      hour: '2-digit',
      minute: '2-digit',
    })
    resetForm()
    showMessage(success, `Paquete ${formatPackageCode(delivered.id)} entregado a las ${time}.`)
  } catch (error) {
    showMessage(deliverError, toUserMessage(error, ERROR_MESSAGES))
  } finally {
    setPending(deliverButton, false)
  }
}

form.addEventListener('submit', handleVerify)
codeInput.addEventListener('input', () => {
  if (verifiedCode !== null) hideResult()
})
deliverButton.addEventListener('click', handleDeliver)
cancelButton.addEventListener('click', resetForm)
initShell()
