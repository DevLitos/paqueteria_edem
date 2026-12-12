# Plan de implementación · 3.A (auth real) y 4.A (listado de paquetes)

Responsable: Carlos. Documento de trabajo que concreta los bloques 3.A y 4.A de `plan_aplicacion.md` (sección 5) a partir del código real de `main` (último commit revisado: `581e7b4`).

> **Calendario (actualizado el 12 dic):** 3.A y 4.A siguen sin hacerse. Estamos en el sprint 5 y **el código se congela el 13**. Por eso cada bloque lleva marcado qué es imprescindible (**[MVP]**) y qué se puede recortar (**[RECORTABLE]**). Si falta tiempo, se hace solo lo MVP.

**Referencia de estructura y buenas prácticas:** [`academia-api-alumnos` @ `s5-checkpoint`](https://github.com/EmilioCarrion/academia-api-alumnos/tree/s5-checkpoint/src). Se copian sus patrones (capas, `password.ts`, `DUMMY_HASH`, `rate-limit.ts`, `validate.ts`, `config.ts` estricto, helmet, CORS, `trust proxy`, paginación con zod, scripts `checks/`), **adaptados** a lo que ya hay aquí: un solo rol (`is_reception`), `AuthProvider` y un JWT que solo lleva `sub`.

---

## 0. Qué se toma de la referencia y qué cambia

| Referencia (`academia-api`) | En este repo | Motivo |
|---|---|---|
| `services/password.ts` (Argon2id) | Igual, más `isPasswordHash()` | El seed guarda `"!"` en los destinatarios y `argon2.verify` lanza con un hash que no es válido |
| `services/auth.service.ts` con `jwt.sign` dentro | `jwt.sign` y `jwt.verify` en `services/token.service.ts`; `auth.service` solo orquesta | El plan pide **un único servicio de emisión** que reutilizará Microsoft (`MSAL-auth-integration.md` §11) |
| Payload `{ sub, role }` y `requireRole` | Payload `{ sub }`; `requireAuth` recarga el usuario de la BD y exige `active && isReception` | Rol único; desactivar a alguien surte efecto en la siguiente petición, no al caducar el token |
| `requireAuth` verifica el JWT directamente | `requireAuth` delega en `authProvider` (= `jwtProvider`) | Se conserva la capa `auth/` que ya existe |
| `/register` + `registerRateLimiter` | **No existe** | Sin registro (AGENTS.md) |
| `seed-manual.ts` con la contraseña en el código (`'Passw0rd!'`) | Contraseña leída de `SEED_RECEPTION_PASSWORD` | Nunca en el repo (plan, 3.A) |
| `validateBody` en la ruta | Igual para `POST /auth/login`. El resto de controladores siguen con `schema.parse()` | Cambio mínimo. En Express 5 `req.query` es de solo lectura, así que query y params se validan en el controlador |
| `generalRateLimiter` 100/min en `/api/v1` | Igual (hoy es 100 cada 15 min y global) | Problema 3 de `revision_sprints_1_2.md` |
| `listCoursesQuerySchema` (`page`, `pageSize` ≤ 50) | `listPackagesQuerySchema` con `status`, `owner`, `search`, `sort` | 4.A |
| Respuesta del listado: array | `{ items, total, page, pageSize, totalPages }` | El front necesita el total para paginar |
| `checks/*.ts` contra la API arrancada | `checks/s3a.ts`, `checks/s3a-ratelimit.ts` y `checks/s4a.ts` con el mismo `checks/lib.ts` | No hay infraestructura de tests (`npm test` es un placeholder). Ver §3 |
| `loginRateLimiter` fijo: 5 intentos / 15 min | Configurable con `LOGIN_RATE_LIMIT_MAX` (10 por defecto) | Con 5, unos despistes en la demo bloquean a toda la clase si comparte IP; y los checks necesitan subirlo |

Estilo del código: el del repo (sin `;`, comillas simples, imports ESM con `.js`, comentarios en español y código, mensajes de error y rutas en inglés).

---

## 1. Decisiones antes de empezar

1. **Duración del JWT.** El plan dice 15 min y la revisión (D1) recomienda 8 h. Se hace configurable con `JWT_TTL_MINUTES`, por defecto `15` como dice el plan. Si el equipo confirma la D1, basta con poner `480` en `.env`, sin tocar código.
2. **Tests.** Si David (3.C) monta vitest + supertest, los checks de este documento se pasan a ese formato. Si no, se usa el formato `checks/` de la referencia (§3). Hay que hablarlo con él antes de escribirlos.
3. **Archivos compartidos con 3.C.** `middlewares/rate-limit.ts` también lo necesita David para `verify-code` y `deliver`. Lo crea el primero que haga merge y el otro añade su limitador al mismo archivo.
4. **Nombre de la pantalla de detalle (4.B, Mario).** El listado enlaza a ella. Propuesta: `package.html?id=<id>`.

---

## 2. Bloque 3.A · Auth real

Rama: `feat/s3a-auth-real`. Se recomienda **un solo PR en 4 commits** (ver "Orden de commits" al final del bloque), porque con el código congelándose el 13 no hay margen para dos revisiones. Si se prefiere revisar en partes, el commit 1 (BD + seed) puede ir como PR aparte porque no rompe nada.

**Alcance [MVP]:** pasos 1-4 y 6-13, y el checks funcional del paso 14. **[RECORTABLE]:** `create-user.ts` (paso 5), CORS (paso 12) y el check de rate limit (paso 14).

### Paso 1 · Dependencias

```powershell
npm install argon2 jsonwebtoken helmet cors
npm install -D @types/jsonwebtoken @types/cors
```

`argon2` trae binarios precompilados para Windows y Linux, así que no hace falta compilador.

### Paso 2 · Migración: email único sin distinguir mayúsculas

Prisma no sabe expresar un índice sobre `lower(email)`, así que se hace igual que Mario con el índice parcial: SQL a mano y el `schema.prisma` tal cual.

```powershell
npx prisma migrate dev --create-only --name users_email_lower_unique --config prisma7.config.ts
```

Contenido de `prisma/migrations/<timestamp>_users_email_lower_unique/migration.sql`:

```sql
-- Email único sin distinguir mayúsculas (plan, sección 3).
-- 1) Normaliza los emails existentes. Si hubiera dos que solo difieren en mayúsculas,
--    este UPDATE falla (los dos pasarían a ser iguales y ux_users_email, el índice exacto,
--    lo impide): es lo que queremos, porque hay que resolverlo a mano antes de seguir.
UPDATE "users" SET "email" = lower("email") WHERE "email" <> lower("email");

-- 2) Índice único por expresión. Se mantiene ux_users_email (exacto) porque Prisma lo
--    necesita en schema.prisma para findUnique/upsert por email.
CREATE UNIQUE INDEX "ux_users_email_lower" ON "users" (lower("email"));
```

- `schema.prisma` **no cambia**: añade solo el comentario `// + ux_users_email_lower sobre lower(email), solo en la migración` encima de `email`.
- Aplica la migración con `npx prisma migrate dev --config prisma7.config.ts` y regenera el cliente con `npx prisma generate --config prisma7.config.ts`.
- **Comprobación de drift (solo es una comprobación, no se commitea):** no sabemos si Prisma ignora los índices de expresión y parciales al comparar. Ejecuta `npx prisma migrate dev --create-only --name drift_check --config prisma7.config.ts` y **lee el SQL generado**. Si propone un `DROP INDEX` de `ux_users_email_lower` o de `pickup_codes_code_hash_unused_key`, **borra esa migración** y avisa al equipo: cualquier `migrate dev` futuro tendrá que revisarse a mano para no perder esos índices. Si no genera nada, también se borra el directorio vacío.
- **Los emails se guardan en minúsculas** (zod `.toLowerCase()` en el login y en `create-user.ts`; avisa a David para el futuro `POST /users` de 4.C). Aun así, el login **no depende de ello**: busca sin distinguir mayúsculas (paso 8).

### Paso 3 · `backend/src/services/password.ts` (nuevo)

```ts
import argon2 from 'argon2'

// Argon2id: recomendación actual de OWASP. argon2.hash genera la sal automáticamente.
export const hashPassword = (plain: string) =>
  argon2.hash(plain, { type: argon2.argon2id })

export const verifyPassword = (plain: string, hash: string) =>
  argon2.verify(hash, plain)

// Los destinatarios guardan "!" (sin contraseña). No es un hash Argon2 y argon2.verify
// lanzaría, así que antes de verificar se comprueba con esto.
export const isPasswordHash = (hash: string) => hash.startsWith('$argon2')
```

### Paso 4 · Seed con usuarios de recepción reales

En `prisma/seed-manuals.ts`:

1. Lee y valida la contraseña al principio. Si falta o es corta, el seed **no arranca**:
   ```ts
   const seedPassword = process.env.SEED_RECEPTION_PASSWORD
   if (!seedPassword || seedPassword.length < 12) {
     throw new Error('Define SEED_RECEPTION_PASSWORD en .env (mínimo 12 caracteres)')
   }
   const receptionHash = await hashPassword(seedPassword) // una sola vez: Argon2 es lento a propósito
   ```
   Importa `hashPassword` de `../backend/src/services/password.ts`. No importes `db.ts`, porque arrastra `config.ts` y obligaría a tener todas las variables de la app.
2. Sustituye `demoUser` por una lista `receptionUsers`, toda ficticia:
   - `recepcion@paqueteria.local`: Recepción Demo, `isReception: true`, `active: true`. Se mantiene el email para no dejar huérfano al usuario que ya tiene `is_reception` en las BD locales.
   - `recepcion2@paqueteria.local`: Recepción Tarde, `isReception: true`, `active: true`.
   - **Solo si `process.env.NODE_ENV !== 'production'`:** `recepcion.baja@paqueteria.local`, Recepción Baja, `isReception: true`, `active: false`. Con contraseña correcta, el login responde **403**. Es la única forma de probar ese caso (los destinatarios nunca tienen contraseña) y no debe existir en la BD desplegada.
3. En el `upsert` de los usuarios de recepción, pon `passwordHash: receptionHash` **también en `update`**: así, volver a lanzar el seed actualiza la contraseña. Los destinatarios siguen con `NO_PASSWORD` y `active: true`. En recepción, el `active` de cada uno sale de la lista (no se fuerza a `true`; hoy `update: { ...data, active: true }` reactivaría al usuario de baja).
4. Quita el comentario sobre `DEMO_USER_EMAIL`.

### Paso 5 · `prisma/create-user.ts` (nuevo) **[RECORTABLE]**

Si falta tiempo, se deja para después: el seed ya da usuarios para entrar. Script interactivo para dar de alta un usuario de recepción (Prisma Studio no sirve porque no genera el hash):

- Usa `node:readline/promises` (`createInterface({ input: process.stdin, output: process.stdout })`).
- Pide email, nombre, apellidos (opcional), contraseña y la confirmación de la contraseña.
- Valida con zod:
  - email: `z.string().trim().toLowerCase().pipe(z.email())`
  - nombre: 1-80 caracteres
  - contraseña: 12-128 caracteres y las dos iguales
- Si el email ya existe (`findFirst` con `mode: 'insensitive'`, para que el índice `lower(email)` no sea quien falle), termina con error y `process.exitCode = 1`. No promociona destinatarios a recepción en silencio.
- Crea el usuario con `type: 'staff'`, `isReception: true`, `active: true` y `passwordHash: await hashPassword(pw)`.
- Usa su propio `PrismaClient` con `PrismaPg`, como hace el seed, y llama a `$disconnect()` en el `finally`.
- Limitación conocida: la contraseña se ve al teclearla. Es un script local; si sobra tiempo, se oculta.

En `package.json` (patrón de la referencia):

```json
"seed": "tsx prisma/seed-manuals.ts",
"create-user": "tsx prisma/create-user.ts"
```

### Paso 6 · `backend/src/config.ts` y `.env.example`

```ts
const envSchema = z.object({
  DATABASE_URL: z.string().min(1),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  // Solo decide qué rutas de entrada se montan; requireAuth usa siempre el JWT propio.
  AUTH_MODE: z.enum(['local', 'microsoft']).default('local'),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET debe tener al menos 32 caracteres'),
  // 15 min según el plan; la revisión (D1) propone 480 (un turno).
  JWT_TTL_MINUTES: z.coerce.number().int().positive().max(24 * 60).default(15),
  // Nº de proxies delante de la API: 0 en local, 1 en Render. Sin esto, el rate limit
  // ve la IP del proxy y todo el mundo comparte el cupo.
  TRUST_PROXY: z.coerce.number().int().min(0).default(0),
  // Intentos de login FALLIDOS por IP cada 15 min. 10 por defecto: con 5, un par de despistes
  // en la demo bloquearían a toda la clase si comparte IP. Los checks funcionales lo suben.
  LOGIN_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(10),
  // Solo en desarrollo, para un front servido desde otro puerto. Vacío = sin CORS (mismo origen).
  CORS_ORIGINS: z
    .string()
    .default('')
    .transform(s => s.split(',').map(o => o.trim()).filter(Boolean)),
  PICKUP_CODE_SECRET: z.string().min(1),
  RESEND_API_KEY: z.string().min(1),
  EMAIL_FROM: z.string().min(1),
})
```

- Se **eliminan** `DEMO_USER_EMAIL`, `MS_TENANT_ID`, `MS_CLIENT_ID` y el `.refine`. Microsoft responde 501 y no necesita nada. Cuando se implemente, añadirá sus `MICROSOFT_*` (`MSAL-auth-integration.md` §5).
- Busca con grep que nadie más use `MS_` ni `DEMO_USER_EMAIL`.

`.env.example`:

```dotenv
AUTH_MODE=local
# Genera uno propio (la app NO arranca con este valor, es demasiado corto):
#   node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
JWT_SECRET=CAMBIA-ESTO
JWT_TTL_MINUTES=15
TRUST_PROXY=0
LOGIN_RATE_LIMIT_MAX=10
CORS_ORIGINS=
# Contraseña de los usuarios de recepción del seed (mínimo 12). Solo en .env, nunca en el repo.
SEED_RECEPTION_PASSWORD=
```

Quita `DEMO_USER_EMAIL` y deja el resto como está.

### Paso 7 · `backend/src/services/token.service.ts` (nuevo): única emisión del JWT

```ts
import jwt from 'jsonwebtoken'
import { z } from 'zod'
import { config } from '../config.js'
import { UnauthorizedError } from '../errors/app-error.js'

// Único sitio donde se firma y verifica el JWT propio. El login local lo usa y el futuro
// flujo de Microsoft lo reutilizará sin cambios (MSAL-auth-integration.md §11).
// Solo lleva `sub`: nombre, email y acceso se recargan de la BD en cada petición.
const payloadSchema = z.object({ sub: z.string().regex(/^\d+$/) })

export function issueAccessToken(userId: number) {
  return jwt.sign({ sub: String(userId) }, config.JWT_SECRET, {
    algorithm: 'HS256',
    expiresIn: config.JWT_TTL_MINUTES * 60, // segundos
  })
}

// Devuelve el id del usuario o lanza 401. Sin detalles: no ayudamos al atacante.
export function verifyAccessToken(token: string): number {
  try {
    // algorithms fijado: no se aceptan tokens con otro algoritmo (ni "none")
    const decoded = jwt.verify(token, config.JWT_SECRET, { algorithms: ['HS256'] })
    return Number(payloadSchema.parse(decoded).sub)
  } catch {
    throw new UnauthorizedError('Invalid or expired token')
  }
}
```

### Paso 8 · Regla de acceso compartida y repositorio de usuarios

`backend/src/auth/reception-access.ts` (nuevo). La usan el proveedor JWT, el login y, en el futuro, Microsoft:

```ts
import type { AuthPayload } from './auth-provider.js'

type AccessUser = {
  id: number
  email: string
  firstName: string
  lastName: string | null
  active: boolean
  isReception: boolean
}

// Única regla de acceso de la app: usuario activo y de recepción.
export const hasReceptionAccess = (user: AccessUser) => user.active && user.isReception

export const toAuthPayload = (user: AccessUser): AuthPayload => ({
  sub: String(user.id),
  email: user.email,
  name: [user.firstName, user.lastName].filter(Boolean).join(' '), // last_name puede ser NULL
})
```

En `backend/src/repositories/users.repository.ts`:

```ts
const authUserSelect = {
  id: true, email: true, firstName: true, lastName: true, isReception: true, active: true,
} as const

// requireAuth: recarga el usuario del token en cada petición.
findAuthUserById: (id: number) =>
  prisma.user.findUnique({ where: { id }, select: authUserSelect }),

// Login: la ÚNICA consulta que devuelve el hash. Se busca SIN distinguir mayúsculas (como
// hacía findByEmail): así un usuario guardado como "Ana@x.com" por otro bloque o a mano
// sigue pudiendo entrar. El índice lower(email) garantiza que habrá como mucho uno.
findForLogin: (email: string) =>
  prisma.user.findFirst({
    where: { email: { equals: email, mode: 'insensitive' } },
    select: { ...authUserSelect, passwordHash: true },
  }),
```

Borra `findByEmail` cuando nada más lo use (solo lo usaba el mock: compruébalo con grep). No toques `findById` ni `search`: son de otros bloques.

### Paso 9 · Proveedor JWT y fin del mock

`backend/src/auth/jwt.provider.ts` (nuevo):

```ts
import { ForbiddenError, UnauthorizedError } from '../errors/app-error.js'
import { usersRepository } from '../repositories/users.repository.js'
import { verifyAccessToken } from '../services/token.service.js'
import type { AuthPayload, AuthProvider } from './auth-provider.js'
import { hasReceptionAccess, toAuthPayload } from './reception-access.js'

export const jwtProvider: AuthProvider = {
  async authenticate(req): Promise<AuthPayload> {
    const header = req.headers.authorization
    if (!header?.startsWith('Bearer ')) throw new UnauthorizedError('Missing or malformed token')

    const userId = verifyAccessToken(header.slice('Bearer '.length))
    const user = await usersRepository.findAuthUserById(userId)
    if (!user) throw new UnauthorizedError('Invalid or expired token') // usuario borrado
    // 403 y no 401: sabemos quién es, pero no tiene acceso (dado de baja o no es de recepción).
    if (!hasReceptionAccess(user)) throw new ForbiddenError('Access denied')
    return toAuthPayload(user)
  },
}
```

- `auth/index.ts` pasa a `export const authProvider: AuthProvider = jwtProvider`. Se mantiene el archivo como punto único (MSAL §4).
- **Borra** `auth/mock.provider.ts` y `auth/microsoft.provider.ts` (MSAL §3: "Microsoft no es un `AuthProvider` de `requireAuth`").
- `middlewares/require-auth.ts` no cambia de lógica: solo actualiza el comentario ("proveedor JWT").
- `auth/auth-provider.ts`: actualiza el comentario. El contrato no cambia.

### Paso 10 · Esquema, validación y rate limit

`backend/src/schemas/auth.schema.ts` (nuevo):

```ts
import { z } from 'zod'

// "Ana@X.com " y "ana@x.com" son el mismo usuario
const email = z.string().trim().toLowerCase().pipe(z.email())

export const loginSchema = z.object({
  email,
  password: z.string().min(1).max(128), // tope: no se hashean megas de texto
})

export type LoginInput = z.infer<typeof loginSchema>
```

`backend/src/middlewares/validate.ts` (nuevo): copia `validateBody` de la referencia tal cual.

`backend/src/middlewares/rate-limit.ts` (nuevo):

```ts
import { rateLimit } from 'express-rate-limit'
import { config } from '../config.js'

// En tests no se limita: todas las peticiones salen de la misma IP.
const skip = () => config.NODE_ENV === 'test'

export const generalRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 100,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Too many requests, please try again later' },
  skip,
})

export const loginRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: config.LOGIN_RATE_LIMIT_MAX, // intentos FALLIDOS por IP (cualquier respuesta ≥ 400)
  skipSuccessfulRequests: true, // un login correcto no gasta intento
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Too many login attempts, try again later' },
  skip,
})
// 3.C (David) añade aquí los limitadores de verify-code y deliver.
```

Ojo: `loginRateLimiter` se necesita ya en el commit del núcleo de auth (paso 11). `generalRateLimiter` se conecta después, en el commit de hardening (paso 12).

### Paso 11 · Servicio, controlador y rutas de auth

`backend/src/services/auth.service.ts`:

```ts
import { hasReceptionAccess } from '../auth/reception-access.js'
import { config } from '../config.js'
import { ForbiddenError, NotImplementedError, UnauthorizedError } from '../errors/app-error.js'
import { usersRepository } from '../repositories/users.repository.js'
import type { LoginInput } from '../schemas/auth.schema.js'
import { hashPassword, isPasswordHash, verifyPassword } from './password.js'
import { issueAccessToken } from './token.service.js'

// Hash de una contraseña que nadie tiene. Si el email no existe, o el usuario no tiene
// contraseña ("!"), se verifica contra él igualmente: el login tarda lo mismo y el tiempo
// de respuesta no delata qué emails existen.
const DUMMY_HASH = await hashPassword('dummy-password-for-timing')

export const authService = {
  // Solo el modo: el front no necesita nada más.
  getConfig: () => ({ mode: config.AUTH_MODE }),

  async login({ email, password }: LoginInput) {
    const user = await usersRepository.findForLogin(email)
    const hasPassword = user !== null && isPasswordHash(user.passwordHash)
    const valid = await verifyPassword(password, hasPassword ? user.passwordHash : DUMMY_HASH)
    if (!user || !hasPassword || !valid) throw new UnauthorizedError('Invalid credentials')

    // Solo tras una contraseña correcta se revela que no tiene acceso (403).
    if (!hasReceptionAccess(user)) throw new ForbiddenError('Access denied')
    return { token: issueAccessToken(user.id) }
  },

  microsoftLogin: () => {
    throw new NotImplementedError('Microsoft authentication is not implemented yet')
  },
}
```

`backend/src/controllers/auth.controller.ts`: quita `mockLogin` y añade:

```ts
login: async (req: Request, res: Response) => {
  res.status(200).json(await authService.login(req.body)) // body ya validado por validateBody
},
microsoftLogin: () => authService.microsoftLogin(),
```

`backend/src/routes/auth.routes.ts`:

```ts
authRouter.get('/config', authController.getConfig)
authRouter.get('/me', requireAuth, authController.me)

// AUTH_MODE solo decide la ruta de entrada; el resto de la API usa siempre el JWT propio.
if (config.AUTH_MODE === 'local') {
  // rate limit → validación → controlador (orden de la referencia)
  authRouter.post('/login', loginRateLimiter, validateBody(loginSchema), authController.login)
} else {
  authRouter.get('/microsoft', authController.microsoftLogin) // 501 hasta la sección 7
}
```

`POST /auth/mock-login` desaparece y pasa a dar 404.

### Paso 12 · Hardening en `backend/src/app.ts`

Orden de la referencia: cabeceras → CORS → estáticos → límite → parseo → rutas → 404 → errores.

```ts
export const app = express()

app.set('trust proxy', config.TRUST_PROXY)

app.use(helmet()) // también para el front estático: va antes de express.static
if (config.NODE_ENV === 'development' && config.CORS_ORIGINS.length > 0) {
  app.use(cors({ origin: config.CORS_ORIGINS })) // en producción, mismo origen: sin CORS
}

app.use(express.static(path.resolve(import.meta.dirname, '../../static')))

app.use('/api/v1', generalRateLimiter)
app.use(express.json({ limit: '100kb' }))

app.use('/api/v1/auth', authRouter)
// ... resto de routers igual

// Ruta inexistente de la API: 404 en JSON, no la página HTML de Express (revisión, problema 7)
app.use('/api', (_req, _res) => {
  throw new NotFoundError('Endpoint')
})

app.use(errorHandler)
```

- La CSP por defecto de helmet es compatible con el front actual: solo usa `<script type="module" src>` del mismo origen, sin scripts ni estilos en línea. Compruébalo abriendo `index.html` y `receive.html` con la consola del navegador abierta.
- La CSP por defecto incluye `upgrade-insecure-requests`. Es inofensiva en Chrome y Firefox, pero Safari puede fallar sobre `http://localhost`. Si alguien lo sufre, desactívalo solo en desarrollo: `helmet({ contentSecurityPolicy: { useDefaults: true, directives: { 'upgrade-insecure-requests': null } } })`.
- **[RECORTABLE]** el bloque de CORS: el front se sirve desde el mismo origen, así que solo hace falta si alguien usa otro puerto en desarrollo.
- En `error-handler.ts`, añade el caso `entity.too.large` → 413, como en la referencia.

### Paso 13 · Front

- `static/js/resources/auth.js`:
  - Quita el comentario "FALTA DEL BACK".
  - Deja documentado el contrato: `{ email, password } → 200 { token }`, 401 credenciales inválidas, 403 sin acceso, 429 demasiados intentos y 404 si `AUTH_MODE=microsoft`.
- `static/js/pages/login.js`, en `LOGIN_ERROR_MESSAGES`:
  - 404: cambia el comentario a "con `AUTH_MODE=microsoft` no se monta `POST /auth/login`" y mantén el mensaje.
  - Añade `429: 'Demasiados intentos fallidos. Espera unos minutos y vuelve a intentarlo.'`.
- No hace falta nada más: `api.js` ya guarda el token, envía `Bearer` y gestiona 401 y 403.

### Paso 14 · Comprobaciones (`checks/`) **[MVP: lo funcional; el rate limit es RECORTABLE]**

Crea `checks/lib.ts` (copia de la referencia, con `ensureApiUp` contra `/auth/config`) y dos scripts. Añade `"checks"` al `include` de `tsconfig.json` para que pasen por el typecheck. Leen la contraseña de `SEED_RECEPTION_PASSWORD` con `import 'dotenv/config'`.

**Por qué dos scripts:** `loginRateLimiter` cuenta como fallo **cualquier respuesta ≥ 400** (401, 403 y también 400 de validación). Los checks funcionales hacen varios intentos fallidos a propósito, así que, con el límite por defecto, se quedarían sin cupo a media ejecución y empezarían a recibir 429 aunque el login fuera correcto.

| Script | Cómo se lanza | Qué comprueba |
|---|---|---|
| `checks/s3a.ts` (funcional) | API arrancada con `LOGIN_RATE_LIMIT_MAX=100` (`$env:LOGIN_RATE_LIMIT_MAX=100; npm run dev`) | Todo lo de la tabla de abajo |
| `checks/s3a-ratelimit.ts` | API **recién arrancada** con el valor por defecto (reinicia para resetear el contador, que vive en memoria) | Que, tras `LOGIN_RATE_LIMIT_MAX` fallos, el siguiente intento da 429. Lee el límite de `process.env.LOGIN_RATE_LIMIT_MAX ?? 10`. Bloquea tu IP 15 min |

`s3a.ts` hace **un único login válido** al principio y reutiliza el token en el resto.

| Sección | Comprobación | Esperado |
|---|---|---|
| Login | `recepcion@paqueteria.local` con la contraseña del seed | 200 y `token` |
| | El mismo email en mayúsculas y con espacios alrededor | 200 |
| | Contraseña incorrecta | 401 `Invalid credentials` |
| | Email que no existe | 401 con **el mismo** mensaje |
| | Destinatario (`lucia.martin@example.com`, hash `"!"`) | 401 |
| | `recepcion.baja@…` (inactivo) con la contraseña correcta (solo si el seed no es de producción) | 403 |
| | Body sin email o con un email no válido | 400 |
| Token | El payload decodificado solo tiene `sub`, `iat` y `exp` | sin `role` ni datos personales |
| | `GET /auth/me` con token | 200 `{ user: { sub, email, name } }` |
| | `GET /auth/me` sin token / con el token alterado / con `alg: none` | 401 |
| | `GET /packages/1` con token | 200 o 404, nunca 401 |
| Mock | `POST /auth/mock-login` | 404 (JSON) |
| | `GET /auth/config` | `{ mode: 'local' }` |
| Helmet | `X-Content-Type-Options: nosniff` y sin `X-Powered-By` | ✓ |

Comprueba también a mano: desactiva en Prisma Studio el usuario con el que has entrado y recarga `receive.html`. Debe volver al login con "Acceso denegado" (403).

### Paso 15 · Cierre del bloque

- `npm run typecheck` en verde.
- Actualiza `README.md` y `AGENTS.md`:
  - arranque con `.env` (`JWT_SECRET`, `SEED_RECEPTION_PASSWORD`), `npm run seed` y `npm run create-user`,
  - borra la línea "no hay script de npm `seed`".
- Actualiza `plan_aplicacion.md`:
  - marca 3.A como hecho,
  - quita `POST /auth/mock-login` de la tabla de la API,
  - pon `JWT_TTL_MINUTES` donde dice "15 min".
- PR a `main`. En la descripción del PR incluye la salida de `checks/s3a.ts`.
- **Mensaje al equipo cuando entre:** "Ya no hay mock. Actualizad `.env` (`AUTH_MODE=local`, `JWT_SECRET`, `SEED_RECEPTION_PASSWORD`, fuera `DEMO_USER_EMAIL`), `npm install`, `prisma migrate dev`, `prisma generate` y `npm run seed`. Se entra con `recepcion@paqueteria.local`."
- Para el despliegue (5.B), apunta estas variables: `JWT_SECRET` propio, `TRUST_PROXY=1`, `AUTH_MODE=local`, `LOGIN_RATE_LIMIT_MAX` (opcional) y lanzar el seed con `SEED_RECEPTION_PASSWORD` y `NODE_ENV=production` (así no se crea el usuario de baja).

### Orden de commits de 3.A (un PR, 4 commits)

Cada commit deja el repo compilando (`npm run typecheck`):

1. **BD y usuarios:** migración `lower(email)` (paso 2), `password.ts` (paso 3), seed con contraseñas (paso 4) y, si hay tiempo, `create-user.ts` (paso 5).
2. **Núcleo de auth:** dependencias (paso 1), `config.ts` + `.env.example` (paso 6), `token.service`, `reception-access`, repositorio, `jwt.provider`, borrado del mock (pasos 7-9), esquema, `validate.ts` y `rate-limit.ts` con `loginRateLimiter` (paso 10), `auth.service`, controlador y rutas (paso 11).
3. **Hardening:** `app.ts` con helmet, `trust proxy`, límite general, `json({ limit })`, 404 en JSON y 413 (paso 12).
4. **Front, checks y docs:** pasos 13-15.

---

## 3. Sobre los tests

El plan exige tests para dar un bloque por hecho, pero en `main` no hay infraestructura (`npm test` hace `exit 1` y el CI solo hace typecheck). Lo que se propone, en este orden:

1. Si 3.C ya ha montado vitest + supertest + BD de test, `checks/s3a.ts` y `checks/s4a.ts` se escriben como tests de supertest contra `app` (está exportada sin `listen`, como en la referencia).
2. Si no, se usan los scripts `checks/`, como en la sesión 5 de la referencia. Son reproducibles, no necesitan dependencias nuevas y se ejecutan a mano. Hay que decir en el PR que **no corren en el CI**.

---

## 4. Bloque 4.A · `GET /packages` + pantalla de listado

Rama: `feat/s4a-listado`. Depende de que 3.A esté en `main` (para probar con login real). Un PR con back y front, o dos si se quiere revisar por separado.

**Alcance [MVP]:** pasos 1-3 (back) y 4-7 (pantalla con filtros de estado y destinatario, búsqueda por código, orden por defecto y paginación). **[RECORTABLE]:** el orden por `deliveredAt`, guardar los filtros en la URL y los datos de demo (paso 8).

### Contrato

```
GET /api/v1/packages?status=stored&owner=12&search=34&page=1&pageSize=20&sort=-receivedAt
```

| Parámetro | Tipo | Por defecto | Notas |
|---|---|---|---|
| `status` | `stored` \| `delivered` | todos | |
| `owner` | id de usuario | todos | El front lo elige con el buscador de destinatarios |
| `search` | id numérico del paquete | — | El front quita el `P-`. Coincidencia exacta (plan §4) |
| `page` | entero ≥ 1 | 1 | Si la página no existe, `items: []` |
| `pageSize` | 1-50 | 20 | Tope: nunca se devuelve todo (API4) |
| `sort` | `-receivedAt` \| `receivedAt` \| `-deliveredAt` \| `deliveredAt` | `-receivedAt` | Desempate por `id desc`. `deliveredAt` deja los nulos al final |

Respuesta 200:

```json
{
  "items": [
    {
      "id": 34, "status": "stored", "sender": "Amazon",
      "receivedAt": "2026-12-10T09:12:00.000Z", "deliveredAt": null,
      "owner": { "id": 12, "firstName": "Lucía", "lastName": "Martín", "email": "lucia.martin@example.com" },
      "location": { "id": 3, "code": "A3" }
    }
  ],
  "total": 1, "page": 1, "pageSize": 20, "totalPages": 1
}
```

Errores: 400 si un parámetro no es válido (`status=foo`, `pageSize=500`, `search=abc`, parámetro repetido), 401 sin token y 403 sin acceso. **Pásale este contrato a Mario (4.B)**: los elementos tienen la misma forma que `GET /packages/:id`.

### Paso 1 · `backend/src/schemas/packages.schema.ts`

```ts
export const PACKAGE_SORTS = ['-receivedAt', 'receivedAt', '-deliveredAt', 'deliveredAt'] as const

// GET /packages. Llega todo como texto: z.coerce lo convierte. Un parámetro repetido llega
// como array y falla (400), que es lo que queremos.
const MAX_INT4 = 2_147_483_647 // los ids son Int de Postgres: más allá, Prisma lanza y sale un 500

export const listPackagesQuerySchema = z.object({
  status: z.enum(['stored', 'delivered']).optional(),
  owner: z.coerce.number().int().positive().max(MAX_INT4).optional(),
  search: z.coerce.number().int().positive().max(MAX_INT4).optional(), // id del paquete, sin "P-"
  page: z.coerce.number().int().positive().default(1),
  pageSize: z.coerce.number().int().positive().max(50).default(20),
  sort: z.enum(PACKAGE_SORTS).default('-receivedAt'),
})

export type ListPackagesQuery = z.infer<typeof listPackagesQuerySchema>
```

Ojo: `z.coerce.number()` convierte `""` en `0`, que falla con `positive()` (400). El front **no envía** parámetros vacíos.

**Mismo fallo ya existente:** `packageIdParamsSchema` (`GET /packages/:id`) tampoco tiene tope, así que `/packages/99999999999` da 500. Exporta `MAX_INT4` y añade `.max(MAX_INT4)` también ahí (cambio de una línea; avisa a Mario, que toca ese archivo en 4.B).

### Paso 2 · Repositorio (`packages.repository.ts`)

Lo que es de Prisma (`where`, `orderBy`) se queda en el repositorio. El servicio solo habla de filtros y páginas.

```ts
import type { Prisma } from '../../../generated/prisma/client.js'
import type { ListPackagesQuery } from '../schemas/packages.schema.js'

const ORDER_BY = {
  '-receivedAt': { receivedAt: 'desc' },
  receivedAt: { receivedAt: 'asc' },
  '-deliveredAt': { deliveredAt: { sort: 'desc', nulls: 'last' } },
  deliveredAt: { deliveredAt: { sort: 'asc', nulls: 'last' } },
} satisfies Record<ListPackagesQuery['sort'], Prisma.PackageOrderByWithRelationInput>

// dentro de packagesRepository:
// Página de paquetes + total con los mismos filtros. Un filtro `undefined` no filtra.
findMany: (
  filters: { status?: ListPackagesQuery['status']; ownerId?: number; id?: number },
  { skip, take, sort }: { skip: number; take: number; sort: ListPackagesQuery['sort'] },
) => {
  const where = { status: filters.status, ownerId: filters.ownerId, id: filters.id }
  return prisma.$transaction([
    prisma.package.findMany({
      where,
      include: packageInclude, // owner sin password_hash (API3)
      orderBy: [ORDER_BY[sort], { id: 'desc' }], // desempate: sin él la paginación no es determinista
      skip,
      take,
    }),
    prisma.package.count({ where }),
  ])
},
```

Si TypeScript se queja de `ORDER_BY` por los literales, añade `as const` a cada valor.

### Paso 3 · Servicio, controlador y ruta

`packages.service.ts`:

```ts
async list({ status, owner, search, page, pageSize, sort }: ListPackagesQuery) {
  const [items, total] = await packagesRepository.findMany(
    { status, ownerId: owner, id: search },
    { skip: (page - 1) * pageSize, take: pageSize, sort },
  )
  return { items, total, page, pageSize, totalPages: Math.max(1, Math.ceil(total / pageSize)) }
},
```

`packages.controller.ts`:

```ts
// GET /packages → 200 con la página. Express 5: req.query es de solo lectura, se valida aquí.
list: async (req: Request, res: Response) => {
  const query = listPackagesQuerySchema.parse(req.query)
  res.status(200).json(await packagesService.list(query))
},
```

`packages.routes.ts`: `packagesRouter.get('/', packagesController.list)` **antes** de `get('/:id')`. Las rutas `POST /verify-code` y `POST /deliver` de 3.C no chocan porque son POST.

Índices: con los datos del MVP no hacen falta. Si se añaden (`@@index([status, receivedAt])`, `@@index([ownerId])`), que sea en una migración coordinada con el resto, no por libre.

### Paso 4 · Front: recursos y utilidades

- `static/js/resources/packages.js`: añade
  ```js
  /**
   * GET /packages → { items, total, page, pageSize, totalPages }
   * Los filtros vacíos no se envían (el back rechaza "").
   * @param {{ status?: string, owner?: number, search?: number, page?: number, sort?: string }} filters
   * @param {{ signal?: AbortSignal }} [options] Para cancelar la carga anterior.
   */
  export function listPackages(filters, { signal } = {}) {
    const params = new URLSearchParams()
    for (const [key, value] of Object.entries(filters)) {
      if (value !== undefined && value !== '') params.set(key, String(value))
    }
    return request(`/packages?${params}`, { signal })
  }
  ```
- `static/js/lib/package-status.js` (nuevo, compártelo con 4.B): `STATUS_LABELS = { stored: 'Guardado', delivered: 'Entregado' }` y `formatPackageStatus(status)`.
- `static/js/lib/date-format.js` (nuevo, también para 4.B): `formatDateTime(iso)` con `Intl.DateTimeFormat('es-ES', { dateStyle: 'short', timeStyle: 'short' })`. Devuelve `'-'` si es `null`.
- `static/js/lib/package-code.js`: añade `parsePackageCode(text)`, que acepta `P-34`, `p-34` o `34` y devuelve el número, o `null` si no es válido (`/^\s*(?:P-)?(\d+)\s*$/i`) o si pasa de `2147483647` (así el front no manda ids que el back rechazaría con 400).

### Paso 5 · Front: `static/packages.html`

Mismo esqueleto que `receive.html` (cabecera, `data-user-name`, cerrar sesión, `data-shell-error`), con el nav con `aria-current="page"` en "Paquetes". Contenido:

1. **Formulario de filtros** (`<form class="card form filters" data-filters role="search">`):
   - Estado: `<select name="status">` con "Todos", "Guardados" y "Entregados".
   - Destinatario: el mismo buscador que en el alta (`input` + `ul` de resultados + `role="status"`), con el id en un oculto `name="owner"` y un botón "Quitar" para borrar el filtro.
   - Código: `<input name="search" inputmode="text" placeholder="P-34">` con su mensaje de error de campo.
   - Orden: `<select name="sort">` con "Más recientes", "Más antiguos", "Entregados recientes" y "Entregados antiguos".
   - Botones "Buscar" (submit) y "Limpiar".
2. **Resumen** `<p role="status" data-summary>`: "12 paquetes · página 1 de 1", "Cargando…" o "No hay paquetes con estos filtros".
3. **Error** `<p class="banner banner--error" role="alert" data-list-error hidden>`.
4. **Tabla** dentro de `<div class="table-wrapper" data-table-wrapper>`, que tendrá `aria-busy` mientras carga:
   `<table class="data-table"><caption class="visually-hidden">Paquetes</caption>` con `<th scope="col">` para Código, Destinatario, Ubicación, Estado, Recibido y Entregado, y `<tbody data-rows>`.
5. **Paginación** `<nav class="pagination" aria-label="Paginación">` con "Anterior", "Página X de Y" y "Siguiente" (deshabilitados en los extremos).

Al final, `<script type="module" src="js/pages/packages.js">`. Sin scripts ni estilos en línea (CSP de helmet).

### Paso 6 · Front: `static/js/ui/package-table.js` y `static/js/pages/packages.js`

`ui/package-table.js` solo toca el DOM, como `user-search.js`:

- `renderPackageRows(tbody, items)` crea las filas con `document.createElement` y `textContent`, **nunca `innerHTML`**, porque remitente y nombres vienen de la BD.
- La celda Código es un `<a href="package.html?id=34">P-34</a>`. La página de detalle es de Mario (4.B), así que pon la ruta en una constante `DETAIL_PAGE`.
- El estado va en `<span class="status-badge status-badge--stored">Guardado</span>`.

`pages/packages.js` orquesta la pantalla:

1. `initShell()` (cabecera y usuario).
2. **Estado en la URL:** lee `status`, `search`, `sort` y `page` de `location.search` y los pone en el formulario. Al buscar o paginar, actualízalos con `history.replaceState`. Así, recargar o volver desde el detalle conserva los filtros. El filtro de destinatario **no** va en la URL, porque no hay `GET /users/:id` para recuperar el nombre (limitación aceptada).
3. **Carga** `load()`:
   - Cancela la anterior (`AbortController`, como en `user-search.js`).
   - Pon `aria-busy` y "Cargando…".
   - Llama a `listPackages` y pinta filas, resumen y paginación.
   - Si `items` viene vacío: "No hay paquetes con estos filtros".
   - Si falla, usa `toUserMessage(error, { 400: 'Algún filtro no es válido.' })`. Ignora `AbortError`.
4. **Submit:**
   - Valida el código con `parsePackageCode`. Si no es válido, muestra el error en el campo y no llama al back.
   - `page = 1` y `load()`.
5. **Cambiar el estado o el orden** recarga directamente (`change`), sin pulsar "Buscar".
6. **Limpiar** hace `form.reset()`, `userSearch.reset()`, quita el destinatario, pone `page = 1` y recarga.
7. **Paginación** hace `page ± 1` y `load()`, y lleva el foco al resumen.

### Paso 7 · Estilos y navegación

- En `static/css/components.css`, añade una sección "Listado" al final del archivo para no chocar con otros PR:
  - `.filters`
  - `.table-wrapper` (`overflow-x: auto`)
  - `.data-table` y sus celdas
  - `.status-badge` con los modificadores `--stored` y `--delivered`
  - `.pagination`
  - `.visually-hidden`, si no existe

  Usa las variables (tokens) de `base.css` y no pongas colores sueltos.
- **Nav:** añade `<a class="app-header__link" href="packages.html">Paquetes</a>` en `receive.html` y en `packages.html`, **solo con los enlaces cuya página ya exista en `main`** (hoy "Recibir paquete" y "Paquetes"; "Entregar", "Destinatarios" y el detalle los añade quien los mergee). El orden objetivo, para que los PR no se pisen, es: Recibir paquete · Entregar · Paquetes · Destinatarios. La revisión propone generar el nav desde `app.js`: si se hace, que sea un PR pequeño aparte, no dentro de 4.A.
- **Enlace al detalle:** `package.html` es de Mario (4.B). Mientras no esté en `main`, `DETAIL_PAGE` apunta a él igualmente (la fila lleva un enlace que daría 404): si 4.B no llega a tiempo, deja el código como texto sin enlace con un `// TODO 4.B` en lugar de enlazar a una página inexistente.

### Paso 8 · Datos de demo **[RECORTABLE]**

El listado solo luce con datos variados, y "dejar datos de demo en el seed" no tiene dueño. Propuesta para que lo haga 4.A:

- Añade unos 10 paquetes ficticios en varios estados: guardados y entregados (con `deliveredAt` y `personalDeliveredById`), en varias ubicaciones y para varios destinatarios.
- **No borrar nada.** Una versión anterior de este plan proponía borrar los paquetes de los destinatarios del seed para ser idempotente, pero eso destruiría los paquetes reales creados en la demo desplegada cada vez que se relance el seed. En su lugar:
  - se marca cada paquete de demo con un remitente reconocible (por ejemplo, empieza por `[demo]`), y
  - el seed solo inserta si no existe ya ninguno con ese remitente (`count` previo). Así se puede relanzar sin duplicar ni borrar.
- Los guardados del seed no tienen código de recogida. Para probar la entrega se usa "reenviar" (4.B) o se da de alta uno nuevo desde la app.
- Coordínalo con Mario y David antes de tocar el seed otra vez.

### Paso 9 · Comprobaciones (`checks/s4a.ts`)

| Comprobación | Esperado |
|---|---|
| `GET /packages` sin token | 401 |
| `GET /packages` con token | 200 con `items`, `total`, `page`, `pageSize` y `totalPages` |
| `pageSize=2` | `items.length ≤ 2`; las páginas 1 y 2 no repiten ids |
| `status=delivered` | todos los `items` son `delivered` |
| `owner=<id>` | todos los `items` son de ese destinatario |
| `search=<id existente>` | exactamente 1 |
| `sort=receivedAt` | `receivedAt` ascendente |
| `status=foo`, `pageSize=500`, `search=abc`, `page=0` | 400 |
| `search=99999999999` / `owner=99999999999` (fuera de rango de `Int`) | 400, no 500 |
| `GET /packages/99999999999` | 400, no 500 |
| `page=9999` | 200 con `items: []` |
| JSON del listado | no contiene `passwordHash` ni `password_hash` |

En el navegador:

- Recarga con filtros puestos.
- Pulsa atrás desde el detalle.
- Navega la tabla con el teclado.
- Prueba un remitente con `<b>`: debe verse como texto.
- Prueba la vista estrecha (la tabla hace scroll horizontal).

### Paso 10 · Cierre

- `npm run typecheck`, `checks/s4a.ts` en verde y PR a `main`.
- Marca 4.A como hecho en `plan_aplicacion.md`.
- **Fechas reales:** el control del 11 ya pasó; estamos en el sprint 5 y **el código se congela el 13**. Lo que no esté en `main` el 13 no entra en la defensa del 14 a las 15:00. Prioriza lo **[MVP]**.
- Con los tres, antes de congelar: probar el flujo completo login → alta → email → verificar → entregar → aparece como entregado en el listado.

### Orden de commits de 4.A (un PR, 3 commits)

1. **Back:** esquema (con `MAX_INT4`), repositorio, servicio, controlador y ruta (pasos 1-3). Comprobable ya con `checks/s4a.ts`.
2. **Front:** recursos y utilidades, `packages.html`, `ui/package-table.js`, `pages/packages.js`, CSS y nav (pasos 4-7).
3. **[RECORTABLE]** Datos de demo en el seed (paso 8).

---

## 5. Discrepancias detectadas (avisar o corregir)

- **`MSAL-auth-integration.md`** todavía habla de `role` en `AuthPayload` y en el JWT, de `require-role.ts` y de que "cualquier `staff` cuenta como recepción". Hoy ya no es así (`is_reception`, sin roles). Actualízalo en el PR de 3.A o avisa a quien lo mantenga.
- **Duración del JWT:** el plan dice 15 min y la revisión (D1) 8 h. Queda configurable (§1).
- **Puerto de Postgres:** `AGENTS.md` dice 5433 y `.env.example` usa `DB_PORT=5432`. Hay que unificarlo.
- **`AGENTS.md`** dice que no hay script `seed`. Con 3.A sí lo hay: actualízalo.
- **Índices hechos a mano** (`ux_users_email_lower` y el parcial de `pickup_codes`): Prisma no los conoce. Revisad siempre el SQL que genera `migrate dev` antes de aplicarlo (§2, paso 2).
- **`GET /packages/:id` sin tope de id:** hoy `/packages/99999999999` da 500. Se corrige en 4.A (`MAX_INT4`).
- **Rate limit del login:** el plan no lo preveía y la revisión pedía 5-10/min; aquí se deja en 10 fallos cada 15 min por IP, configurable.

---

## 6. Checklist

### 3.A
- [x] Dependencias (`argon2`, `jsonwebtoken`, `helmet` 9, `cors` y sus tipos)
- [x] Migración `users_email_lower_unique` + comprobación de drift (vacía: Prisma no toca los índices a mano)
- [x] `services/password.ts`
- [x] Seed con 3 usuarios de recepción (uno inactivo, solo fuera de producción) y `SEED_RECEPTION_PASSWORD` + script `seed`
- [x] `prisma/create-user.ts` + script `create-user` (lee con el iterador de readline: funciona también por tubería)
- [x] `config.ts` (`local | microsoft`, `JWT_SECRET`, `JWT_TTL_MINUTES`, `TRUST_PROXY`, `LOGIN_RATE_LIMIT_MAX`, `CORS_ORIGINS`; fuera `DEMO_USER_EMAIL` y `MS_*`) + `.env.example`
- [x] `services/token.service.ts` (emisión y verificación únicas)
- [x] `auth/reception-access.ts` + `findAuthUserById` y `findForLogin` (búsqueda sin distinguir mayúsculas). `findByEmail` **se mantiene**: lo usa `usersService.create` (4.C)
- [x] `auth/jwt.provider.ts`, `auth/index.ts` → JWT, borrar `mock.provider.ts` y `microsoft.provider.ts`
- [x] `schemas/auth.schema.ts`, `middlewares/validate.ts`, `middlewares/rate-limit.ts` (solo login; el de `verify-code`/`deliver` ya lo puso 3.C en `packages.routes.ts`)
- [x] `auth.service` (login + `DUMMY_HASH` + `getConfig` solo con el modo), controlador y rutas según `AUTH_MODE` — 17/17 comprobaciones OK en local
- [x] `app.ts`: `trust proxy`, helmet, CORS solo en desarrollo, límite general 100/min, `json({ limit })`, 404 JSON en `/api` (el 413 en el error handler ya lo había añadido 4.C) — 15/15 comprobaciones OK, CSP compatible con todas las páginas
- [x] Front: `auth.js` y `login.js` (comentarios, 429)
- [x] `checks/lib.ts` + `checks/s3a.ts` (API con `LOGIN_RATE_LIMIT_MAX=100`: 21/21 OK) + `checks/s3a-ratelimit.ts` (3/3 OK). Comprobado también a mano: desactivar al usuario logueado → 403 en la siguiente petición
- [x] README, AGENTS y plan actualizados
- [x] 4 commits en la rama `feat/s3a-auth-real` (cada uno compila por sí solo)
- [ ] PR a `main` + aviso al equipo
- [ ] `MSAL-auth-integration.md` aún habla de `role` en el JWT y de `require-role.ts`: actualizarlo o avisar a quien lo mantenga (no tocado en 3.A)

### 4.A
- [x] `listPackagesQuerySchema` con `MAX_INT4` (y el mismo tope en `packageIdParamsSchema`). Orden solo por `receivedAt` (asc/desc); el de `deliveredAt` se recortó
- [x] `packagesRepository.findMany` (+ count, orden con desempate)
- [x] `packagesService.list`, `packagesController.list`, ruta antes de `/:id`
- [x] `checks/s4a.ts`: 16/16 con la BD vacía y 24/24 con 5 paquetes de prueba (insertados por SQL y borrados después)
- [ ] Contrato enviado a Mario (4.B)
- [x] `listPackages`, `package-status.js`, `date-format.js`, `parsePackageCode`
- [x] `packages.html` + `ui/package-table.js` + `pages/packages.js` (enlace a `detail.html?id=`, la página de 4.B). Sin filtros en la URL (recortado)
- [x] CSS del listado (`.page--wide` en `layout.css`, sección "Listado" al final de `components.css`) + enlace "Paquetes" en el nav de las 4 pantallas
- [x] Prueba E2E en Chrome headless: 25/25 (login real, filtros, código, destinatario, paginación, remitente con HTML mostrado como texto, sin errores de JS ni CSP). Único 404: `favicon.ico`, que no existe en ninguna pantalla
- [ ] (Recortable) paquetes de demo en el seed, sin borrar nada
- [ ] `checks/s4a.ts` + pruebas en el navegador
- [ ] PR a `main` **antes de que se congele el código el 13**
