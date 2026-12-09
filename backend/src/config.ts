import 'dotenv/config'
import { z } from 'zod'

// Si falta una variable o es inválida, la app no arranca (mejor que un 500 a medianoche).
const envSchema = z
  .object({
    DATABASE_URL: z.string().min(1),
    NODE_ENV: z
      .enum(['development', 'test', 'production'])
      .default('development'),
    AUTH_MODE: z.enum(['mock', 'microsoft']).default('mock'),
    DEMO_USER_EMAIL: z.string().email().default('recepcion@paqueteria.local'),
    MS_TENANT_ID: z.string().optional(),
    MS_CLIENT_ID: z.string().optional(),
    PICKUP_CODE_SECRET: z.string().min(1),
    RESEND_API_KEY: z.string().min(1),
    EMAIL_FROM: z.string().min(1),
  })
  // MS_* solo se exigen con AUTH_MODE=microsoft; en mock no hace falta ninguna.
  .refine(
    env =>
      env.AUTH_MODE !== 'microsoft' || (env.MS_TENANT_ID && env.MS_CLIENT_ID),
    {
      message:
        'MS_TENANT_ID y MS_CLIENT_ID son obligatorias con AUTH_MODE=microsoft',
    },
  )

export const config = envSchema.parse(process.env)
