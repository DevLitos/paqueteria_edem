# Paquetería EDEM — Funcionamiento y reparto

Repo de trabajo: `DevLitos/paqueteria_edem`. Back con la misma arquitectura que `academia-api`
(Express 5 + Prisma 7 + zod, capas routes → controllers → services → repositories).
Front estático (HTML + JS + CSS) que consume `/api/v1`.

**Idioma:** el código, las rutas de la API y los nombres de la BD van en inglés; la documentación, en español.

**Acceso:** la app la usa **solo recepción**. Hay un único rol: el usuario existe, está activo y es de recepción (`is_reception`); si no, **acceso denegado (403)**. Los destinatarios nunca inician sesión.

**Login:** email y contraseña (Argon2id) y JWT propio. **No hay registro**: los usuarios de recepción se dan de alta con el seed o con un script local (sección 5, bloque 3.A). **Microsoft queda como línea futura** (sección 7): no se implementa en este proyecto, pero el diseño lo deja listo para enchufarlo sin tocar el resto de la app (ver `MSAL-auth-integration.md`).

Estructura del repo:

```
paqueteria_edem/
├─ backend/src/          (Express: routes, controllers, services, repositories, auth, middlewares)
├─ prisma/               (schema.prisma, migraciones, seed y script para crear usuarios)
├─ static/               (front estático, servido desde Express con express.static)
├─ sql/                  (solo referencia; la fuente de verdad es schema.prisma)
└─ docker-compose.yml    (PostgreSQL local)
```

---

## 1. Arquitectura

```mermaid
flowchart LR
    F["Front estático<br/>HTML + JS + CSS"] -->|"fetch /api/v1 + Bearer JWT"| MW
    subgraph API["Backend Node + Express 5 + Prisma 7"]
        MW["Middlewares<br/>helmet, cors, rate-limit, requireAuth (solo recepción), validate zod"] --> RT[Routes] --> C[Controllers] --> S[Services] --> RP["Repositories - Prisma"]
        S --> PC["Códigos de recogida<br/>7 dígitos aleatorios, HMAC, caducidad"]
        S --> N["Notificaciones<br/>email"]
    end
    RP --> DB[("PostgreSQL<br/>users, packages, locations,<br/>pickup_codes, email_notifications")]
    N -->|"Resend"| M[Email]
    M --> U["Destinatario"]
```

## 2. Flujo completo: de la llegada del paquete a la entrega

```mermaid
sequenceDiagram
    autonumber
    actor Rep as Recepción
    participant F as Front
    participant API as API Express
    participant DB as PostgreSQL
    participant Mail as Resend
    actor Dest as Destinatario

    Note over Rep: Llega el repartidor con un paquete
    Rep->>F: Inicia sesión con email y contraseña al empezar el turno
    F->>API: POST /auth/login
    API-->>F: { token } (JWT propio, JWT_TTL_MINUTES, 15 por defecto) · 403 si no es de recepción

    Rep->>F: Formulario: destinatario, remitente, ubicación
    F->>API: POST /packages
    API->>DB: Transacción: paquete + código de recogida (guardado como HMAC)
    API-->>F: 201 con el id del paquete (ej. 1)
    F-->>Rep: Muestra P-1 en grande (el prefijo lo pone el front)
    Rep->>Rep: Escribe P-1 a mano en el paquete y lo guarda en su ubicación

    API-)Mail: Tras el commit, de forma asíncrona: email con el código de recogida de 7 dígitos
    API->>DB: email_notification (sent o failed)
    Mail-->>Dest: Tienes un paquete en recepción. Código de recogida: 4829137

    Dest->>Rep: Se presenta y dice el código 4829137
    Rep->>F: Teclea el código
    F->>API: POST /packages/verify-code { code }
    API->>DB: Busca el código por su HMAC y comprueba caducidad y uso único (no cambia nada)
    API-->>F: Id del paquete + nombre del destinatario + ubicación
    F-->>Rep: Paquete P-1 · Lucía Martín · Estantería A2
    Rep->>Rep: Comprueba el nombre y coge el paquete
    Rep->>F: Pulsa "Confirmar entrega"
    F->>API: POST /packages/deliver { code }
    API->>DB: Transacción: código usado + status delivered, personal_delivered_by, delivered_at
    API-->>F: 200 con el paquete entregado
    Rep->>Dest: Entrega el paquete
```

Reglas clave:
- **Solo entra recepción.** `requireAuth` exige un usuario que exista, esté activo y tenga `is_reception`; si no, 403. No hay más roles ni `requireRole`.
- **El id del paquete es el autoincremental normal.** El prefijo `P-` es **solo del front** (el paquete 1 se muestra como `P-1`): no se guarda en ninguna columna y la API no lo devuelve. Si se busca `P-12`, el front quita el prefijo y envía `12`.
- **No hay QR ni etiqueta impresa.** Recepción escribe `P-<id>` a mano en el paquete. El email lleva solo el código de recogida. Imprimir etiquetas queda como línea futura (sección 7).
- **El código de recogida es un número aleatorio de 7 dígitos, distinto del id.** Es lo único que va en el email y lo único que el destinatario dice en recepción. Si fuera el propio id, cualquiera que vea el número escrito en el paquete podría recogerlo. Se trata siempre como texto (`0012345` es válido).
- **La entrega tiene 2 pasos.** `verify-code` solo consulta: muestra `P-<id>`, el nombre del destinatario y la ubicación. `deliver` marca el paquete como entregado. Así recepción comprueba el nombre antes de entregar y un código mal tecleado no entrega nada.
- Si el email falla, el paquete **ya está registrado**. Se guarda la notificación como `failed` y recepción tiene un botón "reenviar".
- **No hay tabla de eventos ni "deshacer entrega".** El ciclo de vida es `stored → delivered` y cada paso ocurre una sola vez, así que se guarda en el propio paquete: quién lo recibió y cuándo (`personal_receptor_id`, `received_at`) y quién lo entregó y cuándo (`personal_delivered_by`, `delivered_at`). Ese usuario sale de `req.user`. Los avisos quedan en `email_notifications`.

---

## 3. Base de datos: estado y cambios pendientes

Fuente de verdad: `prisma/schema.prisma` y sus migraciones. `sql/create_tables.sql` queda como documentación.

La migración `init` (bloque 1.B) replica el SQL. Estado actual en el código:
- **Un solo rol, explícito:** la columna `is_reception` decide quién entra (migración `single_reception_role`, que sustituye a `is_admin`). Ya no se deduce de `type`.
- **Usuarios sin contraseña:** el seed guarda `"!"` en `password_hash`. No es un hash válido, así que esos usuarios no pueden iniciar sesión. Los destinatarios nunca tienen contraseña.

Cambios (cada uno lo hace, con su migración, el bloque que lo necesita):

| Cambio | Por qué | Bloque |
|---|---|---|
| *(ninguna columna para el `P-`)* | El `P-` lo pone el front. | — |
| ~~Tabla `package_events`~~ → **eliminada** (migración `drop_package_events`) | Sin deshacer ni correcciones de estado, duplicaba lo que ya guardan las columnas de `packages`. Si más adelante hace falta historial, se vuelve a añadir. | — |
| ~~`packages.tracking_code`~~ → **eliminada** (migración `drop_package_tracking_code`) | El nº de seguimiento del transportista no se usa en el flujo. | — |
| ~~`is_admin`~~ → **`users.is_reception`** (boolean, `false` por defecto; migración `single_reception_role`, hecha) | Único rol de la app, explícito. No vale deducirlo de `type = staff` (el seed tiene un destinatario `staff`, Pablo Vidal) ni de tener contraseña. `type` se queda: describe al destinatario. La migración pasa a `is_reception` a quien era admin (el usuario de demo). | — |
| Contraseñas reales (Argon2id) para el personal de recepción en el seed | Login local sin mocks. | 3.A |
| Índice único de email sin distinguir mayúsculas (`lower(email)`) | El SQL lo tenía así, pero la migración `init` lo creó sobre `email` tal cual. El repositorio ya busca sin distinguir mayúsculas, así que hoy podrían existir `Ana@…` y `ana@…` a la vez. | 3.A |
| Tabla `pickup_codes` (id, package_id, code_hash, expires_at, used_at) + índice único sobre `code_hash` para los no usados | Número aleatorio de 7 dígitos y un solo uso. Se guarda un HMAC (determinista), no el número, para poder buscarlo por él. | 3.B |
| Ampliar `email_notifications` (`sent_at`, `error`) | Registro de avisos y fallos. | 3.B |
| `location_id ON DELETE SET NULL` → `RESTRICT` | Si se borra una ubicación con paquetes guardados, se perdería dónde están. | Cuando se toque `packages` |
| *(futuro)* `microsoft_id` (oid) + `microsoft_tenant_id` (tid), únicos en pareja | Vincular la cuenta de Microsoft con el usuario existente. | Sección 7 |

## 4. API (`/api/v1`)

Todas las rutas que no son públicas exigen login de **recepción** (403 si el usuario no es de recepción o está inactivo).

| Método | Ruta | Quién | Para qué |
|---|---|---|---|
| POST | `/auth/login` | público | Email + contraseña → `{ token }`. 401 genérico si las credenciales no son válidas; 403 si son válidas pero no es de recepción. **Desde el sprint 3.** |
| GET | `/auth/me` | recepción | Usuario actual: `{ user: { sub, email, name } }` |
| GET | `/auth/config` | público | Modo de auth (`local`; `microsoft` en el futuro), para que el front sepa qué pantalla de entrada mostrar |
| POST | `/packages` | recepción | Recibir paquete, generar el código de recogida y enviar email |
| GET | `/packages?status=&owner=&search=&page=&sort=` | recepción | Listado con filtros y paginación (`search` recibe el id numérico) |
| GET | `/packages/:id` | recepción | Detalle (quién lo recibió y entregó, y cuándo) |
| POST | `/packages/verify-code` | recepción | `{ code }` → id, nombre del destinatario y ubicación. **No cambia nada.** Rate limit propio |
| POST | `/packages/deliver` | recepción | `{ code }` → marca el paquete como entregado y el código como usado. Rate limit propio |
| POST | `/packages/:id/resend-notification` | recepción | Reenviar email con código nuevo (invalida el anterior) |
| PATCH | `/packages/:id` | recepción | Corregir la ubicación (el estado no se cambia: no hay "deshacer entrega") |
| GET | `/locations` | recepción | Ubicaciones |
| GET / POST | `/users` | recepción | Buscar destinatario / crear un destinatario |
| POST | `/users/import` | recepción | `{ users: [...] }` (máx. 500 por petición; el front parte el CSV en trozos de 500) → crea todos en lotes en una transacción y se salta los emails que ya existen. Responde `{ created, skipped }` |

No hay `DELETE` ni `/auth/register`. Las respuestas usan siempre el `id` normal. `POST /users` solo crea destinatarios (`is_reception` siempre `false`): el personal de recepción se da de alta con el seed o el script local.

---

## 5. Reparto por sprints

**10 días (4-13 dic), 5 sprints de 2 días.** Cada sprint tiene 3 bloques (A, B y C) que se hacen **en paralelo, uno por persona**. Los nombres se asignan al empezar cada sprint (por sorteo), y así todos acaban tocando back y front. **B** = back, **F** = front.

Reglas:
- Dentro de un sprint los tres bloques son independientes: se trabajan a la vez con el contrato de la API ya acordado, y el front usa datos falsos hasta que el back esté.
- Un bloque está hecho cuando está en `main` mediante PR y con los tests de lo que construye.
- Al final de cada sprint, 15 minutos de revisión: demo de lo hecho y asignación del siguiente.
- Para evitar conflictos en el front: una pantalla = un archivo HTML/JS. `api.js` y los estilos base se crean en el bloque 1.C y se tocan con PR pequeños.

### Sprint 1 · Base (4-5 dic)
**Meta:** app desplegada (aunque vacía), back con `AUTH_MODE=mock` y pantalla de login lista contra el contrato.
Al empezar, los tres juntos: **contrato de la API** (endpoints + JSON de ejemplo).

| Bloque | Tareas | Asignado a |
|---|---|---|
| **1.A** | **B** Esqueleto del back (estructura de `academia-api`, `docker-compose`, config con `AUTH_MODE`, error handler, rate limit) + **capa de auth con flag**: interfaz `AuthProvider`, proveedor `mock` (inyecta el usuario de demo), proveedor `microsoft` vacío (501), `requireAuth`, `requireRole`, `GET /auth/config`, `GET /auth/me` y `POST /auth/mock-login`. *(Actualizado al rol único: `requireRole`, `UserRole` y `roleOf` ya no existen; el proveedor `mock` exige `active` e `is_reception` y si no responde 403.)* | |
| **1.B** | **B+Infra** `schema.prisma` con los cambios de la sección 3, migración y seed (1 usuario de demo de recepción, 3-4 destinatarios **ficticios**, ubicaciones) + despliegue vacío en Render + Neon para tener la URL pública. *(El usuario de demo es el único con `is_reception`.)* | |
| **1.C** | **F** Esqueleto del front (layout, estilos base, `api.js`), mockups de las pantallas y **pantalla de login real**: formulario email + contraseña contra `POST /auth/login` → `{ token }`. `api.js` guarda el token en un único sitio y añade `Authorization: Bearer`; un 401 (sesión caducada) o un 403 (no es de recepción) devuelve al login con el aviso correspondiente; botón de cerrar sesión y pantallas protegidas | |

### Sprint 2 · Alta de paquete (6-7 dic)
**Meta:** recepción da de alta un paquete y obtiene su `P-<id>` para escribirlo en el paquete. Depende del sprint 1.

| Bloque | Tareas | Asignado a |
|---|---|---|
| **2.A** | **B** `POST /packages` (ubicación, guarda quién lo recibe, devuelve el `id` normal) y `GET /packages/:id` | |
| **2.B** | **B+F** `GET /users?search` y `GET /locations`, con el buscador de destinatario y el selector de ubicación + GitHub Actions (typecheck + tests) | |
| **2.C** | **F** Formulario de alta de paquete y **confirmación del alta**, que muestra `P-<id>` en grande y el nombre del destinatario para que recepción lo escriba a mano en el paquete (sin impresión ni QR). Todas las peticiones con el token | |

### Sprint 3 · Login real, aviso y entrega (8-9 dic)
**Meta:** login real sin mocks y solo para recepción, el destinatario recibe el email con el código y recepción entrega el paquete con él.

| Bloque | Tareas | Asignado a |
|---|---|---|
| **3.A** | **B** **Auth real** (el rol único ya está hecho: `is_reception`, sin `requireRole` ni `role` en `AuthPayload`): proveedor JWT para `requireAuth` (verifica el JWT propio HS256 de 15 min con solo `sub` = id; recarga el usuario de la BD y exige `active` e `is_reception`, si no 403, igual que hoy el `mock`); emisión del JWT en un único servicio, que reutilizaría Microsoft; `POST /auth/login` con Argon2id y `DUMMY_HASH` (401 genérico "credenciales inválidas"; `"!"` no es un hash válido, así que se sustituye por `DUMMY_HASH` antes de verificar; 403 si la contraseña es correcta pero no es de recepción). **Se eliminan** el proveedor `mock`, `POST /auth/mock-login` y `DEMO_USER_EMAIL`. `AUTH_MODE` pasa a `local \| microsoft` (por defecto `local`; `microsoft` sigue respondiendo 501) y solo decide qué rutas de login se montan; `requireAuth` usa siempre el proveedor JWT. Se añade `JWT_SECRET`. **Usuarios para probar en local:** el seed crea 1-2 usuarios de recepción ficticios con la contraseña de `SEED_RECEPTION_PASSWORD` (en `.env`, nunca en el repo) y `prisma/create-user.ts` da de alta un usuario de recepción pidiendo email, nombre y contraseña (Prisma Studio no sirve porque no genera el hash). Índice de email con `lower(email)`. Pendiente del esqueleto: helmet y cors (solo desarrollo). **Front:** conectar el login de 1.C al back real (el 403 ya está contemplado en el login y en `api.js`). **Hecho** (detalle en `s3A-s4A-implementation.md`): duración del JWT configurable con `JWT_TTL_MINUTES`, rate limit propio del login (`LOGIN_RATE_LIMIT_MAX`), `trust proxy` (`TRUST_PROXY`) y comprobaciones en `checks/s3a.ts` | Carlos |
| **3.B** | **B+F** `pickup_codes` (7 dígitos con `crypto.randomInt(0, 10_000_000)` rellenado con ceros, único entre los activos, HMAC con `PICKUP_CODE_SECRET`, caducidad, un solo uso, creado dentro del alta) + módulo de notificaciones con **Resend** (SDK oficial, `RESEND_API_KEY` y `EMAIL_FROM`, envío asíncrono tras el commit, `resend-notification`) + plantilla del email, que contiene solo el código | Mario |
| **3.C** | **B+F** `POST /packages/verify-code` (busca por código, comprueba caducidad y uso, **no cambia nada** y devuelve id + nombre del destinatario + ubicación) y `POST /packages/deliver` (repite las comprobaciones y, en una transacción, marca el código como usado con la condición `used_at IS NULL` y el paquete como `delivered` con `personal_delivered_by` y `delivered_at`; la condición evita una entrega doble por dos clics). Los dos con rate limit propio y estricto. Pantalla de entrega: teclear el código (7 dígitos, como texto), mostrar `P-<id>`, nombre y ubicación, y botón "Confirmar entrega" | David |

### Sprint 4 · Consulta y demo (10-11 dic)
**Meta:** MVP completo. **El 11 es el control online con demo.**

| Bloque | Tareas | Asignado a |
|---|---|---|
| **4.A** | **B+F** `GET /packages` con filtros, orden y paginación + pantalla de listado | Carlos |
| **4.B** | **B+F** Vista de detalle (`GET /packages/:id`: recibido y entregado, quién y cuándo) con el estado del aviso y botón "reenviar" | Mario |
| **4.C** | **B+F** `POST /users` (recepción; solo crea destinatarios) y pantalla de alta/importación de destinatarios + `PATCH /packages/:id` (corregir la ubicación) con su botón | David |

Los tres juntos, antes del control: probar el flujo completo (login → alta → email → verificar → entregar) y dejar datos de demo en el seed.

### Sprint 5 · Cierre (12-13 dic)
**Meta:** pulido, slides y ensayo. **El código se congela el 13.** Defensa el 14 a las 15:00. Microsoft **no** se implementa (sección 7).

| Bloque | Tareas | Asignado a |
|---|---|---|
| **5.A** | **B** Pulido y corrección de errores del back + tests que falten | |
| **5.B** | **Infra+test** Despliegue final (variables `JWT_SECRET`, `TRUST_PROXY=1`, `PICKUP_CODE_SECRET`, `RESEND_API_KEY`, `EMAIL_FROM`; seed con `SEED_RECEPTION_PASSWORD` y `NODE_ENV=production`) y prueba del flujo completo en el entorno desplegado | |
| **5.C** | **F** Pulido y corrección de errores del front + guion de la demo | |

Los tres juntos: slides (5-7 min) y ensayo. En las slides, Microsoft se presenta como línea futura y se explica por qué es fácil de añadir.

### Autenticación por fases

| Fase | Back | Front |
|---|---|---|
| Sprints 1-2 | `AUTH_MODE=mock` (ya hecho en 1.A): `requireAuth` inyecta el usuario de demo, que debe tener `is_reception` | Login real contra el contrato (responde 404 hasta 3.A) |
| Sprint 3 en adelante | `AUTH_MODE=local`: JWT propio + Argon2id, usuarios de recepción del seed o del script. Sin mocks | Login conectado al back real |
| Futuro (sección 7) | `AUTH_MODE=microsoft`: Microsoft verifica la identidad, el back emite el mismo JWT y `POST /auth/login` deja de montarse | Botón "Entrar con Microsoft" en lugar del formulario |

- Cambiar de fase **no toca servicios ni rutas de negocio**: todos leen solo `req.user`, que siempre tiene la forma `AuthPayload`, y la regla de acceso (activo + `is_reception`) vive en `requireAuth`.

**Ojo con la demo desplegada en los sprints 1-2:** con `AUTH_MODE=mock` **cualquiera con la URL puede operar la app**. Medidas:
- Usar solo **datos ficticios** en el seed, nunca alumnos o emprendedores reales.
- El rate limit del back se mantiene siempre.
- No compartir la URL fuera del equipo y el tutor.

---

## 6. Decisiones y puntos abiertos

Decisiones tomadas:
1. **Un solo rol: recepción.** Columna `is_reception` en lugar de `is_admin`. Quien no es de recepción recibe 403 y el front lo devuelve al login con el aviso "acceso denegado". **Ya aplicado en el código** (sección 3); el login real de 3.A sigue la misma regla.
2. **Entrega en 2 pasos.** `verify-code` consulta sin cambiar nada y `deliver` entrega. Sin "deshacer": el segundo paso ya evita entregas por un código mal tecleado.
3. **Al teclear el código se muestra la ubicación**, además de `P-<id>` y el nombre: recepción necesita saber en qué estantería está.
4. **Código de recogida de 7 dígitos.** `crypto.randomInt(0, 10_000_000)` (no `Math.random`, que es predecible), rellenado a 7 dígitos. Se valida y se maneja siempre como texto (zod `/^\d{7}$/`; en el front `inputmode="numeric"`, `maxlength="7"`, `pattern="\d{7}"`) para no perder los ceros a la izquierda. No se puede usar Argon2 porque hay que buscar por el código y su hash cambia en cada cálculo: se guarda un **HMAC con un secreto del servidor** (`PICKUP_CODE_SECRET`), que es determinista, se puede indexar y, si se filtra la BD, no revela los números.
5. **Email con Resend.** Sin dominio verificado, Resend solo envía a la dirección de la propia cuenta, y **de momento se trabaja así**: en la demo, los destinatarios que vayan a recibir el email tienen como dirección la de la cuenta de Resend. Para no subir esa dirección al repo, el seed la lee de una variable de entorno (por ejemplo `DEMO_RECIPIENT_EMAIL`). Para enviar a destinatarios reales hará falta verificar un dominio (de IT de EDEM o propio).
6. **Microsoft, línea futura.** No se implementa; ver sección 7.
7. **Servir el front desde Express** (`express.static`, ya hecho): un único servicio que desplegar, sin problemas de CORS en la demo. CORS solo hace falta en desarrollo.

Recomendaciones que siguen vigentes:
1. **El código identifica el paquete, así que hace falta rate limit.** Como el destinatario dice solo el número, no hay `:id` y no se pueden contar intentos fallidos por paquete. El código tiene que ser **único entre los activos** (si `randomInt` repite, se genera otro) y `verify-code` y `deliver` necesitan un **rate limit propio y estricto** (por ejemplo 10 por minuto por IP). Con 7 dígitos y 50 paquetes activos, una persona adivinando acierta una de cada 200.000 veces. Además los dos endpoints exigen login de recepción.
2. **Caducidad del código vs. paquetes que se quedan semanas:** si caduca a los 7 días, el botón "reenviar" genera un código nuevo e invalida el anterior. Sin esto un paquete podría quedar sin poder entregarse.
3. **Alcance:** mantener el MVP (login, alta, email, entrega por código, detalle, pendientes). Si el tiempo aprieta, se recorta pulido, no el flujo de paquetes.

Puntos abiertos:
1. **Persona de contacto (UPC):** la defensa pide una única persona que hable con el tutor y suba el material a Campus. Hay que nombrarla.

---

## 7. Líneas futuras

- **Login con Microsoft** (si el proyecto pasa a producción). Ya queda preparado:
  - La interfaz `AuthProvider` y `AUTH_MODE` como flag: con `AUTH_MODE=microsoft` no se monta `POST /auth/login` y `GET /auth/microsoft` responde 501. (`microsoft.provider.ts` se eliminó en 3.A: Microsoft no autentica peticiones, solo cambia cómo se obtiene el JWT.)
  - La emisión del JWT en un único servicio: Microsoft solo verifica la identidad y el back emite **el mismo JWT** que el login local.
  - La regla de acceso en `requireAuth` (existe, activo e `is_reception`), que no cambia.
  - La guía `MSAL-auth-integration.md`.

  Lo que faltaría: que IT de EDEM registre la app en Entra ID (client id, tenant id, client secret y la URI de callback del back); MSAL Node en el back (flujo de app web confidencial), callback y `exchange`; migración `microsoft_id` (oid) + `microsoft_tenant_id` (tid); decidir cómo se guarda el `(tid, oid)` la primera vez (`MSAL-auth-integration.md`, sección 10.3), con la regla "solo usuarios que ya existen, activos y con `is_reception`; el resto, 403"; y en el front, el botón "Entrar con Microsoft" y la página de finalización que llama a `exchange`.

  *Pendiente:* `MSAL-auth-integration.md` aún habla de roles reception/admin; hay que adaptarlo al rol único (secciones 1, 10, 11 y 14).
- **Etiquetas impresas:** de momento recepción escribe `P-<id>` a mano. Más adelante, etiqueta imprimible (`@page` según la impresora: de etiquetas tipo Brother QL / Zebra o normal), con `window.print()` y botón de reimprimir. QR opcional.
- **Dominio verificado en Resend** para enviar emails a destinatarios reales.
- Foto del paquete, recordatorios a los destinatarios y métricas.
