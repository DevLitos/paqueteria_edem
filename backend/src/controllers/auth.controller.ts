import type { Request, Response } from 'express'
import { authService } from '../services/auth.service.js'

export const authController = {
  getConfig: (_req: Request, res: Response) => {
    res.status(200).json(authService.getConfig())
  },
  mockLogin: async (req: Request, res: Response) => {
    res.status(200).json({ user: await authService.mockLogin(req) })
  },
  // requireAuth ya ha dejado el usuario en req.user
  me: (req: Request, res: Response) => {
    res.status(200).json({ user: req.user })
  },
}
