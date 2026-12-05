import { Router } from 'express'
import { authController } from '../controllers/auth.controller.js'
import { requireAuth } from '../middlewares/require-auth.js'
import { requireRole } from '../middlewares/require-role.js'

export const authRouter = Router()

authRouter.get('/config', authController.getConfig)
authRouter.post('/mock-login', authController.mockLogin)
authRouter.get(
  '/me',
  requireAuth,
  requireRole('reception', 'admin'),
  authController.me,
)
