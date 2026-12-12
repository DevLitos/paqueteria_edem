import { z } from 'zod'

// "Ana@X.com " y "ana@x.com" son el mismo usuario
const email = z.string().trim().toLowerCase().pipe(z.email().max(150))

// POST /auth/login
export const loginSchema = z.object({
  email,
  password: z.string().min(1).max(128), // tope: no se hashean megas de texto
})

export type LoginInput = z.infer<typeof loginSchema>
