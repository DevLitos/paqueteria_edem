import { Router } from 'express'
import { packagesController } from '../controllers/packages.controller.js'
import { requireAuth } from '../middlewares/require-auth.js'
import { requireRole } from '../middlewares/require-role.js'

export const packagesRouter = Router()

packagesRouter.use(requireAuth, requireRole('reception', 'admin'))

packagesRouter.post('/', packagesController.create)
packagesRouter.get('/:id', packagesController.getById)
