import path from 'node:path'
import cors from 'cors'
import express from 'express'
import helmet from 'helmet'
import { config } from './config.js'
import { NotFoundError } from './errors/app-error.js'
import { errorHandler } from './middlewares/error-handler.js'
import { generalRateLimiter } from './middlewares/rate-limit.js'
import { authRouter } from './routes/auth.routes.js'
import { locationsRouter } from './routes/locations.routes.js'
import { packagesRouter } from './routes/packages.routes.js'
import { usersRouter } from './routes/users.routes.js'

// Se exporta sin arrancar: server.ts hace listen() y los tests la usan directamente.
export const app = express()

// Detrás de un proxy (Render), la IP real del cliente viene en X-Forwarded-For. Sin esto,
// el rate limit vería la IP del proxy y todo el mundo compartiría el cupo.
app.set('trust proxy', config.TRUST_PROXY)

// El orden importa: cabeceras → CORS → estáticos → límite → parseo del body → rutas → 404 → errores
app.use(helmet()) // también protege el front estático: va antes de express.static

// En producción el front se sirve desde el mismo origen: sin CORS. Solo en desarrollo, y solo
// si alguien sirve el front desde otro puerto (CORS_ORIGINS).
if (config.NODE_ENV === 'development' && config.CORS_ORIGINS.length > 0) {
  app.use(cors({ origin: config.CORS_ORIGINS }))
}

// Front estático (static/ en la raíz del repo), mismo origen que la API.
// Va antes del rate limit para que cargar HTML, CSS y JS no gaste el cupo de la API.
app.use(express.static(path.resolve(import.meta.dirname, '../../static')))

app.use('/api/v1', generalRateLimiter)
// Interpreta el body JSON; uno roto (400) o demasiado grande (413) lo traduce el errorHandler.
app.use(express.json({ limit: '100kb' }))

app.use('/api/v1/auth', authRouter)
app.use('/api/v1/packages', packagesRouter)
app.use('/api/v1/users', usersRouter)
app.use('/api/v1/locations', locationsRouter)

// Ruta inexistente de la API: 404 en JSON, no la página HTML de Express.
app.use('/api', () => {
  throw new NotFoundError('Endpoint')
})

app.use(errorHandler) // siempre el último: recoge los errores de todo lo anterior
