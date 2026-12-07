import { z } from 'zod'

export const searchUsersQuerySchema = z.object({
  search: z.string().trim().max(100).optional(),
})
