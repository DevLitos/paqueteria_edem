import { toUserMessage } from '../lib/error-message.js'
import { IMPORT_CHUNK_SIZE, parseRecipientsCsv } from '../lib/recipients-csv.js'
import { hideMessage, setPending, showMessage } from './feedback.js'

const ERROR_MESSAGES = {
  400: 'El servidor ha rechazado el fichero: revisa los emails y los campos de cada línea.',
  413: 'El fichero es demasiado grande. Divídelo en varios más pequeños.',
}

async function readFileText(file) {
  const bytes = await file.arrayBuffer()
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    return new TextDecoder('windows-1252').decode(bytes)
  }
}

export function setupRecipientImportDialog({ dialog, openButton, importUsers }) {
  const form = dialog.querySelector('[data-import-form]')
  const error = dialog.querySelector('[data-import-error]')
  const result = dialog.querySelector('[data-import-result]')
  const submitButton = dialog.querySelector('[data-import-submit]')

  openButton.addEventListener('click', () => {
    form.reset()
    hideMessage(error)
    hideMessage(result)
    dialog.showModal()
  })

  dialog
    .querySelector('[data-action="close-import"]')
    .addEventListener('click', () => dialog.close())

  form.addEventListener('submit', async event => {
    event.preventDefault()
    hideMessage(error)
    hideMessage(result)

    const file = new FormData(form).get('file')
    const { users, errors } = parseRecipientsCsv(await readFileText(file))

    if (errors.length > 0) return showMessage(error, errors.join('\n'))
    if (users.length === 0) return showMessage(error, 'El fichero no tiene destinatarios.')

    setPending(submitButton, true)
    let created = 0
    let skipped = 0
    try {
      for (let i = 0; i < users.length; i += IMPORT_CHUNK_SIZE) {
        const chunk = await importUsers(users.slice(i, i + IMPORT_CHUNK_SIZE))
        created += chunk.created
        skipped += chunk.skipped
      }
      form.reset()
      showMessage(
        result,
        `Importados: ${created}.` + (skipped > 0 ? ` Ya existían o estaban repetidos: ${skipped}.` : ''),
      )
    } catch (err) {
      const partial =
        created + skipped > 0
          ? `\nSe procesaron ${created + skipped} antes del error (${created} importados). Vuelve a importar el fichero: los que ya existen se saltan.`
          : ''
      showMessage(error, toUserMessage(err, ERROR_MESSAGES) + partial)
    } finally {
      setPending(submitButton, false)
    }
  })
}
