import { Router } from 'express'
import { config } from '../config.js'
import { authController } from '../controllers/auth.controller.js'
import { loginRateLimiter } from '../middlewares/rate-limit.js'
import { requireAuth } from '../middlewares/require-auth.js'
import { validateBody } from '../middlewares/validate.js'
import { loginSchema } from '../schemas/auth.schema.js'

export const authRouter = Router()

authRouter.get('/config', authController.getConfig)
authRouter.get('/me', requireAuth, authController.me)

// AUTH_MODE solo decide la ruta de entrada; el resto de la API usa siempre el JWT propio.
if (config.AUTH_MODE === 'local') {
  // rate limit → validación → controlador
  authRouter.post(
    '/login',
    loginRateLimiter,
    validateBody(loginSchema),
    authController.login,
  )
} else {
  authRouter.get('/microsoft', authController.microsoftLogin) // 501 (plan, sección 7)
}
