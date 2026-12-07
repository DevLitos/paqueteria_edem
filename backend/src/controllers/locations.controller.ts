import type { Request, Response } from 'express'
import { locationsService } from '../services/locations.service.js'

export const locationsController = {
  list: async (_req: Request, res: Response) => {
    res.status(200).json(await locationsService.list())
  },
}
