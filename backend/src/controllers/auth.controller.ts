import type { Request, Response } from 'express'
import { authService } from '../services/auth.service.js'

export const authController = {
  getConfig: (_req: Request, res: Response) => {
    res.status(200).json(authService.getConfig())
  },
  // El body ya viene validado y normalizado por validateBody(loginSchema).
  login: async (req: Request, res: Response) => {
    res.status(200).json(await authService.login(req.body))
  },
  // 501 hasta que se implemente Microsoft (Express 5 lleva el throw al errorHandler).
  microsoftLogin: () => authService.microsoftLogin(),
  // requireAuth ya ha dejado el usuario en req.user
  me: (req: Request, res: Response) => {
    res.status(200).json({ user: req.user })
  },
}
