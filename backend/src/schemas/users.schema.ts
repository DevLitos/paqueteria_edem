import { z } from 'zod'

export const searchUsersQuerySchema = z.object({
  search: z.string().trim().max(100).optional(),
})

export const createUserSchema = z.object({
  firstName: z.string().trim().min(1).max(80),
  lastName: z.string().trim().min(1).max(120).optional(),
  email: z.string().trim().toLowerCase().pipe(z.email().max(150)),
  type: z.enum(['staff', 'student', 'entrepreneur']),
  phone: z.string().trim().min(1).max(20).optional(),
})

export type CreateUserInput = z.infer<typeof createUserSchema>

export const importUsersSchema = z.object({
  users: z.array(createUserSchema).min(1).max(500),
})
