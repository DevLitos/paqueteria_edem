import type { Request } from 'express'
import { authProvider } from '../auth/index.js'
import { config } from '../config.js'
import { NotFoundError } from '../errors/app-error.js'

export const authService = {
  // El servidor es la única fuente de verdad del modo: el front lo consulta aquí.
  getConfig: () => {
    if (config.AUTH_MODE === 'mock') return { mode: 'mock' as const }
    return {
      mode: 'microsoft' as const,
      clientId: config.MS_CLIENT_ID,
      tenantId: config.MS_TENANT_ID,
    }
  },

  // Solo existe en modo mock; en modo microsoft responde 404.
  mockLogin: (req: Request) => {
    if (config.AUTH_MODE !== 'mock') throw new NotFoundError('Endpoint')
    return authProvider.authenticate(req)
  },
}
