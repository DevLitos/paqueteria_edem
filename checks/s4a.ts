// Comprobación del bloque 4.A (GET /packages: filtros, orden y paginación).
// Uso, con el seed ejecutado (npm run seed) y la API arrancada (npm run dev):
//   npx tsx checks/s4a.ts
// Trabaja con los paquetes que haya en la BD. Las comprobaciones que dependen de los datos
// (paginar, filtrar por estado o destinatario) necesitan al menos 3 paquetes; si no los hay,
// se avisa y se saltan. No crea paquetes: POST /packages enviaría emails reales.
import 'dotenv/config'
import { call, ensureApiUp, expectStatus, finish, ko, ok, section } from './lib.js'

const password = process.env.SEED_RECEPTION_PASSWORD
if (!password) {
  console.error('Falta SEED_RECEPTION_PASSWORD en .env (la misma con la que se lanzó el seed).')
  process.exit(1)
}

await ensureApiUp()
const login = await call('POST', '/auth/login', {
  body: { email: 'recepcion@paqueteria.local', password },
})
const token: string | undefined = login.body?.token
if (!token) {
  console.error(`No se pudo hacer login (${login.status}): ejecuta npm run seed.`)
  process.exit(1)
}
const list = (query = '') => call('GET', `/packages${query}`, { token })
type Item = { id: number; status: string; receivedAt: string; owner: { id: number } }

section('Acceso')
await expectStatus('GET /packages sin token → 401', 401, 'GET', '/packages')

section('Respuesta')
const all = await expectStatus('GET /packages con token → 200', 200, 'GET', '/packages', { token })
const keys = Object.keys(all.body ?? {}).sort().join()
keys === 'items,page,pageSize,total,totalPages'
  ? ok('forma { items, total, page, pageSize, totalPages }')
  : ko(`forma inesperada: ${keys}`)
all.body?.page === 1 && all.body?.pageSize === 20
  ? ok('por defecto page=1 y pageSize=20')
  : ko(`por defecto: page=${all.body?.page} pageSize=${all.body?.pageSize}`)
JSON.stringify(all.body).match(/password/i)
  ? ko('el listado expone datos de contraseña')
  : ok('el listado no expone passwordHash')

section('Validación (400, nunca 500)')
for (const query of [
  '?status=foo',
  '?pageSize=500',
  '?page=0',
  '?search=abc',
  '?search=99999999999',
  '?owner=99999999999',
  '?sort=id',
  '?status=stored&status=delivered',
]) {
  await expectStatus(`GET /packages${query} → 400`, 400, 'GET', `/packages${query}`, { token })
}
await expectStatus('GET /packages/99999999999 → 400', 400, 'GET', '/packages/99999999999', { token })
const far = await expectStatus('página que no existe → 200', 200, 'GET', '/packages?page=9999', { token })
Array.isArray(far.body?.items) && far.body.items.length === 0
  ? ok('página que no existe → items: []')
  : ko(`page=9999: ${JSON.stringify(far.body).slice(0, 120)}`)

const total: number = all.body?.total ?? 0
const items: Item[] = all.body?.items ?? []
if (total < 3) {
  console.log(`\n  (hay ${total} paquetes: se saltan las comprobaciones que dependen de los datos)`)
  finish()
}

section(`Paginación y orden (${total} paquetes)`)
const p1 = (await list('?pageSize=2&page=1')).body
const p2 = (await list('?pageSize=2&page=2')).body
p1.items.length === 2 && p1.totalPages === Math.ceil(total / 2)
  ? ok(`pageSize=2 → 2 elementos y ${p1.totalPages} páginas`)
  : ko(`pageSize=2: ${p1.items.length} elementos, totalPages=${p1.totalPages}`)
const ids1 = p1.items.map((p: Item) => p.id)
p2.items.every((p: Item) => !ids1.includes(p.id))
  ? ok('las páginas 1 y 2 no repiten paquetes')
  : ko('las páginas 1 y 2 repiten paquetes')
const isSorted = (list: Item[], dir: 1 | -1) =>
  list.every((p, i) => i === 0 || dir * (Date.parse(p.receivedAt) - Date.parse(list[i - 1].receivedAt)) >= 0)
isSorted(items, -1) ? ok('por defecto, más recientes primero') : ko('el orden por defecto no es receivedAt desc')
const asc: Item[] = (await list('?sort=receivedAt')).body.items
isSorted(asc, 1) ? ok('sort=receivedAt → más antiguos primero') : ko('sort=receivedAt no es ascendente')

section('Filtros')
for (const status of ['stored', 'delivered']) {
  const res = (await list(`?status=${status}`)).body
  res.items.every((p: Item) => p.status === status)
    ? ok(`status=${status} → ${res.total} paquetes, todos ${status}`)
    : ko(`status=${status} devuelve otros estados`)
}
const ownerId = items[0].owner.id
const byOwner: Item[] = (await list(`?owner=${ownerId}`)).body.items
byOwner.length > 0 && byOwner.every(p => p.owner.id === ownerId)
  ? ok(`owner=${ownerId} → solo paquetes de ese destinatario`)
  : ko(`owner=${ownerId} devuelve paquetes de otros`)
const one = (await list(`?search=${items[0].id}`)).body
one.total === 1 && one.items[0]?.id === items[0].id
  ? ok(`search=${items[0].id} → exactamente ese paquete`)
  : ko(`search=${items[0].id}: total=${one.total}`)

finish()
