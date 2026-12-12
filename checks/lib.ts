// Utilidades de los scripts de comprobación (patrón de academia-api, sesión 5).
// Se ejecutan a mano contra la API arrancada (npm run dev); no corren en el CI.
export const API = process.env.API ?? 'http://localhost:3000/api/v1'

let pass = 0
let fail = 0

export const ok = (msg: string) => {
  pass++
  console.log(`  ✓ ${msg}`)
}
export const ko = (msg: string) => {
  fail++
  console.log(`  ✗ ${msg}`)
}
export const section = (title: string) => console.log(`\n${title}`)

export type Res = { status: number; body: any; headers: Headers }

export async function call(
  method: string,
  path: string,
  opts: { body?: unknown; token?: string; headers?: Record<string, string> } = {},
): Promise<Res> {
  const headers: Record<string, string> = { ...opts.headers }
  if (opts.body !== undefined) headers['Content-Type'] = 'application/json'
  if (opts.token) headers.Authorization = `Bearer ${opts.token}`
  const res = await fetch(`${API}${path}`, {
    method,
    headers,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  })
  const text = await res.text()
  let body: any = text
  try {
    body = JSON.parse(text)
  } catch {
    // no es JSON
  }
  return { status: res.status, body, headers: res.headers }
}

export async function expectStatus(
  desc: string,
  want: number,
  method: string,
  path: string,
  opts?: Parameters<typeof call>[2],
) {
  const res = await call(method, path, opts)
  if (res.status === want) ok(`${desc} (${res.status})`)
  else
    ko(`${desc}: esperaba ${want}, llegó ${res.status} → ${JSON.stringify(res.body).slice(0, 160)}`)
  return res
}

export async function ensureApiUp() {
  try {
    await fetch(`${API}/auth/config`)
  } catch {
    console.error(`No hay API en ${API}. Arráncala en otra terminal con: npm run dev`)
    process.exit(1)
  }
}

export function finish() {
  console.log(`\n${pass} ok, ${fail} fallos`)
  process.exit(fail === 0 ? 0 : 1)
}
