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

// Reenvío del aviso: cada llamada invalida el código vigente y envía un email (cuota de Resend).
// 5/min por usuario autenticado; aquí SÍ cuentan las peticiones correctas, porque el abuso
// consiste precisamente en repetir reenvíos con éxito (a diferencia de pickupCodeLimiter,
// que solo limita los intentos fallidos de adivinar el código).
export const resendNotificationLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 5,
  keyGenerator: req => req.user!.sub, // la ruta va siempre detrás de requireAuth
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Too many resend requests, please try again later' },
  skip,
})
