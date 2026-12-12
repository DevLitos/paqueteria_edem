// Pantalla de listado: GET /packages con filtros (estado, destinatario, código), orden y
// paginación. Cada fila enlaza al detalle (detail.html?id=<id>).

import { initShell } from '../app.js'
import { toUserMessage } from '../lib/error-message.js'
import { parsePackageCode } from '../lib/package-code.js'
import { listPackages } from '../resources/packages.js'
import { searchUsers } from '../resources/users.js'
import { hideMessage, showMessage } from '../ui/feedback.js'
import { renderPackageRows } from '../ui/package-table.js'
import { setupUserSearch } from '../ui/user-search.js'

const LIST_ERROR_MESSAGES = {
  400: 'Algún filtro no es válido. Revísalos y vuelve a buscar.',
}
const SEARCH_ERROR_MESSAGES = {
  400: 'La búsqueda no es válida. Prueba con otro texto.',
}
const INVALID_CODE_MESSAGE = 'Escribe un código como P-34 o solo el número.'
const LOADING_MESSAGE = 'Cargando paquetes…'
const EMPTY_MESSAGE = 'No hay paquetes con estos filtros.'

const form = document.querySelector('[data-filters]')
const searchCode = form.querySelector('[data-search-code]')
const searchError = form.querySelector('[data-search-error]')
const ownerSearch = form.querySelector('[data-owner-search]')
const ownerIdInput = form.querySelector('[data-owner-id]')
const ownerError = form.querySelector('[data-owner-error]')
const clearButton = form.querySelector('[data-action="clear"]')
const summary = document.querySelector('[data-summary]')
const listError = document.querySelector('[data-list-error]')
const tableWrapper = document.querySelector('[data-table-wrapper]')
const rows = document.querySelector('[data-rows]')
const pagination = document.querySelector('[data-pagination]')
const pageInfo = pagination.querySelector('[data-page-info]')
const prevButton = pagination.querySelector('[data-action="prev"]')
const nextButton = pagination.querySelector('[data-action="next"]')

let currentPage = 1
let controller // carga en curso, para cancelarla si llega otra

// ---------- Filtros ----------

// Lee el formulario. Devuelve null si el código escrito no es válido (no se llama al back).
function readFilters() {
  const data = Object.fromEntries(new FormData(form))
  let search
  if (data.search.trim() !== '') {
    search = parsePackageCode(data.search)
    if (search === null) return null
  }
  return {
    status: data.status || undefined,
    owner: data.owner ? Number(data.owner) : undefined,
    search,
    sort: data.sort,
  }
}

function selectOwner(user) {
  ownerIdInput.value = String(user.id)
  hideMessage(ownerError)
  searchFromFirstPage()
}

// Al volver a escribir en el buscador se olvida el destinatario elegido. Solo se recarga
// la primera vez (cuando había uno), no con cada tecla.
function clearOwner() {
  hideMessage(ownerError)
  if (ownerIdInput.value === '') return
  ownerIdInput.value = ''
  searchFromFirstPage()
}

const userSearch = setupUserSearch({
  input: ownerSearch,
  results: form.querySelector('[data-owner-results]'),
  status: form.querySelector('[data-owner-status]'),
  search: searchUsers,
  onSelect: selectOwner,
  onClear: clearOwner,
  onError: error => showMessage(ownerError, toUserMessage(error, SEARCH_ERROR_MESSAGES)),
})

// ---------- Carga y pintado ----------

function describeResults({ total, page, totalPages }) {
  if (total === 0) return EMPTY_MESSAGE
  const count = total === 1 ? '1 paquete' : `${total} paquetes`
  return `${count} · página ${page} de ${totalPages}`
}

function renderPagination({ total, page, totalPages }) {
  pagination.hidden = total === 0 || totalPages === 1
  pageInfo.textContent = `Página ${page} de ${totalPages}`
  prevButton.disabled = page <= 1
  nextButton.disabled = page >= totalPages
}

function setLoading(isLoading) {
  tableWrapper.setAttribute('aria-busy', String(isLoading))
  if (isLoading) summary.textContent = LOADING_MESSAGE
}

async function load() {
  hideMessage(searchError)
  hideMessage(listError)
  const filters = readFilters()
  if (!filters) {
    showMessage(searchError, INVALID_CODE_MESSAGE)
    searchCode.focus()
    return
  }

  controller?.abort()
  const current = new AbortController()
  controller = current

  setLoading(true)
  try {
    const result = await listPackages({ ...filters, page: currentPage }, { signal: current.signal })
    currentPage = result.page
    renderPackageRows(rows, result.items)
    summary.textContent = describeResults(result)
    renderPagination(result)
  } catch (error) {
    if (error?.name === 'AbortError') return // cancelada: la carga nueva manda
    renderPackageRows(rows, [])
    pagination.hidden = true
    summary.textContent = ''
    showMessage(listError, toUserMessage(error, LIST_ERROR_MESSAGES))
  } finally {
    if (controller === current) setLoading(false)
  }
}

function searchFromFirstPage() {
  currentPage = 1
  load()
}

// Cambiar de página lleva el foco al resumen, que anuncia la página nueva.
async function goToPage(page) {
  currentPage = page
  await load()
  summary.focus()
}

// ---------- Eventos ----------

form.addEventListener('submit', event => {
  event.preventDefault()
  searchFromFirstPage()
})

// Estado y orden se aplican al cambiarlos, sin pulsar "Buscar".
for (const select of form.querySelectorAll('[data-auto-submit]')) {
  select.addEventListener('change', searchFromFirstPage)
}

clearButton.addEventListener('click', () => {
  form.reset()
  userSearch.reset()
  ownerIdInput.value = '' // form.reset() no vacía los inputs ocultos
  hideMessage(ownerError)
  searchFromFirstPage()
})

prevButton.addEventListener('click', () => goToPage(currentPage - 1))
nextButton.addEventListener('click', () => goToPage(currentPage + 1))

load()
initShell()
