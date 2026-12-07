// Pantalla de alta de paquete: formulario → POST /packages → confirmación con P-<id> en grande
// para que recepción lo escriba a mano en el paquete.

import { initShell } from '../app.js'
import { toUserMessage } from '../lib/error-message.js'
import { formatPackageCode } from '../lib/package-code.js'
import { createPackage } from '../resources/packages.js'
import { hideMessage, setPending, showMessage } from '../ui/feedback.js'

// El back responde 404 cuando el destinatario o la ubicación no existen.
const CREATE_ERROR_MESSAGES = {
  404: 'No existe el destinatario o la ubicación indicados.',
}

const form = document.querySelector('[data-package-form]')
const submitButton = form.querySelector('[data-submit]')
const formError = document.querySelector('[data-form-error]')
const result = document.querySelector('[data-result]')
const resultTitle = result.querySelector('[data-result-title]')
const resultCode = result.querySelector('[data-field="code"]')
const resultOwner = result.querySelector('[data-field="owner"]')
const resultLocation = result.querySelector('[data-field="location"]')
const newPackageButton = result.querySelector('[data-action="new-package"]')

function readOptionalText(value) {
  const text = value.trim()
  return text === '' ? undefined : text
}

function readPackageData() {
  const data = Object.fromEntries(new FormData(form))
  return {
    ownerId: Number(data.ownerId),
    locationId: Number(data.locationId),
    trackingCode: readOptionalText(data.trackingCode),
    sender: readOptionalText(data.sender),
  }
}

function formatFullName({ firstName, lastName }) {
  return [firstName, lastName].filter(Boolean).join(' ')
}

function showResult(createdPackage) {
  resultCode.textContent = formatPackageCode(createdPackage.id)
  resultOwner.textContent = formatFullName(createdPackage.owner)
  resultLocation.textContent = createdPackage.location?.code ?? '—'
  form.hidden = true
  result.hidden = false
  resultTitle.focus()
}

async function handleSubmit(event) {
  event.preventDefault()
  hideMessage(formError)

  setPending(submitButton, true)
  try {
    showResult(await createPackage(readPackageData()))
  } catch (error) {
    showMessage(formError, toUserMessage(error, CREATE_ERROR_MESSAGES))
  } finally {
    setPending(submitButton, false)
  }
}

function handleNewPackageClick() {
  form.reset()
  result.hidden = true
  form.hidden = false
  form.elements.ownerId.focus()
}

form.addEventListener('submit', handleSubmit)
newPackageButton.addEventListener('click', handleNewPackageClick)
initShell()
