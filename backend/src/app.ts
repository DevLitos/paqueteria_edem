import path from 'node:path'
import express from 'express'
import { rateLimit } from 'express-rate-limit'
import { errorHandler } from './middlewares/error-handler.js'
import { authRouter } from './routes/auth.routes.js'
import { locationsRouter } from './routes/locations.routes.js'
import { packagesRouter } from './routes/packages.routes.js'
import { usersRouter } from './routes/users.routes.js'

// Se exporta sin arrancar: server.ts hace listen() y los tests la usan directamente.
export const app = express()

// Front estático (static/ en la raíz del repo), mismo origen que la API: no hace falta CORS.
// Va antes del rate limit para que cargar HTML, CSS y JS no gaste el cupo de la API.
app.use(express.static(path.resolve(import.meta.dirname, '../../static')))

app.use(express.json()) // interpreta el body JSON; un JSON roto lo traduce el errorHandler

// Rate limit general: 100 peticiones por IP cada 15 minutos. Activo también con AUTH_MODE=mock.
app.use(
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 100,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: 'Too many requests, please try again later' },
  }),
)

app.use('/api/v1/auth', authRouter)
app.use('/api/v1/packages', packagesRouter)
app.use('/api/v1/users', usersRouter)
app.use('/api/v1/locations', locationsRouter)

app.use(errorHandler) // siempre el último: recoge los errores de todo lo anterior
