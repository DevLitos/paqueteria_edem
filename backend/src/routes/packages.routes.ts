import { Router } from 'express'
import { packagesController } from '../controllers/packages.controller.js'
import { requireAuth } from '../middlewares/require-auth.js'

export const packagesRouter = Router()

packagesRouter.use(requireAuth) // solo recepción (lo comprueba requireAuth)

packagesRouter.post('/', packagesController.create)
packagesRouter.get('/:id', packagesController.getById)
packagesRouter.post(
  '/:id/resend-notification',
  packagesController.resendNotification,
)
