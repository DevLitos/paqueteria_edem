// Pantalla de detalle de un paquete: GET /packages/:id con quién lo recibió y entregó, y el estado
// del último aviso. Botón "reenviar" (POST /packages/:id/resend-notification) mientras no esté
// entregado. Se abre con detail.html?id=<id>.

import { initShell } from '../app.js'
import { toUserMessage } from '../lib/error-message.js'
import { formatFullName } from '../lib/full-name.js'
import { formatPackageCode } from '../lib/package-code.js'
import { fetchLocations } from '../resources/locations.js'
import {
  getPackage,
  resendPackageNotification,
  updatePackageLocation,
} from '../resources/packages.js'
import { hideMessage, setPending, showMessage } from '../ui/feedback.js'
import { setupLocationDialog } from '../ui/location-dialog.js'

const LOAD_ERROR_MESSAGES = {
  400: 'El identificador del paquete no es válido.',
  404: 'No existe ningún paquete con ese identificador.',
}
const RESEND_ERROR_MESSAGES = {
  404: 'No existe ningún paquete con ese identificador.',
}
const MISSING_ID_MESSAGE = 'Falta el identificador del paquete.'
const RESEND_REQUESTED_MESSAGE =
  'Reenvío solicitado. Pulsa "Actualizar" para ver el estado del aviso.'
const PENDING_DELIVERY_MESSAGE = 'Pendiente'
const NO_NOTIFICATION_MESSAGE = 'Sin avisos'

const packageSection = document.querySelector('[data-package]')
const loadError = document.querySelector('[data-load-error]')
const codeField = packageSection.querySelector('[data-field="code"]')
const ownerField = packageSection.querySelector('[data-field="owner"]')
const locationField = packageSection.querySelector('[data-field="location"]')
const receivedField = packageSection.querySelector('[data-field="received"]')
const deliveredField = packageSection.querySelector('[data-field="delivered"]')
const notificationField = packageSection.querySelector('[data-field="notification"]')
const resendInfo = packageSection.querySelector('[data-resend-info]')
const resendError = packageSection.querySelector('[data-resend-error]')
const resendButton = packageSection.querySelector('[data-action="resend"]')
const refreshButton = packageSection.querySelector('[data-action="refresh"]')
const changeLocationButton = packageSection.querySelector('[data-action="change-location"]')

let currentPackage = null

const rawId = new URLSearchParams(globalThis.location.search).get('id')
// Solo enteros positivos: el back también lo valida, pero así no se hace una petición inútil.
const isValidId = value => /^[1-9]\d*$/.test(value ?? '')

function formatDateTime(value) {
  return new Date(value).toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' })
}

// El back devuelve `emailNotifications` con como mucho el último aviso.
function describeNotification(notification) {
  if (!notification) return NO_NOTIFICATION_MESSAGE
  if (notification.status === 'sent') return `Enviado el ${formatDateTime(notification.sentAt)}`
  if (notification.status === 'failed') return 'Fallido. Puedes reenviar el aviso.'
  return 'Pendiente de envío'
}

function renderPackage(pkg) {
  currentPackage = pkg
  const isDelivered = pkg.status === 'delivered'

  codeField.textContent = formatPackageCode(pkg.id)
  ownerField.textContent = formatFullName(pkg.owner)
  locationField.textContent = pkg.location?.code ?? '—'
  receivedField.textContent = pkg.personalReceptor
    ? `${formatDateTime(pkg.receivedAt)} · ${formatFullName(pkg.personalReceptor)}`
    : formatDateTime(pkg.receivedAt)
  deliveredField.textContent = isDelivered
    ? `${formatDateTime(pkg.deliveredAt)} · ${formatFullName(pkg.personalDeliveredBy ?? {})}`
    : PENDING_DELIVERY_MESSAGE
  notificationField.textContent = describeNotification(pkg.emailNotifications[0])

  // Un paquete entregado no admite reenvío: el código nuevo nunca se podría usar.
  resendButton.hidden = isDelivered
  changeLocationButton.hidden = isDelivered
  packageSection.hidden = false
}

async function loadPackage(id) {
  hideMessage(loadError)
  try {
    renderPackage(await getPackage(id))
  } catch (error) {
    packageSection.hidden = true
    showMessage(loadError, toUserMessage(error, LOAD_ERROR_MESSAGES))
  }
}

async function handleResend(id) {
  hideMessage(resendInfo)
  hideMessage(resendError)

  setPending(resendButton, true)
  try {
    await resendPackageNotification(id)
    showMessage(resendInfo, RESEND_REQUESTED_MESSAGE)
  } catch (error) {
    showMessage(resendError, toUserMessage(error, RESEND_ERROR_MESSAGES))
  } finally {
    setPending(resendButton, false)
  }
}

if (!isValidId(rawId)) {
  showMessage(loadError, MISSING_ID_MESSAGE)
} else {
  const id = Number(rawId)
  resendButton.addEventListener('click', () => handleResend(id))
  refreshButton.addEventListener('click', () => {
    hideMessage(resendInfo)
    loadPackage(id)
  })
  setupLocationDialog({
    dialog: document.querySelector('[data-location-dialog]'),
    openButton: changeLocationButton,
    loadLocations: fetchLocations,
    getCurrent: () => currentPackage,
    update: updatePackageLocation,
    onUpdated: renderPackage,
  })
  loadPackage(id)
}

initShell()
