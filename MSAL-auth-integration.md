# Microsoft Authentication — MSAL Node

> Guía de integración de Microsoft Entra ID en Paquetería EDEM. Referencia técnica y contexto para agentes de programación. Los fragmentos son orientativos, no archivos completos que deban reemplazar el código actual.
>
> **Estado:** integración **opcional**, solo si el proyecto pasa a producción (sprint 5 de `plan_aplicacion.md`). Parte del login local con JWT que se construye en el sprint 3 (bloque 3.A). Si al llegar aquí el código de 3.A difiere de lo descrito, manda el código: adaptar los fragmentos y documentar las diferencias.

## 1. Objetivo y alcance

Añadir el inicio de sesión con Microsoft como forma de obtener **el mismo JWT propio** que emite el login local, sin tocar la autorización ni la lógica de negocio.

- **No hay registro**, ni local ni con Microsoft. La organización ya tiene dadas de alta en Microsoft a las personas que usarán la app, y esas personas existen en `users` de antemano (seed, alta por admin o importación).
- Con `AUTH_MODE=microsoft` solo se entra con Microsoft: `POST /auth/login` (contraseña) deja de montarse.

### Base del proyecto (tras el sprint 3)

- Node.js, TypeScript (ESM, imports con extensión `.js`), Express 5, Prisma 7 (cliente generado en `generated/prisma`), PostgreSQL y Zod 4.
- `backend/src/config.ts`: configuración centralizada y validación de entorno con Zod. Ya existe `AUTH_MODE`.
- `backend/src/db.ts`: instancia de Prisma compartida.
- `backend/src/auth/`: `AuthPayload` (`sub`, `email`, `name`, `role`) y `AuthProvider`. `requireAuth` delega en el proveedor; desde 3.A siempre es el proveedor JWT.
- Login local (3.A): `POST /api/v1/auth/login` con Argon2id y `DUMMY_HASH`; JWT propio HS256 de 15 minutos con `sub: String(user.id)` y `role`. La emisión del JWT está en un único servicio.
- Roles `reception` / `admin` / `recipient`, **deducidos** de `is_admin` y `type` (no hay columna de rol). Solo `reception` y `admin` operan la app.
- Usuarios sin contraseña: `password_hash = "!"` (no es un hash válido).
- Errores centralizados en `backend/src/errors/app-error.ts` y rutas de auth en `backend/src/routes/auth.routes.ts`.

Referencia de arquitectura: [Sesión 4 — Autenticación y autorización de AcademIA](https://edem.emiliocarrion.com/s4/).

### Decisión arquitectónica

Microsoft verifica la identidad externa; la app conserva su identidad interna, sus roles y su JWT. No se aceptará un token de Microsoft como Bearer token de la API ni se sustituirá el sistema JWT.

```text
(AUTH_MODE=local)      Email + contraseña ── Argon2id ───┐
                                                         ├─ Usuario interno (Prisma)
(AUTH_MODE=microsoft)  Microsoft ── Entra ID / MSAL ─────┘           │
                                                                     ▼
                                                          Emisión del JWT propio
                                                                     │
                                                                     ▼
                                                          requireAuth → requireRole
                                                                     │
                                                                     ▼
                                                               Servicios
```

**Microsoft no es un `AuthProvider` de `requireAuth`.** Solo cambia cómo se obtiene el JWT; las peticiones a la API siempre se autentican con el proveedor JWT. Por eso el `microsoft.provider.ts` actual (501) se elimina o se reconvierte, y `AUTH_MODE` solo decide qué rutas de login se montan.

La integración es de tipo **web app confidencial**: el backend Express inicia el flujo y recibe el callback. El frontend no almacena credenciales de Entra ni ejecuta MSAL. Se asume un único tenant (EDEM) y frontend/backend bajo el mismo origen (Express sirve `static/`). Confirmar ambas cosas antes de desplegar.

## 2. Componentes y dependencias de Microsoft

| Componente | Responsabilidad |
| --- | --- |
| Microsoft Entra ID | Proveedor de identidad y políticas de acceso, incluido MFA. |
| MSAL Node (`@azure/msal-node`) | SDK para iniciar la autenticación y canjear códigos de autorización. |
| OpenID Connect (OIDC) | Protocolo para acreditar la identidad mediante un ID token. |
| OAuth 2.0 | Marco de autorización para recursos protegidos. |
| PKCE | Vincula el código de autorización con la petición que inició el flujo. |
| Microsoft Graph | API opcional para recursos de Microsoft 365; no necesaria para iniciar sesión. |

Dependencia principal:

```bash
npm install @azure/msal-node
```

Para almacenar temporalmente la transacción OAuth en una sesión del servidor:

```bash
npm install express-session
npm install -D @types/express-session
```

Para verificar explícitamente los ID tokens de Entra en el servidor mediante JWKS y metadatos OIDC:

```bash
npm install jose
```

`express-session` y `jose` son auxiliares, no SDK de Microsoft. La sesión temporal no reemplaza el JWT de la API. No instalar Passport, MSAL Browser, otro ORM ni un segundo sistema de autenticación.

## 3. Registro de la aplicación en Microsoft Entra ID

Lo hace **IT de EDEM** (no depende del equipo; pedirlo pronto). Hay que facilitarles la URI de callback y pedir de vuelta el client ID, el tenant ID y un client secret.

Portal: <https://entra.microsoft.com/>

1. **Entra ID → App registrations → New registration**.
2. Tipo de cuentas: solo cuentas de este directorio (single tenant).
3. En **Authentication**, añadir la plataforma **Web** (no SPA) y registrar el callback del backend:
   `http://localhost:3000/api/v1/auth/microsoft/callback` (y la URL HTTPS desplegada).
4. En **Overview**, copiar `Application (client) ID` y `Directory (tenant) ID`.
5. En **Certificates & secrets**, crear un client secret y copiar su **Value**, no su identificador. En producción, valorar certificado y gestor de secretos.
6. **API permissions**: para login básico no hacen falta permisos de Graph como `User.Read` ni permisos de aplicación.
7. Mantener separados los entornos y sus credenciales cuando sea posible.

La URI de redirección debe coincidir exactamente con la registrada (esquema, host, puerto y ruta). No habilitar implicit grant. IT puede exigir asignación de usuarios a la app: es una buena forma de limitar quién llega al callback, pero no sustituye la comprobación de rol en la BD. Single tenant no excluye automáticamente a invitados del directorio.

### Authority

Base: `https://login.microsoftonline.com/<tenant-id>` (tenant de EDEM). No cambiar a `common` u `organizations` para resolver un error de acceso: implicaría revisar el registro, la validación del emisor y la política de tenants.

## 4. Estructura en este repo

Se conserva la organización por capas y `backend/src/auth/`. Árbol parcial; los nombres de lo creado en 3.A son orientativos (usar los reales).

```text
paqueteria_edem/
├── prisma/
│   ├── schema.prisma                   # MODIFICAR: identidad Microsoft
│   ├── migrations/                     # NUEVA migración no destructiva
│   └── seed-manuals.ts                 # MANTENER
├── backend/src/
│   ├── config.ts                       # MODIFICAR: variables MICROSOFT_*
│   ├── db.ts                           # MANTENER
│   ├── app.ts                          # MODIFICAR solo montaje de sesión / trust proxy
│   ├── auth/
│   │   ├── auth-provider.ts            # MANTENER
│   │   ├── index.ts                    # MANTENER: requireAuth usa siempre el proveedor JWT
│   │   └── microsoft.provider.ts       # ELIMINAR (Microsoft no autentica peticiones)
│   ├── integrations/microsoft/
│   │   ├── msal.client.ts              # NUEVO: cliente confidencial
│   │   └── identity.ts                 # NUEVO: verificación ID token/claims
│   ├── services/
│   │   ├── auth.service.ts             # MODIFICAR: getConfig con el modo microsoft
│   │   ├── <servicio JWT de 3.A>       # REUTILIZAR: emisión del JWT
│   │   └── microsoft.service.ts        # NUEVO: OAuth y resolución del usuario
│   ├── repositories/
│   │   └── users.repository.ts         # MODIFICAR: buscar/vincular por (tid, oid)
│   ├── controllers/
│   │   └── microsoft.controller.ts     # NUEVO
│   ├── middlewares/
│   │   ├── require-auth.ts             # MANTENER
│   │   ├── require-role.ts             # MANTENER
│   │   └── microsoft-session.ts        # NUEVO
│   ├── schemas/
│   │   └── microsoft.schema.ts         # NUEVO: query del callback y claims
│   ├── routes/
│   │   └── auth.routes.ts              # MODIFICAR: rutas Microsoft según AUTH_MODE
│   └── errors/app-error.ts             # REUTILIZAR
├── static/                             # MODIFICAR: botón y página de finalización
├── .env.example                        # MODIFICAR (sin secretos)
└── package.json                        # MODIFICAR
```

### Responsabilidades

| Archivo | Responsabilidad |
| --- | --- |
| `config.ts` | Validar credenciales, tenant, URLs y secretos con Zod cuando `AUTH_MODE=microsoft`. |
| `integrations/microsoft/msal.client.ts` | Crear `ConfidentialClientApplication`, fijar authority y scopes. |
| `integrations/microsoft/identity.ts` | Validar el ID token y convertir sus claims en una identidad de Microsoft confiable. |
| `services/microsoft.service.ts` | Preparar el flujo, canjear el código y resolver el usuario local. No controla HTTP. |
| `repositories/users.repository.ts` | Consultas Prisma por `(tid, oid)` y vinculación. |
| `controllers/microsoft.controller.ts` | Redirecciones, callback, sesión temporal y entrega del JWT. |
| `middlewares/microsoft-session.ts` | Correlación temporal y segura con el navegador durante el flujo. |
| Servicio JWT de 3.A | Emitir el mismo JWT que el login local, sin duplicar la firma. |
| `schemas/microsoft.schema.ts` | Validar callback y claims con Zod; no sustituye la comprobación criptográfica. |
| `routes/auth.routes.ts` | Montar las rutas Microsoft solo con `AUTH_MODE=microsoft`. |

## 5. Variables de entorno y configuración

Añadir a `.env.example` (sustituyen a `MS_TENANT_ID` y `MS_CLIENT_ID` que hoy existen en `config.ts`):

```dotenv
AUTH_MODE=microsoft
MICROSOFT_CLIENT_ID=
MICROSOFT_TENANT_ID=
MICROSOFT_CLIENT_SECRET=
MICROSOFT_REDIRECT_URI=http://localhost:3000/api/v1/auth/microsoft/callback
MICROSOFT_FRONTEND_COMPLETE_URL=http://localhost:3000/<página de finalización>
MICROSOFT_FRONTEND_ERROR_URL=http://localhost:3000/<página de login>
MICROSOFT_SESSION_SECRET=
```

Las dos URLs de frontend apuntan a páginas de `static/` (las que defina el front) y son destinos internos fijos, no URLs proporcionadas por el usuario. La URL de callback es la que se registra en Entra.

En `backend/src/config.ts`, ampliar el `envSchema` existente, sin crear otro lector de `.env`:

- Con `AUTH_MODE=microsoft`: exigir IDs UUID, secreto no vacío, URLs válidas y `MICROSOFT_SESSION_SECRET` aleatorio de al menos 32 caracteres. Exigir HTTPS en producción.
- Con `AUTH_MODE=local`: permitir que falten las variables Microsoft; no construir el cliente ni montar las rutas Microsoft. El arranque, el seed y los tests del login local siguen funcionando.
- Mantener `JWT_SECRET`, `DATABASE_URL` y `NODE_ENV` con su validación actual.
- No reutilizar `JWT_SECRET` como secreto de sesión OAuth. No subir secretos, tokens ni credenciales.

## 6. Configurar MSAL Node

Archivo: `backend/src/integrations/microsoft/msal.client.ts`.

```ts
import { ConfidentialClientApplication } from '@azure/msal-node';
import { config } from '../../config.js';

export const microsoftScopes = ['openid', 'profile', 'email'];

export function createMicrosoftClient() {
  return new ConfidentialClientApplication({
    auth: {
      clientId: config.MICROSOFT_CLIENT_ID!,
      authority: `https://login.microsoftonline.com/${config.MICROSOFT_TENANT_ID}`,
      clientSecret: config.MICROSOFT_CLIENT_SECRET!,
    },
  });
}
```

Los `!` solo expresan la precondición a TypeScript; idealmente tipar una configuración Microsoft ya validada para evitarlos. No persistir la caché de tokens si no se usa Graph y nunca compartirla entre usuarios.

## 7. Endpoints y contrato HTTP

Dentro del `authRouter` existente:

| Método | Ruta completa | Con `AUTH_MODE=local` | Con `AUTH_MODE=microsoft` |
| --- | --- | --- | --- |
| GET | `/api/v1/auth/config` | `{ mode: "local" }` | `{ mode: "microsoft" }` (sin client id: el front no lo necesita) |
| POST | `/api/v1/auth/login` | Montada | No se monta (404) |
| GET | `/api/v1/auth/me` | Montada | Montada |
| GET | `/api/v1/auth/microsoft` | No se monta | Inicia el flujo |
| GET | `/api/v1/auth/microsoft/callback` | No se monta | Recibe `code` y `state` |
| POST | `/api/v1/auth/microsoft/exchange` | No se monta | Entrega el JWT propio una sola vez |

No hay `/auth/register`. `exchange` es la entrega segura del JWT al frontend, no un segundo canje OAuth. Aplicar el middleware de sesión temporal solo a las rutas Microsoft. No aplicar `requireAuth` a login, callback ni exchange.

## 8. Flujo completo de Microsoft + JWT propio

```mermaid
sequenceDiagram
    participant F as Navegador / frontend
    participant B as Express (Paquetería EDEM)
    participant M as Microsoft Entra ID
    participant D as Prisma / PostgreSQL
    F->>B: GET /api/v1/auth/microsoft
    B->>B: state, nonce, PKCE; guardar transacción
    B-->>F: 302 hacia Microsoft
    F->>M: Login Microsoft / MFA
    M-->>F: 302 al callback con code y state
    F->>B: GET /api/v1/auth/microsoft/callback
    B->>B: Validar y consumir transacción
    B->>M: acquireTokenByCode + codeVerifier
    M-->>B: ID token y resultado MSAL
    B->>B: Validar ID token, tenant, nonce
    B->>D: Buscar usuario por (tid, oid), activo y con rol reception/admin
    D-->>B: Usuario interno autorizado
    B->>B: Regenerar sesión temporal; guardar entrega pendiente
    B-->>F: 303 a la página de finalización, sin JWT en URL
    F->>B: POST /api/v1/auth/microsoft/exchange
    B->>B: Consumir entrega; emitir JWT propio
    B-->>F: JSON { token }
    F->>B: API con Authorization Bearer JWT propio
```

### 8.1 Inicio — `GET /microsoft`

En `microsoft.service.ts`, preparar valores nuevos para cada login:

```ts
import { randomBytes } from 'node:crypto';
import { CryptoProvider } from '@azure/msal-node';

const state = randomBytes(32).toString('base64url');
const nonce = randomBytes(32).toString('base64url');
const { verifier, challenge } = await new CryptoProvider().generatePkceCodes();

const url = await client.getAuthCodeUrl({
  scopes: microsoftScopes,
  redirectUri: config.MICROSOFT_REDIRECT_URI!,
  responseMode: 'query',
  state,
  nonce,
  codeChallenge: challenge,
  codeChallengeMethod: 'S256',
});
```

El controlador guarda `state`, `nonce`, `verifier` y caducidad (p. ej., 10 minutos) en la sesión del servidor antes de redirigir. No poner el verifier en el navegador, en `state` ni en la URL. Un único flujo activo por navegador: iniciar otro invalida el anterior.

### 8.2 Callback — `GET /microsoft/callback`

1. Validar `req.query` con Zod y manejar la alternativa `error` devuelta por Entra.
2. Verificar que la transacción pertenece al navegador, que `state` coincide y que no ha caducado (también en callbacks de error).
3. Consumir la transacción de forma atómica y de un solo uso antes de canjear el código.
4. Canjear el `code` con el mismo redirect URI y verifier:

```ts
const result = await client.acquireTokenByCode({
  code,
  scopes: microsoftScopes,
  redirectUri: config.MICROSOFT_REDIRECT_URI!,
  codeVerifier: transaction.verifier,
});
```

5. Requerir el ID token y validarlo según la sección 9.
6. Resolver el usuario interno según la sección 10. El rol sale de PostgreSQL, nunca del navegador ni de un claim de Microsoft.
7. Regenerar el identificador de sesión, guardar una entrega pendiente de vida corta y redirigir a `MICROSOFT_FRONTEND_COMPLETE_URL`.

Los errores no deben mostrar respuestas crudas de Microsoft, códigos ni tokens: redirigir a `MICROSOFT_FRONTEND_ERROR_URL` con un motivo genérico.

### 8.3 Estado temporal y entrega del JWT

El JWT viaja en `Authorization: Bearer`. Una redirección no puede entregar un JSON al frontend, así que, para no poner tokens en URLs ni cambiar `requireAuth`:

- `express-session` con cookie temporal `HttpOnly`, `SameSite=Lax`, `Secure` en producción, sin `Domain` y con `Path` que cubra las rutas Microsoft. `saveUninitialized: false`, `resave: false` y store con TTL.
- Guardar solo la transacción OAuth y, después, una entrega pendiente con `userId`, caducidad corta (p. ej., 60 segundos) y marca de consumo. Nunca tokens de Microsoft.
- `MemoryStore` solo en desarrollo. En producción, un store compartido (PostgreSQL o Redis) con consumo atómico (transacción o compare-and-delete).
- `exchange`: validar `Origin`, consumir la entrega de forma atómica, reconsultar usuario y rol, emitir el JWT, limpiar la sesión y responder `{ token }` con `Cache-Control: no-store`.
- El frontend guarda el token con el mismo mecanismo que el login local (`api.js`). Preferir memoria o `sessionStorage` frente a `localStorage`.

Como Express sirve `static/`, front y back comparten origen y no hace falta CORS para este flujo. Si se despliega detrás de un proxy que termina TLS, configurar `trust proxy` para que las cookies `Secure` funcionen.

## 9. Validación de identidad Microsoft

En `integrations/microsoft/identity.ts`, validar el ID token con una implementación OIDC/JWT adecuada (`jose`). No hacer `jwt.decode()` y confiar en el resultado.

Metadatos del tenant fijo:

```text
https://login.microsoftonline.com/<tenant-id>/v2.0/.well-known/openid-configuration
```

Obtener y cachear las claves de `jwks_uri` con soporte de rotación. Verificar firma y algoritmo (RS256), `iss` esperado, `aud` igual al client ID, expiración, `nbf` si existe, `nonce` y `tid` igual al tenant configurado.

Después, validar con Zod los campos que se usan:

| Claim | Uso |
| --- | --- |
| `oid` | Identificador del usuario en Microsoft. Obligatorio. |
| `tid` | Tenant. Obligatorio y debe ser el de EDEM. |
| `sub` | Identificador OIDC propio del cliente; no usar como `sub` del JWT interno. |
| `name` | Nombre descriptivo, opcional y mutable. |
| `email`, `preferred_username` | Opcionales y mutables. Solo se usan en la vinculación inicial (sección 10.3). |
| `roles`, `groups` | No conceden roles en la app. |

Identidad estable: **par (`tid`, `oid`)**, no el email. No recibir ID tokens arbitrarios desde el frontend.

## 10. Cambios en Prisma y resolución de usuarios

### 10.1 Modelo

En `prisma/schema.prisma`, añadir al modelo `User` existente (sin tocar el resto):

```prisma
// Dentro del model User existente:
microsoftId       String? @map("microsoft_id")        // oid
microsoftTenantId String? @map("microsoft_tenant_id") // tid

@@unique([microsoftTenantId, microsoftId])
```

- Ambos campos van en pareja: los dos nulos (no vinculado) o los dos presentes. Se puede reforzar con un CHECK en la migración SQL.
- `passwordHash` sigue siendo obligatorio: los usuarios que solo entran con Microsoft tienen `"!"`, que no es un hash válido y nunca permite login con contraseña.
- Conservar el id numérico, el email único y las relaciones.

```bash
npx prisma migrate dev --config prisma7.config.ts --name add_microsoft_identity
npx prisma generate --config prisma7.config.ts
```

Revisar el SQL generado. No ejecutar `prisma migrate reset`. En producción, `prisma migrate deploy`.

### 10.2 Búsqueda

```ts
const user = await prisma.user.findUnique({
  where: {
    microsoftTenantId_microsoftId: {
      microsoftTenantId: identity.tid,
      microsoftId: identity.oid,
    },
  },
  select: { id: true, email: true, firstName: true, lastName: true, type: true, isAdmin: true, active: true },
});
```

El rol se calcula con la misma función que usa el login local (`roleOf`, a partir de `isAdmin` y `type`).

### 10.3 Sin registro: vinculación con usuarios existentes (decisión pendiente)

Reglas fijas:
- **Nunca se crea un usuario** desde el login de Microsoft.
- Solo entran usuarios que existen en `users`, están activos y tienen rol `reception` o `admin`. El resto recibe 403. Tener cuenta EDEM no basta.
- Nunca se asigna `admin` ni `reception` por email, dominio, grupo o claim de Microsoft.

Falta decidir cómo se guarda el `(tid, oid)` la primera vez. Opciones:

1. **Vinculación en el primer login (propuesta):** si no existe el par `(tid, oid)`, el tenant es el de EDEM y el email del token (`email` o `preferred_username`, en minúsculas) coincide con un usuario de personal activo **sin vincular**, se guarda el par en una transacción. Desde entonces se identifica solo por `(tid, oid)`. En general se desaconseja vincular por email, pero aquí el riesgo es bajo: un solo tenant controlado por la organización y usuarios dados de alta de antemano. Si el usuario ya está vinculado a otro `oid`, rechazar.
2. **Vinculación manual:** un admin guarda el `oid` de cada persona. Más estricto, pero poco práctico.

Además, depende de que el rol sea explícito: hoy cualquier usuario `type = staff` cuenta como recepción (punto 7 de la sección 6 del plan).

## 11. Reutilización del JWT

### 11.1 Emisión única

El bloque 3.A deja la firma del JWT en un único servicio. El flujo Microsoft lo reutiliza sin cambios:

```ts
import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import type { UserRole } from '../auth/auth-provider.js';

const ACCESS_TOKEN_TTL = '15m';

export function generateToken(user: { id: number; role: UserRole }) {
  return jwt.sign({ sub: String(user.id), role: user.role }, config.JWT_SECRET, {
    algorithm: 'HS256',
    expiresIn: ACCESS_TOKEN_TTL,
  });
}
```

No duplicar `jwt.sign` ni usar el `oid` de Microsoft como `sub`.

### 11.2 Login con contraseña

Con `AUTH_MODE=microsoft`, `POST /auth/login` no se monta. Si en algún entorno conviven ambos, el login local debe seguir tratando `"!"` como "sin contraseña" (se verifica contra `DUMMY_HASH` y se responde 401 genérico).

### 11.3 Componentes que no deben cambiar

- `require-auth.ts`, el proveedor JWT, `require-role.ts` y `AuthPayload`.
- Rutas y servicios de paquetes, ubicaciones, usuarios y notificaciones.
- Contrato `{ token }`, ids internos, algoritmo y expiración.

El JWT de 15 minutos es autónomo: cerrar sesión o revocar el acceso en Microsoft no invalida un JWT ya emitido. No introducir refresh tokens sin definir su ciclo de vida.

## 12. Frontend

Con `GET /auth/config` = `{ mode: "microsoft" }`, la pantalla de login muestra un enlace en lugar del formulario (navegación normal, no `fetch`):

```html
<a href="/api/v1/auth/microsoft">Entrar con Microsoft</a>
```

La página de finalización hace `POST /api/v1/auth/microsoft/exchange` (con la cookie, mismo origen), guarda `{ token }` con el mismo mecanismo que el login local y continúa a la app. Ante error o entrega caducada, vuelve al login. No hace falta MSAL Browser ni ninguna variable de Microsoft en el front.

## 13. Logout, caché y Microsoft Graph

- Cerrar sesión en la app: borrar el JWT del cliente. Un JWT copiado sigue siendo válido hasta que caduca.
- El logout de Microsoft es opcional y distinto (`end_session_endpoint` con `post_logout_redirect_uri` registrado). Valorar el efecto sobre el SSO del navegador.
- No persistir access ni refresh tokens de Microsoft; desechar el resultado de MSAL tras resolver la identidad.
- Si algún día se usa Graph: scopes delegados mínimos y caché MSAL por cuenta. Nunca enviar el JWT de la app a Graph ni un token de Graph a la API.

## 14. Seguridad y pruebas de aceptación

### Seguridad obligatoria

- [ ] Callback exacto en Entra, tenant de EDEM y HTTPS en producción.
- [ ] `state`, nonce, PKCE S256, caducidad y consumo único vinculados al navegador.
- [ ] Validación criptográfica y de claims del ID token.
- [ ] Usuario identificado por `(tid, oid)`; sin altas automáticas; vinculación inicial según la política aprobada.
- [ ] Rol obtenido de la BD, nunca del frontend ni de claims.
- [ ] JWT entregado sin URL; cookies temporales seguras, comprobación de `Origin`, store con TTL y consumo atómico.
- [ ] No registrar la query del callback, códigos, cookies, secretos ni tokens.
- [ ] Rate limit también en las rutas Microsoft; no revelar errores internos.
- [ ] Secretos separados por entorno; no subir `.env`.

### Pruebas

| Caso | Resultado esperado |
| --- | --- |
| `AUTH_MODE=local` | Login local, seed y tests funcionan sin variables Microsoft; rutas Microsoft no montadas. |
| `AUTH_MODE=microsoft` | `POST /auth/login` no existe; `/auth/config` devuelve `microsoft`. |
| Usuario vinculado, activo, de recepción | JWT propio con id y rol de la BD; accede a las rutas de recepción. |
| Usuario de EDEM que no existe en `users` | 403, sin JWT. No se crea ningún usuario. |
| Usuario existente pero inactivo o destinatario | 403, sin JWT. |
| Email coincidente con un usuario ya vinculado a otro `oid` | Rechazo; no se vincula ni se entrega JWT ajeno. |
| Tenant incorrecto, firma/aud/iss inválidos, token expirado o nonce incorrecto | Rechazo sin emisión de JWT. |
| Callback cancelado, state incorrecto, transacción expirada o verifier incorrecto | Fallo controlado. |
| Repetición o carrera de callback / exchange | Como máximo un consumo válido. |
| Exchange desde otro navegador u origen | Rechazo. |
| Access token de Microsoft presentado a `requireAuth` | 401. |
| Cambio de rol en la BD y nuevo login | El JWT lleva el rol actual. |

Usar el runner de tests del repo (el que se configure en 2.B), simulando el cliente MSAL y el verificador de identidad en sus límites. Antes de producción, probar un login real con el tenant de EDEM: los mocks no demuestran que Entra esté bien configurado.

## 15. Orden de implementación recomendado

1. Revisar el código real de 3.A (proveedor JWT, servicio de emisión, `roleOf`) y confirmar tenant y política de vinculación.
2. Conseguir de IT el registro en Entra y las credenciales de desarrollo.
3. Instalar MSAL Node y ampliar `config.ts` y `.env.example`.
4. Migración de Prisma (`microsoft_id`, `microsoft_tenant_id`).
5. Cliente MSAL, validación de identidad y resolución del usuario.
6. Sesión temporal, controlador, rutas Microsoft y entrega del JWT; eliminar `microsoft.provider.ts`.
7. Enlace "Entrar con Microsoft" y página de finalización en `static/`.
8. Probar errores, concurrencia, seguridad y roles; login real con Entra.

### Instrucciones para un agente de programación

Usar este documento como especificación, no como permiso para reorganizar el backend. Inspeccionar primero `prisma/schema.prisma`, `backend/src/config.ts`, `backend/src/auth/`, `backend/src/services/auth.service.ts`, `backend/src/routes/auth.routes.ts`, `backend/src/middlewares/require-auth.ts` y `backend/src/app.ts`. Reutilizar el código existente, aplicar cambios mínimos, no duplicar sistemas y no tocar lógica de negocio ajena. Imports ESM con extensión `.js`. No resetear la BD. Si el código real difiere de esta guía, adaptar los fragmentos y documentar las diferencias. Los fragmentos no se han compilado ni probado en el repositorio.

## 16. Documentación oficial y referencia de arquitectura

- [AcademIA — Sesión 4: autenticación y autorización](https://edem.emiliocarrion.com/s4/)
- [Microsoft Learn — Login con Node.js y Express usando MSAL](https://learn.microsoft.com/es-es/entra/identity-platform/tutorial-v2-nodejs-webapp-msal)
- [Microsoft Learn — Inicio y cierre de sesión en Node/Express](https://learn.microsoft.com/en-us/entra/identity-platform/tutorial-web-app-node-sign-in-sign-out)
- [Microsoft Learn — Adquisición de tokens en MSAL Node](https://learn.microsoft.com/en-us/entra/msal/javascript/node/acquire-token-requests)
- [Microsoft Learn — Authorization Code Flow y PKCE](https://learn.microsoft.com/en-us/entra/identity-platform/v2-oauth2-auth-code-flow)
- [Microsoft Learn — OpenID Connect](https://learn.microsoft.com/en-us/entra/identity-platform/v2-protocols-oidc)
- [Microsoft Learn — Validación de ID tokens](https://learn.microsoft.com/en-us/entra/identity-platform/id-tokens)
- [Microsoft Learn — Claims de ID tokens](https://learn.microsoft.com/en-us/entra/identity-platform/id-token-claims-reference)
- [Microsoft Learn — Validación de claims y aislamiento de tenants](https://learn.microsoft.com/en-us/entra/identity-platform/claims-validation)

---

**Principio final:** Microsoft autentica la identidad externa; la app conserva el usuario interno, el JWT y la autorización. La integración amplía la arquitectura existente, no la sustituye.
