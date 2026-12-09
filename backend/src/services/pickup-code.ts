import { createHmac, randomInt } from 'node:crypto'
import { config } from '../config.js'

// Los códigos caducan a los 7 días.
export const PICKUP_CODE_TTL_MS = 7 * 24 * 60 * 60 * 1000

// randomInt es criptográficamente seguro (Math.random no lo es).
export const generatePickupCode = () =>
  String(randomInt(0, 10_000_000)).padStart(7, '0')

export const hashPickupCode = (code: string) =>
  createHmac('sha256', config.PICKUP_CODE_SECRET).update(code).digest('hex')
