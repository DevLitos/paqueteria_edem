import { rateLimit } from 'express-rate-limit'
import { config } from '../config.js'

// En tests no se limita: todas las peticiones salen de la misma IP y el contador
// (en memoria) se comparte entre tests.
const skip = () => config.NODE_ENV === 'test'

// Toda la API: 100 peticiones por IP y minuto. Con `trust proxy` bien puesto, cada cliente
// tiene su propio cupo (antes eran 100 cada 15 min y, detrás del proxy, compartidas).
export const generalRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 100,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Too many requests, please try again later' },
  skip,
})

// Fuerza bruta contra las contraseñas. Cuenta como fallo cualquier respuesta >= 400
// (401, 403 y también 400 de validación).
export const loginRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutos
  limit: config.LOGIN_RATE_LIMIT_MAX,
  skipSuccessfulRequests: true, // un login correcto no gasta intento
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Too many login attempts, try again later' },
  skip,
})
