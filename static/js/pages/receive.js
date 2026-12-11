// Pantalla de alta de paquete: formulario → POST /packages → confirmación con P-<id> en grande
// para que recepción lo escriba a mano en el paquete.
// El destinatario se elige con un buscador (GET /users?search) y la ubicación con un <select>
// (GET /locations).

import { initShell } from '../app.js'
import { toUserMessage } from '../lib/error-message.js'
import { formatFullName } from '../lib/full-name.js'
import { formatPackageCode } from '../lib/package-code.js'
import { fetchLocations } from '../resources/locations.js'
import { createPackage } from '../resources/packages.js'
import { createUser, importUsers, searchUsers } from '../resources/users.js'
import { hideMessage, setPending, showMessage } from '../ui/feedback.js'
import { setupRecipientDialog } from '../ui/recipient-dialog.js'
import { setupRecipientImportDialog } from '../ui/recipient-import-dialog.js'
import { setupUserSearch } from '../ui/user-search.js'

// El back responde 404 cuando el destinatario o la ubicación no existen.
const CREATE_ERROR_MESSAGES = {
  404: 'No existe el destinatario o la ubicación indicados.',
}
const SEARCH_ERROR_MESSAGES = {
  400: 'La búsqueda no es válida. Prueba con otro texto.',
}
const OWNER_REQUIRED_MESSAGE = 'Busca y elige un destinatario de la lista.'

const form = document.querySelector('[data-package-form]')
const submitButton = form.querySelector('[data-submit]')
const formError = document.querySelector('[data-form-error]')
const ownerSearch = form.querySelector('[data-owner-search]')
const ownerIdInput = form.querySelector('[data-owner-id]')
const ownerResults = form.querySelector('[data-owner-results]')
const ownerStatus = form.querySelector('[data-owner-status]')
const ownerError = form.querySelector('[data-owner-error]')
const locationSelect = form.querySelector('[data-location-select]')
const locationPlaceholder = locationSelect.options[0]
const locationError = form.querySelector('[data-location-error]')
const result = document.querySelector('[data-result]')
const resultTitle = result.querySelector('[data-result-title]')
const resultCode = result.querySelector('[data-field="code"]')
const resultOwner = result.querySelector('[data-field="owner"]')
const resultLocation = result.querySelector('[data-field="location"]')
const newPackageButton = result.querySelector('[data-action="new-package"]')

// ---------- Destinatario ----------

// Mientras no haya nadie elegido, el campo de búsqueda es inválido: así el navegador avisa
// con su mensaje nativo al enviar, sin tener que validar a mano el input oculto.
function clearOwner() {
  ownerIdInput.value = ''
  ownerSearch.setCustomValidity(OWNER_REQUIRED_MESSAGE)
  hideMessage(ownerError)
}

function selectOwner(user) {
  ownerIdInput.value = String(user.id)
  ownerSearch.setCustomValidity('')
  hideMessage(ownerError)
}

const userSearch = setupUserSearch({
  input: ownerSearch,
  results: ownerResults,
  status: ownerStatus,
  search: searchUsers,
  onSelect: selectOwner,
  onClear: clearOwner,
  onError: error => showMessage(ownerError, toUserMessage(error, SEARCH_ERROR_MESSAGES)),
})

setupRecipientDialog({
  dialog: document.querySelector('[data-recipient-dialog]'),
  openButton: form.querySelector('[data-action="add-recipient"]'),
  create: createUser,
  onCreated: user => {
    userSearch.reset()
    ownerSearch.value = formatFullName(user)
    ownerStatus.textContent = `Destinatario elegido: ${user.email}`
    selectOwner(user)
  },
})

setupRecipientImportDialog({
  dialog: document.querySelector('[data-import-dialog]'),
  openButton: form.querySelector('[data-action="import-recipients"]'),
  importUsers,
})

// ---------- Ubicación ----------

async function loadLocations() {
  try {
    const locations = await fetchLocations()
    if (locations.length === 0) {
      locationPlaceholder.textContent = 'Sin ubicaciones'
      showMessage(locationError, 'No hay ubicaciones registradas. Avisa a un administrador.')
      return
    }
    locationPlaceholder.textContent = 'Elige una ubicación'
    locationSelect.append(...locations.map(({ id, code }) => new Option(code, String(id))))
    submitButton.disabled = false
  } catch (error) {
    locationPlaceholder.textContent = 'No disponible'
    showMessage(
      locationError,
      `No se pudieron cargar las ubicaciones. ${toUserMessage(error)} Recarga la página.`,
    )
  }
}

// ---------- Alta ----------

function readOptionalText(value) {
  const text = value.trim()
  return text === '' ? undefined : text
}

function readPackageData() {
  const data = Object.fromEntries(new FormData(form))
  return {
    ownerId: Number(data.ownerId),
    locationId: Number(data.locationId),
    sender: readOptionalText(data.sender),
  }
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

// Deja el formulario como recién abierto: sin destinatario elegido, sin resultados de la
// búsqueda anterior ni errores. form.reset() no toca ni el input oculto ni la validez propia.
function handleNewPackageClick() {
  form.reset()
  userSearch.reset()
  clearOwner()
  hideMessage(formError)
  result.hidden = true
  form.hidden = false
  ownerSearch.focus()
}

clearOwner()
form.addEventListener('submit', handleSubmit)
newPackageButton.addEventListener('click', handleNewPackageClick)
loadLocations()
initShell()
