import { request } from '../api.js'

/** GET /locations → array de ubicaciones ordenado por código: [{ id, code }] */
export function fetchLocations() {
  return request('/locations')
}
