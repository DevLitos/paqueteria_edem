import { Router } from 'express'
import { locationsController } from '../controllers/locations.controller.js'
import { requireAuth } from '../middlewares/require-auth.js'

export const locationsRouter = Router()

locationsRouter.use(requireAuth) // solo recepción (lo comprueba requireAuth)

locationsRouter.get('/', locationsController.list)
