# Paquetería EDEM — Funcionamiento y reparto

Repo de trabajo: `DevLitos/paqueteria_edem`. Back con la misma arquitectura que `academia-api`
(Express 5 + Prisma 7 + zod, capas routes → controllers → services → repositories).
**Login:** de momento una pantalla "Entrar con Microsoft" **simulada** (sin auth real), con todo preparado y detrás de un flag para activar Microsoft de verdad si da tiempo (ver sección 5).
Front estático (HTML + JS + CSS) que consume `/api/v1`.

Estructura propuesta del repo:

```
paqueteria_edem/
├─ sql/            (ya existe, queda como referencia)
├─ backend/        (copia de la estructura de academia-api: src/, prisma/, docker-compose.yml)
├─ frontend/       (estático; se puede servir desde Express con express.static)
└─ docs/
```

---

## 1. Arquitectura

```mermaid
flowchart LR
    F["Front estático<br/>HTML + JS + CSS"] -->|"fetch /api/v1"| MW
    subgraph API["Backend Node + Express 5 + Prisma 7"]
        MW["Middlewares<br/>helmet, cors, rate-limit, requireAuth (flag AUTH_MODE), requireRole, validate zod"] --> RT[Routes] --> C[Controllers] --> S[Services] --> RP["Repositories - Prisma"]
        S --> PC["Pickup codes<br/>número aleatorio, HMAC, caducidad"]
        S --> N["Notifications<br/>interfaz de canal"]
    end
    RP --> DB[("PostgreSQL<br/>users, packages, locations,<br/>package_events, pickup_codes, notifications")]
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
    Rep->>F: Pulsa Entrar con Microsoft al inicio del turno
    F->>API: POST /auth/mock-login (modo demo) o POST /auth/microsoft (modo real)
    API-->>F: Usuario de recepción (sin token en modo demo, JWT en modo real)

    Rep->>F: Formulario: destinatario, remitente, ubicación, nº seguimiento
    F->>API: POST /packages
    API->>DB: Transacción: paquete + evento received + código de recogida (número aleatorio, guardado hasheado)
    API-->>F: 201 con el id del paquete (la etiqueta es P- + id, ej. P-1)
    F-->>Rep: Etiqueta con código grande, destinatario y QR, y window.print()
    Rep->>Rep: Pega la etiqueta y guarda el paquete en su ubicación

    API-)Mail: Tras el commit, de forma asíncrona: email con el P-id, el código de recogida y su QR
    API->>DB: notification (sent o failed) + evento notified
    Mail-->>Dest: Tu paquete P-1 está en recepción. Código de recogida: 482913

    Dest->>Rep: Se presenta y dice solo el número 482913 (o enseña el QR)
    Rep->>F: Teclea o escanea
    F->>API: POST /packages/verify-code con solo el código
    API->>DB: Busca el código por su hash y comprueba caducidad y uso único
    API->>DB: status delivered, delivered_by, delivered_at + evento delivered
    API-->>F: Id del paquete + ubicación
    F-->>Rep: Paquete P-1 en estantería B2
    Rep->>Dest: Entrega el paquete

    opt Entrega marcada por error
        Rep->>F: Deshacer (solo unos minutos)
        F->>API: POST /packages/:id/revert
        API->>DB: status stored + evento reverted (no se borra nada)
    end
```

Reglas clave:
- **En la etiqueta solo va el identificador `P-` + id del paquete** (el paquete 1 es `P-1`). No se guarda en ninguna columna: se calcula a partir del id, y la API devuelve ya el campo `code` formado.
- **El código de recogida es un número aleatorio distinto del id**, solo va en el email y es lo único que el destinatario dice en recepción. Con él, la app muestra a recepción qué paquete es y dónde está. Si fuera el propio id, cualquiera que vea la etiqueta podría recogerlo.
- Si el email falla, el paquete **ya está registrado**. Se guarda la notificación como `failed` y recepción tiene un botón "reenviar".
- Todo cambio (alta, impresión, aviso, entrega, reversión) genera una fila en `package_events`, que es solo inserción.

---

## 3. Base de datos: qué falta en `sql/create_tables.sql`

El SQL actual cubre `users`, `locations` y `packages`, pero no recoge varias decisiones del md. Cambios necesarios:

| Cambio | Por qué |
|---|---|
| *(ninguna columna para la etiqueta)* | La etiqueta es `'P-' + packages.id` y se calcula, no se guarda. Para buscar por `P-12` basta quitar el prefijo y buscar por id. |
| `users.password_hash` pasa a **NULL** (o se elimina) | Nadie usa contraseña propia: los destinatarios no tienen login y recepción entra en modo demo o con Microsoft. Ahora es `NOT NULL`, así que no se podrían crear usuarios. |
| Tabla `package_events` (id, package_id, type, user_id, detail JSONB, created_at) | Trazabilidad. Es el núcleo del proyecto. |
| Tabla `pickup_codes` (id, package_id, code_hash, expires_at, used_at) + índice único sobre `code_hash` para los no usados | Número aleatorio de un solo uso. Se guarda un HMAC (determinista), no el número, para poder buscarlo por él. |
| Tabla `notifications` (id, package_id, channel, sent_at, result, error) | Registro de avisos. |
| Columna de rol en `users` (`recipient` / `reception` / `admin`) | Hoy solo existe `is_admin`, y no distingue quién es de recepción. |
| `receiver_id` → renombrar a `picked_up_by` | El md habla de `recogido_por`. Así `owner_id` es el destinatario y `picked_up_by` quien lo retira (puede ser otra persona). |
| `locations.id ON DELETE SET NULL` → `RESTRICT` | Si se borra una ubicación con paquetes guardados, se perdería dónde están. |

Fuente de verdad: `schema.prisma` y las migraciones de Prisma. El SQL queda como documentación.

## 4. API (`/api/v1`, en inglés para ir con el SQL)

| Método | Ruta | Quién | Para qué |
|---|---|---|---|
| GET | `/auth/config` | público | Dice al front el modo (`mock` o `microsoft`) y, si es Microsoft, el client id y tenant id |
| GET | `/auth/me` | recepción/admin | Usuario actual (el de demo en modo `mock`) |
| POST | `/auth/mock-login` | público | **Solo `AUTH_MODE=mock`.** Simula el login y devuelve el usuario de demo. Sin token ni contraseña. |
| POST | `/auth/microsoft` | público | Modo `microsoft`: valida el `id_token` y devuelve el JWT de la app. En modo `mock` responde 501. (ver 5) |
| POST | `/packages` | recepción | Recibir paquete, generar el código de recogida y enviar email |
| GET | `/packages?status=&owner=&page=&sort=` | recepción | Listado con filtros y paginación |
| GET | `/packages/:id` y `/packages/:id/events` | recepción | Detalle e historial |
| POST | `/packages/verify-code` | recepción | Recibe solo el código, devuelve el paquete (`P-id`) y su ubicación, y lo marca entregado |
| POST | `/packages/:id/revert` | recepción | Deshacer entrega |
| POST | `/packages/:id/reprint-label` | recepción | Reimprimir (genera evento) |
| POST | `/packages/:id/resend-notification` | recepción | Reenviar email con código nuevo |
| PATCH | `/packages/:id` | recepción | Corregir ubicación o estado (genera evento) |
| GET | `/locations` | recepción | Ubicaciones |
| GET / POST | `/users` | recepción / admin | Buscar destinatario / crear o importar |

No hay `DELETE`.

---

## 5. Reparto por sprints

**10 días (4-13 dic), 5 sprints de 2 días.** Cada sprint tiene 3 bloques (A, B y C) que se hacen **en paralelo, uno por persona**. Los nombres se asignan al empezar cada sprint (por sorteo), y así todos acaban tocando back y front. **B** = back, **F** = front.

Reglas:
- Dentro de un sprint los tres bloques son independientes: se trabajan a la vez con el contrato de la API ya acordado, y el front usa datos falsos hasta que el back esté.
- Un bloque está hecho cuando está en `main` mediante PR y con los tests de lo que construye.
- Al final de cada sprint, 15 minutos de revisión: demo de lo hecho y asignación del siguiente.
- Para evitar conflictos en el front: una pantalla = un archivo HTML/JS. `api.js` y los estilos base se crean en el bloque 1.C y se tocan con PR pequeños.

### Sprint 1 · Base (4-5 dic)
**Meta:** app desplegada (aunque vacía) y pantalla de entrada simulada funcionando (flag `AUTH_MODE=mock`).
Al empezar, los tres juntos: **contrato de la API** (endpoints + JSON de ejemplo) y **escribir a IT por el registro en Entra ID**.

| Bloque | Tareas | Asignado a |
|---|---|---|
| **1.A** | **B** Esqueleto del back (estructura de `academia-api`, `docker-compose`, config con `AUTH_MODE`, error handler, rate limit) + **capa de auth con flag**: interfaz `AuthProvider`, proveedor `mock` (inyecta el usuario de demo), proveedor `microsoft` vacío (501), `requireAuth`, `requireRole`, `GET /auth/config`, `GET /auth/me` y `POST /auth/mock-login` | |
| **1.B** | **B+Infra** `schema.prisma` con los cambios de la sección 3, migración y seed (1 usuario de demo recepción + admin, 3-4 destinatarios **ficticios**, ubicaciones) + despliegue vacío en Render + Neon para tener la URL pública | |
| **1.C** | **F** Esqueleto del front (layout, estilos base, `api.js` que añade el token solo si existe), mockups de las pantallas y **pantalla "Entrar con Microsoft" simulada** (`auth.js` lee `/auth/config`, guarda la sesión de demo, protege las rutas y muestra un aviso "MODO DEMO") | |

### Sprint 2 · Alta de paquete y etiqueta (6-7 dic)
**Meta:** recepción da de alta un paquete y sale la etiqueta. Depende del sprint 1.

| Bloque | Tareas | Asignado a |
|---|---|---|
| **2.A** | **B** `POST /packages` (ubicación, transacción, evento `received`, campo `code` = `P-` + id) y `GET /packages/:id` | |
| **2.B** | **B+F** `GET /users?search` y `GET /locations`, con el buscador de destinatario y el selector de ubicación + GitHub Actions (typecheck + tests) | |
| **2.C** | **F** Formulario de alta de paquete y **etiqueta imprimible** (`@page`, QR, `window.print()`) | |

### Sprint 3 · Aviso y entrega (8-9 dic)
**Meta:** el destinatario recibe el email con el código y recepción entrega el paquete con él.

| Bloque | Tareas | Asignado a |
|---|---|---|
| **3.A** | **B** `pickup_codes` (número aleatorio con `crypto.randomInt`, único entre los activos, HMAC, caducidad, un solo uso, creado dentro del alta) + `POST /packages/verify-code` (busca por código, comprueba caducidad y uso, marca `delivered` y registra el evento) | |
| **3.B** | **B+F** Módulo `notifications` (interfaz de canal, email con Nodemailer, envío asíncrono tras el commit, `resend-notification`) + plantilla HTML del email con QR | |
| **3.C** | **F+B** Pantalla de entrega (teclear o escanear el código) + `revert` y botón "deshacer" | |

### Sprint 4 · Consulta, trazabilidad y demo (10-11 dic)
**Meta:** MVP completo en modo demo. **El 11 es el control online con demo.**

| Bloque | Tareas | Asignado a |
|---|---|---|
| **4.A** | **B+F** `GET /packages` con filtros, orden y paginación + pantalla de listado | |
| **4.B** | **B+F** `GET /packages/:id/events` + vista de detalle con historial y estado del aviso (con botón "reenviar") | |
| **4.C** | **B+F** `POST /users` (solo admin) y pantalla de alta/importación de destinatarios + `reprint-label` y `PATCH /packages/:id` con sus botones | |

Los tres juntos, antes del control: probar el flujo completo (alta → email → entrega) y dejar datos de demo en el seed.

### Sprint 5 · Cierre (12-13 dic)
**Meta:** activar el login con Microsoft si hay tiempo (cambiando el flag), y sobre todo slides y ensayo. **El código se congela el 13.** Defensa el 14 a las 15:00.

| Bloque | Tareas | Asignado a |
|---|---|---|
| **5.A** | **B** Rellenar `microsoft.provider` (ver abajo): validar el `id_token`, emitir el JWT y verificarlo en `requireAuth` | |
| **5.B** | **Infra+test** Variables `AUTH_MODE`, `MS_TENANT_ID`, `MS_CLIENT_ID` y `JWT_SECRET` en un entorno de prueba, test con un token falso y despliegue final | |
| **5.C** | **F** Rellenar `loginWithMicrosoft()` (MSAL.js) + guion de la demo | |

Los tres juntos: slides (5-7 min) y ensayo.
Si IT no ha respondido, la demo ya funciona en modo `mock` y los bloques 5.A y 5.B se convierten en pulido y corrección de errores.

### Login con Microsoft: preparado pero desactivado

Todo el código se escribe ya pensando en Microsoft, pero el flag `AUTH_MODE` (por defecto `mock`) decide qué se usa. Cambiar a Microsoft es **rellenar dos huecos**, sin tocar el resto de la app: ni los servicios, ni `requireRole`, ni las pantallas, porque todos solo leen `req.user` (back) o la sesión de `auth.js` (front).

| Pieza | `AUTH_MODE=mock` (por defecto) | `AUTH_MODE=microsoft` |
|---|---|---|
| `requireAuth` (back) | Inyecta el usuario de demo (`DEMO_USER_EMAIL`, buscado en `users`) | Verifica el JWT de la app |
| `GET /auth/config` | `{ mode: "mock" }` | `{ mode: "microsoft", clientId, tenantId }` |
| `POST /auth/mock-login` | Devuelve el usuario de demo | No existe (404) |
| `POST /auth/microsoft` | 501 "no activado" (**hueco 1**) | Valida el `id_token` con `jose` y emite el JWT |
| Botón del front | Entra directo, sin token | Llama a `loginWithMicrosoft()` (**hueco 2**) |
| Variables de entorno | No se exige ninguna `MS_*` (validación con zod condicional, para que no falle al arrancar) | `MS_TENANT_ID`, `MS_CLIENT_ID` y `JWT_SECRET` obligatorias |

Estructura sugerida en el back:

```
src/auth/
├─ auth-provider.ts      # interfaz AuthProvider { authenticate(req): Promise<AuthPayload> }
├─ mock.provider.ts      # devuelve el usuario de demo
├─ microsoft.provider.ts # hueco 1: de momento lanza NotImplementedError (501)
└─ index.ts              # export const authProvider = config.AUTH_MODE === 'microsoft' ? microsoftProvider : mockProvider
```

Y en el front, `auth.js` pregunta a `/auth/config` el modo (**el servidor es la única fuente de verdad, no se duplica el flag en el front**) y carga MSAL.js de forma diferida solo en modo `microsoft`, así que en modo demo no hay librería que pueda fallar.

**Lo que hace el hueco 1 (5.A):** valida el `id_token` con `jose` (firma contra las claves públicas de Entra, `iss` = tenant de EDEM, `aud` = client id). Busca en `users` por email, que ya es único. **Si no existe, está inactivo o no es de recepción, devuelve 403**: tener cuenta EDEM no basta para entrar. Si es correcto, emite el JWT de la app.

**Lo que hace el hueco 2 (5.C):** MSAL.js abre el login con la cuenta EDEM, obtiene el `id_token` y lo envía a `POST /auth/microsoft`.

**Dependencia externa:** IT de EDEM tiene que registrar la app en Entra ID (client id, tenant id y redirect URI, que será la URL desplegada en el sprint 1). **Pedirlo el primer día** aunque no sea urgente, porque no depende de nosotros.

**Ojo con el modo demo desplegado:** sin auth, **cualquiera con la URL puede operar la app** y disparar emails. Medidas baratas:
- Usar solo **datos ficticios** en el seed (y emails que sean vuestros), nunca alumnos o emprendedores reales.
- El rate limit del back se mantiene también en modo `mock`.
- Aviso "MODO DEMO" visible en el front y un `console.warn` al arrancar el back con `AUTH_MODE=mock`.
- No compartir la URL fuera del equipo y el tutor.

---

## 6. Puntos a decidir y recomendaciones

1. **El código identifica el paquete, así que la protección es el rate limit.** Como el destinatario dice solo el número, no hay `:id` y no se pueden contar intentos fallidos por paquete. Consecuencias: el código tiene que ser **único entre los activos** (si `randomInt` repite, se genera otro) y el endpoint `verify-code` necesita un **rate limit propio y estricto** (por ejemplo 10 por minuto por IP). Con 6 dígitos y 50 paquetes activos, una persona adivinando acierta una de cada 20.000 veces, y con ese límite le llevaría más de un día seguido. Con 8 dígitos es mucho más difícil; es una constante fácil de cambiar. En modo `mock` el endpoint es público, así que el rate limit es lo único que lo protege.
2. **Cómo guardar y generar el código**: usar `crypto.randomInt` (no `Math.random`, que es predecible). No se puede usar argon2 porque hay que buscar por el código y su hash cambia en cada cálculo. Se guarda un **HMAC con un secreto del servidor**: es determinista, se puede indexar para buscar, y si se filtra la BD no revela los números.
3. **Caducidad del código vs. paquetes que se quedan semanas**: si caduca a los 7 días, el botón "reenviar" genera un código nuevo (con evento). Sin esto un paquete podría quedar sin poder entregarse.
4. **Email**: en desarrollo usar Ethereal o Mailtrap (no envía de verdad). Resend sin dominio verificado solo envía a tu propio correo, así que para la demo con destinatarios reales es mejor SMTP (Gmail con contraseña de aplicación) salvo que IT dé un dominio.
5. **Servir el front desde Express** (`express.static`): un único servicio que desplegar, sin problemas de CORS en la demo. CORS solo hace falta en desarrollo.
6. **Idioma de la API**: el md usa `/paquetes` y el SQL está en inglés. Hay que elegir uno; aquí se propone inglés.
7. **Persona de contacto (UPC)**: la defensa pide una única persona que hable con el tutor y suba el material a Campus. Hay que nombrarla.
8. **Pendientes de preguntar**: ¿recepción tiene impresora de etiquetas (Brother QL / Zebra) o solo normal? Eso fija el tamaño de `@page`. Y el registro en Entra ID con IT (ver "Login con Microsoft: preparado pero desactivado"), que conviene pedir hoy aunque no sea urgente.
9. **Quién puede entrar con Microsoft** (cuando se active): que un correo sea de EDEM no debe dar acceso. Solo entran los usuarios que ya existen en `users` con rol recepción/admin; el resto recibe 403. Los admin los dan de alta (o los importan) antes.
10. **Alcance**: mantener el MVP del md (alta + etiqueta, email, entrega por código, historial, pendientes). Login Microsoft, foto, recordatorios y métricas, solo si sobra tiempo. Si el tiempo aprieta, lo primero que se recorta es Microsoft, no el flujo de paquetes.
