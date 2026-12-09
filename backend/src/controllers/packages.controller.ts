import type { Request, Response } from 'express'
import {
  createPackageSchema,
  packageIdParamsSchema,
} from '../schemas/packages.schema.js'
import { packagesService } from '../services/packages.service.js'

export const packagesController = {
  // POST /packages → 201 con el paquete creado (su `id` normal; el prefijo "P-" lo pone el front).
  // requireAuth ya garantiza que req.user existe, de ahí el `!`.
  create: async (req: Request, res: Response) => {
    const body = createPackageSchema.parse(req.body)
    const receptorId = Number(req.user!.sub)
    res.status(201).json(await packagesService.create(body, receptorId))
  },

  // GET /packages/:id → 200 con el paquete (404 si no existe).
  getById: async (req: Request, res: Response) => {
    const { id } = packageIdParamsSchema.parse(req.params)
    res.status(200).json(await packagesService.getById(id))
  },

  // POST /packages/:id/resend-notification → 204 (hecho, sin contenido).
  resendNotification: async (req: Request, res: Response) => {
    const { id } = packageIdParamsSchema.parse(req.params)
    await packagesService.resendNotification(id)
    res.status(204).end()
  },
}
