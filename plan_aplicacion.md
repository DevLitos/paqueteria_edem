# Paquetería EDEM — Funcionamiento y reparto

Repo de trabajo: `DevLitos/paqueteria_edem`. Back con la misma arquitectura que `academia-api`
(Express 5 + Prisma 7 + zod, capas routes → controllers → services → repositories).
Front estático (HTML + JS + CSS) que consume `/api/v1`.

**Idioma:** el código, las rutas de la API y los nombres de la BD van en inglés; la documentación, en español.

**Login:** login normal con email y contraseña (Argon2id) y JWT propio. **No hay registro**: la organización ya tiene dadas de alta a las personas que usarán la app (personal de recepción). Microsoft es una integración **opcional**, solo si el proyecto pasa a producción, y está diseñada para enchufarse sin tocar el resto de la app (ver sección 5 y `MSAL-auth-integration.md`).

Estructura del repo:

```
paqueteria_edem/
├─ backend/src/          (Express: routes, controllers, services, repositories, auth, middlewares)
├─ prisma/               (schema.prisma, migraciones y seed)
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
        MW["Middlewares<br/>helmet, cors, rate-limit, requireAuth, requireRole, validate zod"] --> RT[Routes] --> C[Controllers] --> S[Services] --> RP["Repositories - Prisma"]
        S --> PC["Códigos de recogida<br/>6 dígitos aleatorios, HMAC, caducidad"]
        S --> N["Notificaciones<br/>email"]
    end
    RP --> DB[("PostgreSQL<br/>users, packages, locations,<br/>pickup_codes, email_notifications")]
    N -->|"SMTP / Resend"| M[Email]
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
    participant Mail as Email
    actor Dest as Destinatario

    Note over Rep: Llega el repartidor con un paquete
    Rep->>F: Inicia sesión con email y contraseña al empezar el turno
    F->>API: POST /auth/login
    API-->>F: { token } (JWT propio, 15 min)

    Rep->>F: Formulario: destinatario, remitente, ubicación, nº seguimiento
    F->>API: POST /packages
    API->>DB: Transacción: paquete + código de recogida (guardado como HMAC)
    API-->>F: 201 con el id del paquete (ej. 1)
    F-->>Rep: Muestra P-1 en grande (el prefijo lo pone el front)
    Rep->>Rep: Escribe P-1 a mano en el paquete y lo guarda en su ubicación

    API-)Mail: Tras el commit, de forma asíncrona: email con el código de recogida de 6 dígitos
    API->>DB: email_notification (sent o failed)
    Mail-->>Dest: Tienes un paquete en recepción. Código de recogida: 482913

    Dest->>Rep: Se presenta y dice el código 482913
    Rep->>F: Teclea el código
    F->>API: POST /packages/verify-code con solo el código
    API->>DB: Busca el código por su HMAC y comprueba caducidad y uso único
    API->>DB: status delivered, personal_delivered_by, delivered_at
    API-->>F: Id del paquete + nombre del destinatario
    F-->>Rep: Paquete P-1 · Lucía Martín
    Rep->>Dest: Entrega el paquete
```

Reglas clave:
- **El id del paquete es el autoincremental normal.** El prefijo `P-` es **solo del front** (el paquete 1 se muestra como `P-1`): no se guarda en ninguna columna y la API no lo devuelve. Si se busca `P-12`, el front quita el prefijo y envía `12`.
- **No hay QR ni etiqueta impresa.** Recepción escribe `P-<id>` a mano en el paquete. El email lleva solo el código de recogida. Imprimir etiquetas queda como línea futura (sección 7).
- **El código de recogida es un número aleatorio de 6 dígitos, distinto del id.** Es lo único que va en el email y lo único que el destinatario dice en recepción. Al teclearlo, la app muestra el número de paquete y el nombre del destinatario. Si fuera el propio id, cualquiera que vea el número escrito en el paquete podría recogerlo.
- Si el email falla, el paquete **ya está registrado**. Se guarda la notificación como `failed` y recepción tiene un botón "reenviar".
- **No hay tabla de eventos ni "deshacer entrega".** El ciclo de vida es `stored → delivered` y cada paso ocurre una sola vez, así que se guarda en el propio paquete: quién lo recibió y cuándo (`personal_receptor_id`, `received_at`) y quién lo entregó y cuándo (`personal_delivered_by`, `delivered_at`). Ese usuario sale de `req.user`. Los avisos quedan en `email_notifications`.

---

## 3. Base de datos: estado y cambios pendientes

Fuente de verdad: `prisma/schema.prisma` y sus migraciones. `sql/create_tables.sql` queda como documentación.

La migración `init` (bloque 1.B) replica el SQL. Decisiones ya tomadas en el código:
- **No hay columna de rol:** el rol se deduce de `is_admin` y `type` (`is_admin` → admin, `type = staff` → reception, resto → recipient). Ver el punto 7 de la sección 6.
- **Usuarios sin contraseña:** el seed guarda `"!"` en `password_hash`. No es un hash válido, así que esos usuarios no pueden iniciar sesión. Los destinatarios nunca tienen contraseña.

Cambios pendientes (cada uno lo hace, con su migración, el bloque que lo necesita):

| Cambio | Por qué | Bloque |
|---|---|---|
| *(ninguna columna para el `P-`)* | El `P-` lo pone el front. | — |
| ~~Tabla `package_events`~~ → **eliminada** (migración `drop_package_events`) | Sin deshacer ni correcciones de estado, duplicaba lo que ya guardan las columnas de `packages`. Si más adelante hace falta historial, se vuelve a añadir. | — |
| Tabla `pickup_codes` (id, package_id, code_hash, expires_at, used_at) + índice único sobre `code_hash` para los no usados | Número aleatorio de un solo uso. Se guarda un HMAC (determinista), no el número, para poder buscarlo por él. | 3.B |
| Ampliar `email_notifications` (`sent_at`, `error`) | Registro de avisos y fallos. | 3.B |
| Contraseñas reales (Argon2id) para el personal en el seed | Login local sin mocks. | 3.A |
| Índice único de email sin distinguir mayúsculas (`lower(email)`) | El SQL lo tenía así, pero la migración `init` lo creó sobre `email` tal cual. El repositorio ya busca sin distinguir mayúsculas, así que hoy podrían existir `Ana@…` y `ana@…` a la vez. | 3.A |
| `location_id ON DELETE SET NULL` → `RESTRICT` | Si se borra una ubicación con paquetes guardados, se perdería dónde están. | Cuando se toque `packages` |
| `microsoft_id` (oid) + `microsoft_tenant_id` (tid), únicos en pareja | Vincular la cuenta de Microsoft con el usuario existente. | 5.A (opcional) |

## 4. API (`/api/v1`)

| Método | Ruta | Quién | Para qué |
|---|---|---|---|
| POST | `/auth/login` | público | Email + contraseña → `{ token }`. **Desde el sprint 3.** |
| GET | `/auth/me` | recepción/admin | Usuario actual |
| GET | `/auth/config` | público | Modo de auth (`local` o `microsoft`), para que el front sepa qué botón mostrar |
| POST | `/auth/mock-login` | público | **Solo hasta el sprint 3**, se elimina con el login real |
| GET | `/auth/microsoft`, `/auth/microsoft/callback` · POST `/auth/microsoft/exchange` | público | **Solo sprint 5 (opcional)**, ver `MSAL-auth-integration.md` |
| POST | `/packages` | recepción | Recibir paquete, generar el código de recogida y enviar email |
| GET | `/packages?status=&owner=&search=&page=&sort=` | recepción | Listado con filtros y paginación (`search` recibe el id numérico) |
| GET | `/packages/:id` | recepción | Detalle (quién lo recibió y entregó, y cuándo) |
| POST | `/packages/verify-code` | recepción | Recibe solo el código, devuelve id + nombre del destinatario y lo marca entregado |
| POST | `/packages/:id/resend-notification` | recepción | Reenviar email con código nuevo |
| PATCH | `/packages/:id` | recepción | Corregir la ubicación (el estado no se cambia: no hay "deshacer entrega") |
| GET | `/locations` | recepción | Ubicaciones |
| GET / POST | `/users` | recepción / admin | Buscar destinatario / crear o importar destinatarios |

No hay `DELETE` ni `/auth/register`. Las respuestas usan siempre el `id` normal.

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
Al empezar, los tres juntos: **contrato de la API** (endpoints + JSON de ejemplo) y **escribir a IT por el registro en Entra ID**.

| Bloque | Tareas | Asignado a |
|---|---|---|
| **1.A** | **B** Esqueleto del back (estructura de `academia-api`, `docker-compose`, config con `AUTH_MODE`, error handler, rate limit) + **capa de auth con flag**: interfaz `AuthProvider`, proveedor `mock` (inyecta el usuario de demo), proveedor `microsoft` vacío (501), `requireAuth`, `requireRole`, `GET /auth/config`, `GET /auth/me` y `POST /auth/mock-login` | |
| **1.B** | **B+Infra** `schema.prisma` con los cambios de la sección 3, migración y seed (1 usuario de demo recepción + admin, 3-4 destinatarios **ficticios**, ubicaciones) + despliegue vacío en Render + Neon para tener la URL pública | |
| **1.C** | **F** Esqueleto del front (layout, estilos base, `api.js`), mockups de las pantallas y **pantalla de login real**: formulario email + contraseña contra `POST /auth/login` → `{ token }`. `api.js` guarda el token en un único sitio y añade `Authorization: Bearer`; un 401 devuelve al login; botón de cerrar sesión y pantallas protegidas. Hasta el sprint 3 usa respuestas falsas (no llama a `mock-login`) | |

### Sprint 2 · Alta de paquete (6-7 dic)
**Meta:** recepción da de alta un paquete y obtiene su `P-<id>` para escribirlo en el paquete. Depende del sprint 1.

| Bloque | Tareas | Asignado a |
|---|---|---|
| **2.A** | **B** `POST /packages` (ubicación, guarda quién lo recibe, devuelve el `id` normal) y `GET /packages/:id` | |
| **2.B** | **B+F** `GET /users?search` y `GET /locations`, con el buscador de destinatario y el selector de ubicación + GitHub Actions (typecheck + tests) | |
| **2.C** | **F** Formulario de alta de paquete y **confirmación del alta**, que muestra `P-<id>` en grande y el nombre del destinatario para que recepción lo escriba a mano en el paquete (sin impresión ni QR). Todas las peticiones con el token | |

### Sprint 3 · Login real, aviso y entrega (8-9 dic)
**Meta:** login real sin mocks, el destinatario recibe el email con el código y recepción entrega el paquete con él.

| Bloque | Tareas | Asignado a |
|---|---|---|
| **3.A** | **B** **Auth real:** proveedor JWT para `requireAuth` (verifica el JWT propio HS256 de 15 min con `sub` = id y `role`; recarga el usuario de la BD para completar `AuthPayload` y comprobar `active`); emisión del JWT en un único servicio, que reutilizará Microsoft; `POST /auth/login` con Argon2id y `DUMMY_HASH` (respuesta genérica "credenciales inválidas"; `"!"` no es un hash válido, así que se sustituye por `DUMMY_HASH` antes de verificar); seed con contraseñas hasheadas para el personal ficticio. **Se elimina el mock:** proveedor `mock`, `POST /auth/mock-login` y `DEMO_USER_EMAIL` (`roleOf` vive hoy en `mock.provider.ts`: moverlo a un sitio compartido). `AUTH_MODE` pasa a `local \| microsoft` y solo decide qué rutas de login se montan; `requireAuth` usa siempre el proveedor JWT. Se añade `JWT_SECRET` y `GET /auth/config` devuelve solo el modo. Índice de email con `lower(email)` (sección 3). Pendiente del esqueleto: helmet, cors (solo desarrollo) y `express.static` para servir `static/`. Conectar el login de 1.C al back real | |
| **3.B** | **B+F** `pickup_codes` (6 dígitos con `crypto.randomInt`, único entre los activos, HMAC, caducidad, un solo uso, creado dentro del alta) + módulo de notificaciones (email con Nodemailer, envío asíncrono tras el commit, `resend-notification`) + plantilla del email, que contiene solo el código | |
| **3.C** | **B+F** `POST /packages/verify-code` (busca por código, comprueba caducidad y uso, marca `delivered` con `personal_delivered_by` y `delivered_at` y devuelve id + nombre del destinatario, con rate limit propio) + pantalla de entrega (teclear el código, muestra `P-<id>` y el nombre) | |

### Sprint 4 · Consulta y demo (10-11 dic)
**Meta:** MVP completo. **El 11 es el control online con demo.**

| Bloque | Tareas | Asignado a |
|---|---|---|
| **4.A** | **B+F** `GET /packages` con filtros, orden y paginación + pantalla de listado | |
| **4.B** | **B+F** Vista de detalle (`GET /packages/:id`: recibido y entregado, quién y cuándo) con el estado del aviso y botón "reenviar" | |
| **4.C** | **B+F** `POST /users` (solo admin) y pantalla de alta/importación de destinatarios + `PATCH /packages/:id` (corregir la ubicación) con su botón | |

Los tres juntos, antes del control: probar el flujo completo (login → alta → email → entrega) y dejar datos de demo en el seed.

### Sprint 5 · Cierre (12-13 dic)
**Meta:** slides y ensayo; Microsoft solo si el proyecto va a producción y hay tiempo. **El código se congela el 13.** Defensa el 14 a las 15:00.

| Bloque | Tareas | Asignado a |
|---|---|---|
| **5.A** | **B** *(opcional)* Integración Microsoft según `MSAL-auth-integration.md`: MSAL Node en el back (flujo de app web confidencial), callback, `exchange`, migración `oid`/`tid` y emisión del **mismo JWT** que el login local. Sustituye al `microsoft.provider.ts` que hoy responde 501 | |
| **5.B** | **Infra+test** *(opcional)* Variables `MICROSOFT_*` en un entorno de prueba, tests de la integración y despliegue final | |
| **5.C** | **F** *(opcional)* Botón "Entrar con Microsoft" (enlace a `/api/v1/auth/microsoft`) y página de finalización que llama a `exchange` + guion de la demo | |

Los tres juntos: slides (5-7 min) y ensayo.
Si no se hace Microsoft, los bloques 5.A, 5.B y 5.C se convierten en pulido y corrección de errores.

### Autenticación por fases

| Fase | Back | Front |
|---|---|---|
| Sprints 1-2 | `AUTH_MODE=mock` (ya hecho en 1.A): `requireAuth` inyecta el usuario de demo | Login real contra el contrato, con respuestas falsas |
| Sprint 3 en adelante | `AUTH_MODE=local`: JWT propio + Argon2id, usuarios del seed. Sin mocks | Login conectado al back real |
| Sprint 5 / producción (opcional) | `AUTH_MODE=microsoft`: Microsoft verifica la identidad, el back emite el mismo JWT y `POST /auth/login` deja de montarse | Botón "Entrar con Microsoft" en lugar del formulario |

- Cambiar de fase **no toca servicios, rutas de negocio ni `requireRole`**: todos leen solo `req.user`, que siempre tiene la forma `AuthPayload`.
- `MSAL-auth-integration.md` está adaptada a este repo (sin registro, roles reception/admin, `backend/src/auth/`, `AUTH_MODE` como flag).
- **Dependencia externa:** IT de EDEM tiene que registrar la app en Entra ID (client id, tenant id, client secret y la URI de callback del back). **Pedirlo pronto**, porque no depende de nosotros.

**Ojo con la demo desplegada en los sprints 1-2:** con `AUTH_MODE=mock` **cualquiera con la URL puede operar la app**. Medidas:
- Usar solo **datos ficticios** en el seed (y emails que sean vuestros), nunca alumnos o emprendedores reales.
- El rate limit del back se mantiene siempre.
- No compartir la URL fuera del equipo y el tutor.

---

## 6. Puntos a decidir y recomendaciones

1. **El código identifica el paquete, así que hace falta rate limit.** Como el destinatario dice solo el número, no hay `:id` y no se pueden contar intentos fallidos por paquete. El código tiene que ser **único entre los activos** (si `randomInt` repite, se genera otro) y `verify-code` necesita un **rate limit propio y estricto** (por ejemplo 10 por minuto por IP). Con 6 dígitos y 50 paquetes activos, una persona adivinando acierta una de cada 20.000 veces. Desde el sprint 3 el endpoint además exige login.
2. **Cómo guardar y generar el código:** `crypto.randomInt` (no `Math.random`, que es predecible), rellenando a 6 dígitos (`000123` es válido). No se puede usar Argon2 porque hay que buscar por el código y su hash cambia en cada cálculo. Se guarda un **HMAC con un secreto del servidor**: es determinista, se puede indexar y, si se filtra la BD, no revela los números.
3. **Caducidad del código vs. paquetes que se quedan semanas:** si caduca a los 7 días, el botón "reenviar" genera un código nuevo e invalida el anterior. Sin esto un paquete podría quedar sin poder entregarse.
4. **Email:** en desarrollo usar Ethereal o Mailtrap (no envían de verdad). Resend sin dominio verificado solo envía a tu propio correo, así que para la demo con destinatarios reales es mejor SMTP (Gmail con contraseña de aplicación) salvo que IT dé un dominio.
5. **Servir el front desde Express** (`express.static`): un único servicio que desplegar, sin problemas de CORS en la demo. CORS solo hace falta en desarrollo.
6. **Por confirmar — `verify-code` en uno o dos pasos:** tal como está, una llamada devuelve la info y marca el paquete entregado. Como no hay "deshacer", una entrega por un código mal tecleado no se puede corregir, así que conviene la alternativa: buscar primero y pulsar "Confirmar entrega" después.
7. **Por decidir — quién es recepción:** hoy el rol se deduce de `type = staff`, así que cualquier persona de plantilla cuenta como recepción aunque solo reciba paquetes (el seed tiene un destinatario `staff`, Pablo Vidal, que sería recepción). Con login local lo frena no tener contraseña, pero con Microsoft entraría cualquiera de plantilla. Antes del sprint 5 conviene un rol explícito (columna `role` o `is_reception`).
8. **Por confirmar — qué ve recepción al teclear el código:** número de paquete y nombre del destinatario. ¿Mostrar también la ubicación?
9. **Por decidir (solo si se hace Microsoft) — vincular la cuenta de Microsoft con el usuario existente:** no hay registro, y tener cuenta EDEM no basta para entrar. Solo entran usuarios que ya existen en `users`, activos y con rol recepción/admin; el resto recibe 403. Falta decidir cómo se guarda su `(tid, oid)` la primera vez (ver `MSAL-auth-integration.md`, sección 10.3).
10. **Persona de contacto (UPC):** la defensa pide una única persona que hable con el tutor y suba el material a Campus. Hay que nombrarla.
11. **Alcance:** mantener el MVP (login, alta, email, entrega por código, detalle, pendientes). Microsoft solo si sobra tiempo; si el tiempo aprieta, es lo primero que se recorta, no el flujo de paquetes.

---

## 7. Líneas futuras

- **Etiquetas impresas:** de momento recepción escribe `P-<id>` a mano. Más adelante, etiqueta imprimible (`@page` según la impresora: de etiquetas tipo Brother QL / Zebra o normal), con `window.print()` y botón de reimprimir. QR opcional.
- **Login con Microsoft** si el proyecto pasa a producción (sprint 5 o después).
- Foto del paquete, recordatorios a los destinatarios y métricas.
- **Quitar los roles (propuesta, pendiente de hablar con el equipo):** solo recepción usa la app web y los destinatarios nunca inician sesión, así que `reception` / `admin` / `recipient` no aportan nada. Lo que habría que cambiar:
  - **BD:** columna booleana en `users` para saber quién puede entrar (`can_login`, nombre por decidir), con migración y marcada en el seed para el personal de recepción. `is_admin` se eliminaría si no se usa. `type` se queda, porque describe al destinatario. Esto resuelve el punto 7 de la sección 6.
  - **Auth (bloque 3.A):** quitar `requireRole`, `UserRole` y `roleOf`; `AuthPayload` sin `role` y JWT con solo `sub`. `requireAuth` comprueba que el usuario existe, está `active` y tiene `can_login`.
  - **Rutas:** quitar `requireRole(...)` (hoy en `GET /auth/me`) y el "solo admin" de `POST /users`, que podría hacerlo cualquier usuario autenticado (por confirmar).
  - **Microsoft:** la regla de acceso pasa a "existe, está activo y tiene `can_login`; si no, 403".
  - **Documentación:** columna "Quién" de la tabla de la API, sección 3, puntos 7 y 9 de la sección 6, bloque 4.C y las secciones 1, 10, 11 y 14 de `MSAL-auth-integration.md`.
