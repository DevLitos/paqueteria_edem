import { Router } from 'express'
import { usersController } from '../controllers/users.controller.js'
import { requireAuth } from '../middlewares/require-auth.js'

export const usersRouter = Router()

usersRouter.use(requireAuth) // solo recepción (lo comprueba requireAuth)

usersRouter.get('/', usersController.search)
usersRouter.post('/', usersController.create)
usersRouter.post('/import', usersController.importMany)
