import { request } from '../api.js'

/**
 * POST /packages → 201 con el paquete creado:
 * { id, status, trackingCode, sender, receivedAt, owner: { id, firstName, lastName, email },
 *   location: { id, code }, ... }
 * Los opcionales a `undefined` no se envían (JSON.stringify los omite): el back rechaza "".
 * @param {{ ownerId: number, locationId: number, trackingCode?: string, sender?: string }} data
 */
export function createPackage(data) {
  return request('/packages', { method: 'POST', body: data })
}
