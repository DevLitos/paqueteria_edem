// Comprobación del rate limit del login (bloque 3.A). Aparte de checks/s3a.ts porque necesita
// el límite real y AGOTA el cupo de tu IP durante 15 minutos.
// Uso: arranca la API de nuevo (el contador vive en memoria) con el límite que quieras probar
// (por defecto 10) y ejecuta:  npx tsx checks/s3a-ratelimit.ts
// Si la API usa otro valor, pásaselo también al script: LOGIN_RATE_LIMIT_MAX=<n>.
// Al terminar, reinicia la API para poder volver a entrar.
import 'dotenv/config'
import { call, ensureApiUp, expectStatus, finish, ko, ok, section } from './lib.js'

const limit = Number(process.env.LOGIN_RATE_LIMIT_MAX ?? 10)
const attempt = () =>
  call('POST', '/auth/login', {
    body: { email: 'recepcion@paqueteria.local', password: 'contraseña-incorrecta' },
  })

await ensureApiUp()

section(`Rate limit del login (${limit} fallos por IP cada 15 min)`)
for (let i = 1; i <= limit; i++) {
  const res = await attempt()
  if (res.status !== 401) {
    ko(`intento fallido ${i}: esperaba 401, llegó ${res.status} (¿API recién arrancada y con el mismo límite?)`)
    finish()
  }
}
ok(`${limit} intentos fallidos → 401`)
const blocked = await expectStatus(`intento ${limit + 1} → 429`, 429, 'POST', '/auth/login', {
  body: { email: 'recepcion@paqueteria.local', password: 'contraseña-incorrecta' },
})
blocked.headers.get('ratelimit')
  ? ok('la respuesta 429 lleva la cabecera RateLimit')
  : ko('falta la cabecera RateLimit')

finish()
