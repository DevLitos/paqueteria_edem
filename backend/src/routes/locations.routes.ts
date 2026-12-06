import { Router } from 'express'
import { locationsController } from '../controllers/locations.controller.js'
import { requireAuth } from '../middlewares/require-auth.js'
import { requireRole } from '../middlewares/require-role.js'

export const locationsRouter = Router()

locationsRouter.use(requireAuth, requireRole('reception', 'admin'))

locationsRouter.get('/', locationsController.list)
