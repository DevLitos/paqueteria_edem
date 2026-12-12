// Comprobación del bloque 3.A (login real, JWT propio, fin del mock, helmet).
// Uso, con el seed ejecutado (npm run seed) y la API arrancada con el límite de login alto
// (los fallos a propósito de este script agotarían el cupo por defecto):
//   PowerShell:  $env:LOGIN_RATE_LIMIT_MAX=100; npm run dev
//   bash:        LOGIN_RATE_LIMIT_MAX=100 npm run dev
// y en otra terminal:  npx tsx checks/s3a.ts
import 'dotenv/config'
import { call, ensureApiUp, expectStatus, finish, ko, ok, section } from './lib.js'

const password = process.env.SEED_RECEPTION_PASSWORD
if (!password) {
  console.error('Falta SEED_RECEPTION_PASSWORD en .env (la misma con la que se lanzó el seed).')
  process.exit(1)
}

await ensureApiUp()
const login = (email: string, pw = password) =>
  call('POST', '/auth/login', { body: { email, password: pw } })

section('Login')
// Un único login válido: el token se reutiliza en el resto del script.
const first = await login('recepcion@paqueteria.local')
if (first.status === 429) {
  console.error('El limitador de login te ha bloqueado (429): arranca la API con LOGIN_RATE_LIMIT_MAX=100.')
  process.exit(1)
}
const token: string | undefined = first.body?.token
if (first.status === 200 && token) ok('recepción con la contraseña del seed → 200 + token')
else {
  ko(`login de recepción: ${first.status} ${JSON.stringify(first.body)} (¿has ejecutado npm run seed?)`)
  finish()
}

const upper = await login('  RECEPCION@Paqueteria.LOCAL ')
upper.status === 200 ? ok('email en mayúsculas y con espacios → 200') : ko(`mayúsculas: ${upper.status}`)
const wrong = await expectStatus('contraseña incorrecta → 401', 401, 'POST', '/auth/login', {
  body: { email: 'recepcion@paqueteria.local', password: 'mala-contraseña' },
})
const ghost = await expectStatus('email inexistente → 401', 401, 'POST', '/auth/login', {
  body: { email: 'nadie@paqueteria.local', password },
})
ghost.body?.error === wrong.body?.error
  ? ok('mismo mensaje exista o no el email (no se enumeran usuarios)')
  : ko(`mensajes distintos: ${JSON.stringify(wrong.body)} vs ${JSON.stringify(ghost.body)}`)
await expectStatus('destinatario sin contraseña ("!") → 401', 401, 'POST', '/auth/login', {
  body: { email: 'lucia.martin@example.com', password },
})
await expectStatus('recepción de baja con contraseña correcta → 403', 403, 'POST', '/auth/login', {
  body: { email: 'recepcion.baja@paqueteria.local', password },
})
await expectStatus('body sin contraseña / email no válido → 400', 400, 'POST', '/auth/login', {
  body: { email: 'no-es-un-email' },
})

section('Token')
const payload = JSON.parse(Buffer.from(token!.split('.')[1], 'base64url').toString())
Object.keys(payload).sort().join() === 'exp,iat,sub'
  ? ok(`el payload solo lleva sub, iat y exp (dura ${(payload.exp - payload.iat) / 60} min)`)
  : ko(`payload con datos de más: ${JSON.stringify(payload)}`)
const me = await expectStatus('GET /auth/me con token → 200', 200, 'GET', '/auth/me', { token })
me.body?.user?.email === 'recepcion@paqueteria.local'
  ? ok('/auth/me devuelve { user: { sub, email, name } }')
  : ko(`/auth/me: ${JSON.stringify(me.body)}`)
await expectStatus('GET /auth/me sin token → 401', 401, 'GET', '/auth/me')
await expectStatus('token alterado → 401', 401, 'GET', '/auth/me', {
  token: token!.slice(0, -2) + (token!.endsWith('A') ? 'BB' : 'AA'),
})
const header = Buffer.from('{"alg":"none","typ":"JWT"}').toString('base64url')
const body = Buffer.from(JSON.stringify({ sub: payload.sub })).toString('base64url')
await expectStatus('token con alg "none" → 401', 401, 'GET', '/auth/me', { token: `${header}.${body}.` })
const pkg = await call('GET', '/packages/1', { token })
pkg.status === 200 || pkg.status === 404
  ? ok(`ruta protegida con token → ${pkg.status} (no 401)`)
  : ko(`GET /packages/1 con token: ${pkg.status}`)
await expectStatus('ruta protegida sin token → 401', 401, 'GET', '/locations')

section('Sin mock')
await expectStatus('POST /auth/mock-login ya no existe → 404', 404, 'POST', '/auth/mock-login')
const cfg = await call('GET', '/auth/config')
JSON.stringify(cfg.body) === '{"mode":"local"}'
  ? ok('GET /auth/config → { mode: "local" }')
  : ko(`/auth/config: ${JSON.stringify(cfg.body)}`)
const notFound = await call('GET', '/no-existe')
notFound.status === 404 && typeof notFound.body === 'object'
  ? ok('ruta inexistente de la API → 404 en JSON')
  : ko(`ruta inexistente: ${notFound.status} ${String(notFound.body).slice(0, 80)}`)

section('Helmet')
const h = cfg.headers
h.get('x-content-type-options') === 'nosniff' ? ok('X-Content-Type-Options: nosniff') : ko('falta X-Content-Type-Options')
h.get('x-powered-by') ? ko('sigue saliendo X-Powered-By') : ok('sin X-Powered-By')

finish()
