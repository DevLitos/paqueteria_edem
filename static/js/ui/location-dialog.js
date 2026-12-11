import { toUserMessage } from '../lib/error-message.js'
import { hideMessage, setPending, showMessage } from './feedback.js'

const ERROR_MESSAGES = {
  404: 'El paquete o la ubicación ya no existen. Actualiza la página.',
  409: 'El paquete ya se ha entregado: no se puede cambiar de ubicación.',
}

export function setupLocationDialog({ dialog, openButton, loadLocations, getCurrent, update, onUpdated }) {
  const form = dialog.querySelector('[data-location-form]')
  const select = form.elements.locationId
  const error = dialog.querySelector('[data-location-dialog-error]')
  const submitButton = dialog.querySelector('[data-location-submit]')
  let loaded = false

  openButton.addEventListener('click', async () => {
    hideMessage(error)
    if (!loaded) {
      try {
        for (const location of await loadLocations()) select.add(new Option(location.code, location.id))
        loaded = true
      } catch (err) {
        showMessage(error, toUserMessage(err))
      }
    }
    select.value = String(getCurrent().locationId ?? '')
    dialog.showModal()
  })

  dialog
    .querySelector('[data-action="cancel-location"]')
    .addEventListener('click', () => dialog.close())

  form.addEventListener('submit', async event => {
    event.preventDefault()
    hideMessage(error)

    const locationId = Number(select.value)
    if (locationId === getCurrent().locationId) return dialog.close()

    setPending(submitButton, true)
    try {
      const pkg = await update(getCurrent().id, locationId)
      dialog.close()
      onUpdated(pkg)
    } catch (err) {
      showMessage(error, toUserMessage(err, ERROR_MESSAGES))
    } finally {
      setPending(submitButton, false)
    }
  })
}
