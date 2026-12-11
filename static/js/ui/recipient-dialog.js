import { toUserMessage } from '../lib/error-message.js'
import { hideMessage, setPending, showMessage } from './feedback.js'

const ERROR_MESSAGES = {
  400: 'Revisa los datos: el email no es válido o falta algún campo.',
  409: 'Ya existe un destinatario con ese email.',
}

function readOptionalText(value) {
  const text = value.trim()
  return text === '' ? undefined : text
}

export function setupRecipientDialog({ dialog, openButton, create, onCreated }) {
  const form = dialog.querySelector('[data-recipient-form]')
  const error = dialog.querySelector('[data-recipient-error]')
  const submitButton = dialog.querySelector('[data-recipient-submit]')

  openButton.addEventListener('click', () => {
    form.reset()
    hideMessage(error)
    dialog.showModal()
  })

  dialog
    .querySelector('[data-action="cancel-recipient"]')
    .addEventListener('click', () => dialog.close())

  form.addEventListener('submit', async event => {
    event.preventDefault()
    hideMessage(error)

    const data = Object.fromEntries(new FormData(form))
    setPending(submitButton, true)
    try {
      const user = await create({
        firstName: data.firstName.trim(),
        lastName: readOptionalText(data.lastName),
        email: data.email.trim(),
        type: data.type,
        phone: readOptionalText(data.phone),
      })
      dialog.close()
      onCreated(user)
    } catch (err) {
      showMessage(error, toUserMessage(err, ERROR_MESSAGES))
    } finally {
      setPending(submitButton, false)
    }
  })
}
