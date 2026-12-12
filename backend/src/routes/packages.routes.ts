import { Router } from 'express'
import { rateLimit } from 'express-rate-limit'
import { packagesController } from '../controllers/packages.controller.js'
import { requireAuth } from '../middlewares/require-auth.js'
import { resendNotificationLimiter } from '../middlewares/rate-limit.js'

export const packagesRouter = Router()

packagesRouter.use(requireAuth) // solo recepción (lo comprueba requireAuth)

const pickupCodeLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 10,
  skipSuccessfulRequests: true,
  keyGenerator: req => req.user!.sub,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Too many attempts, please try again later' },
})

packagesRouter.get('/', packagesController.list) // antes de '/:id'
packagesRouter.post('/', packagesController.create)
packagesRouter.post('/verify-code', pickupCodeLimiter, packagesController.verifyCode)
packagesRouter.post('/deliver', pickupCodeLimiter, packagesController.deliver)
packagesRouter.get('/:id', packagesController.getById)
packagesRouter.patch('/:id', packagesController.updateLocation)
packagesRouter.post(
  '/:id/resend-notification',
  resendNotificationLimiter,
  packagesController.resendNotification,
)
