import type { Request, Response } from 'express'
import { createUserSchema, importUsersSchema, searchUsersQuerySchema } from '../schemas/users.schema.js'
import { usersService } from '../services/users.service.js'

export const usersController = {
  search: async (req: Request, res: Response) => {
    const { search } = searchUsersQuerySchema.parse(req.query)
    res.status(200).json(await usersService.search(search))
  },

  create: async (req: Request, res: Response) => {
    const body = createUserSchema.parse(req.body)
    res.status(201).json(await usersService.create(body))
  },

  importMany: async (req: Request, res: Response) => {
    const { users } = importUsersSchema.parse(req.body)
    res.status(201).json(await usersService.importMany(users))
  },
}
