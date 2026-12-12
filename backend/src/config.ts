import 'dotenv/config'
import { z } from 'zod'

// Si falta una variable o es inválida, la app no arranca (mejor que un 500 a medianoche).
const envSchema = z.object({
  DATABASE_URL: z.string().min(1),
  NODE_ENV: z
    .enum(['development', 'test', 'production'])
    .default('development'),
  // Solo decide qué rutas de entrada se montan (login local o Microsoft); las peticiones a la
  // API se autentican siempre con el JWT propio.
  AUTH_MODE: z.enum(['local', 'microsoft']).default('local'),
  // Generar con: node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
  JWT_SECRET: z
    .string()
    .min(32, 'JWT_SECRET debe tener al menos 32 caracteres'),
  // 15 min según el plan; la revisión de los sprints 1-2 (D1) propone 480 (un turno).
  JWT_TTL_MINUTES: z.coerce
    .number()
    .int()
    .positive()
    .max(24 * 60)
    .default(15),
  // Nº de proxies delante de la API: 0 en local, 1 en Render. Sin esto, el rate limit
  // ve la IP del proxy y todo el mundo comparte el cupo.
  TRUST_PROXY: z.coerce.number().int().min(0).default(0),
  // Intentos de login FALLIDOS por IP cada 15 min. Con 5, un par de despistes en la demo
  // bloquearían a toda la clase si comparte IP. Los checks funcionales lo suben.
  LOGIN_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(10),
  // Solo en desarrollo, para un front servido desde otro puerto. Vacío = sin CORS (mismo origen).
  CORS_ORIGINS: z
    .string()
    .default('')
    .transform(s =>
      s
        .split(',')
        .map(origin => origin.trim())
        .filter(Boolean),
    ),
  // Secreto del HMAC de los códigos de recogida: mismo mínimo que JWT_SECRET.
  // Generar con: node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
  PICKUP_CODE_SECRET: z
    .string()
    .min(32, 'PICKUP_CODE_SECRET debe tener al menos 32 caracteres'),
  RESEND_API_KEY: z.string().min(1),
  EMAIL_FROM: z.string().min(1),
})

export const config = envSchema.parse(process.env)
