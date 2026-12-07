import type { Request, Response } from 'express'
import { searchUsersQuerySchema } from '../schemas/users.schema.js'
import { usersService } from '../services/users.service.js'

export const usersController = {
  search: async (req: Request, res: Response) => {
    const { search } = searchUsersQuerySchema.parse(req.query)
    res.status(200).json(await usersService.search(search))
  },
}
