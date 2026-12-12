// Filas de la tabla del listado de paquetes. Solo toca el DOM: los datos se los da la pantalla.
// Todo con textContent y nunca innerHTML: remitente y nombres vienen de la BD.

import { formatDateTime } from '../lib/date-format.js'
import { formatFullName } from '../lib/full-name.js'
import { formatPackageCode } from '../lib/package-code.js'
import { formatPackageStatus } from '../lib/package-status.js'

const DETAIL_PAGE = 'detail.html'

function cell(text) {
  const td = document.createElement('td')
  td.className = 'data-table__cell'
  td.textContent = text
  return td
}

function codeCell(id) {
  const td = document.createElement('td')
  td.className = 'data-table__cell'
  const link = document.createElement('a')
  link.className = 'data-table__link'
  link.href = `${DETAIL_PAGE}?id=${encodeURIComponent(id)}`
  link.textContent = formatPackageCode(id)
  td.append(link)
  return td
}

function statusCell(status) {
  const td = document.createElement('td')
  td.className = 'data-table__cell'
  const badge = document.createElement('span')
  badge.className = `status-badge status-badge--${status === 'delivered' ? 'delivered' : 'stored'}`
  badge.textContent = formatPackageStatus(status)
  td.append(badge)
  return td
}

function row(pkg) {
  const tr = document.createElement('tr')
  tr.className = 'data-table__row'
  tr.append(
    codeCell(pkg.id),
    cell(formatFullName(pkg.owner)),
    cell(pkg.location?.code ?? '—'),
    statusCell(pkg.status),
    cell(formatDateTime(pkg.receivedAt)),
    cell(formatDateTime(pkg.deliveredAt)),
    cell(pkg.sender ?? '—'),
  )
  return tr
}

/**
 * Sustituye las filas del <tbody> por las de `packages`.
 * @param {HTMLTableSectionElement} tbody
 * @param {Array<object>} packages Elementos de GET /packages.
 */
export function renderPackageRows(tbody, packages) {
  tbody.replaceChildren(...packages.map(row))
}
