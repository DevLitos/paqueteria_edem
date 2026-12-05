import { NotImplementedError } from '../errors/app-error.js'
import type { AuthProvider } from './auth-provider.js'

// De momento responde 501
export const microsoftProvider: AuthProvider = {
  async authenticate() {
    throw new NotImplementedError(
      'Microsoft authentication is not implemented yet',
    )
  },
}
