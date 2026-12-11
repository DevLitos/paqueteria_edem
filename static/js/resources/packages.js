import { request } from '../api.js'

/**
 * POST /packages → 201 con el paquete creado:
 * { id, status, sender, receivedAt, owner: { id, firstName, lastName, email },
 *   location: { id, code }, ... }
 * Los opcionales a `undefined` no se envían (JSON.stringify los omite): el back rechaza "".
 * @param {{ ownerId: number, locationId: number, sender?: string }} data
 */
export function createPackage(data) {
  return request('/packages', { method: 'POST', body: data })
}

export function verifyPickupCode(code) {
  return request('/packages/verify-code', { method: 'POST', body: { code } })
}

export function deliverPackage(code) {
  return request('/packages/deliver', { method: 'POST', body: { code } })
}

/** GET /packages/:id → detalle del paquete (quién recibió y entregó, y el último aviso). */
export function getPackage(id) {
  return request(`/packages/${id}`)
}

/** POST /packages/:id/resend-notification → 204. El envío es asíncrono: no confirma que salga. */
export function resendPackageNotification(id) {
  return request(`/packages/${id}/resend-notification`, { method: 'POST' })
}

/** PATCH /packages/:id → 200 con el paquete actualizado (mismo formato que GET /packages/:id). */
export function updatePackageLocation(id, locationId) {
  return request(`/packages/${id}`, { method: 'PATCH', body: { locationId } })
}
