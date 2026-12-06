import { Router } from 'express'
import { usersController } from '../controllers/users.controller.js'
import { requireAuth } from '../middlewares/require-auth.js'
import { requireRole } from '../middlewares/require-role.js'

export const usersRouter = Router()

usersRouter.use(requireAuth, requireRole('reception', 'admin'))

usersRouter.get('/', usersController.search)
