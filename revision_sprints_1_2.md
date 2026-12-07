# Revisión sprints 1 y 2 · Arranque del sprint 3

Revisión del repo a 7 dic (último commit `b48f482`). Se ha comprobado leyendo el código, con `npm run typecheck` (pasa) y arrancando el servidor sin BD. **No se ha probado el flujo con la BD** porque Docker no estaba levantado.

---

## 1. Resumen en 30 segundos

- **Funcionalmente, los sprints 1 y 2 están casi completos.** El back tiene auth con flag y mock, alta de paquete, buscador de destinatarios y ubicaciones. El front tiene el login, el alta y la confirmación con `P-<id>`. El código está limpio y sigue el plan.
- **Ningún bloque cumple la definición de "hecho":** no hay ni un test y nada ha entrado por PR (todo se ha subido directamente a `main`).
- **El despliegue (1.B) no aparece en el repo** y, tal como está, no arrancaría en Render.
- **Hoy no se puede entrar por la pantalla de login:** `POST /auth/login` da 404. Para hacer la demo hay que abrir `receive.html` directamente (el mock inyecta el usuario).
- **Hay que decidir 5 cosas antes de empezar el sprint 3** (sección 4); si no, los bloques se pisan.

---

## 2. Qué falta de los sprints 1 y 2

| Bloque | Hecho | Falta |
|---|---|---|
| **Arranque S1** | — | El contrato de la API con JSON de ejemplo no está en el repo (solo está repartido en los JSDoc del front). **¿Se escribió a IT por Entra ID?** Confirmarlo. |
| **1.A** Esqueleto + auth | Capas, config con zod, error handler, rate limit, `AuthProvider`, mock, microsoft (501), `requireAuth`, `requireRole`, `/auth/config`, `/auth/me`, `/auth/mock-login` | **Tests.** `helmet` (el plan lo pasa a 3.A; hoy la respuesta lleva `X-Powered-By: Express`). |
| **1.B** BD + seed + deploy | `schema.prisma`, migración `init`, seed con datos ficticios | **Despliegue en Render + Neon: no hay rastro.** Sin script `seed` en npm. El índice `lower(email)` no está (pendiente de 3.A). **Tests.** |
| **1.C** Front base + login | Layout, CSS con tokens y BEM, `api.js` (token en un único sitio, Bearer, 401 → login), login, logout | Los mockups de las pantallas siguientes no están en el repo. El login no usa respuestas falsas: llama al endpoint real, que da 404. |
| **2.A** Alta de paquete | `POST /packages` (sin tabla de eventos desde la migración `drop_package_events`), `GET /packages/:id` | **Tests.** Permite el alta para un destinatario **inactivo** (`packages.service.ts:12` solo comprueba que existe). |
| **2.B** Usuarios + ubicaciones + CI | `GET /users?search`, `GET /locations`, buscador con debounce y cancelación, selector | **El CI solo hace typecheck, sin tests.** `GET /users` sin `search` devuelve **todos** los usuarios sin límite (`users.service.ts:8`). |
| **2.C** Formulario de alta | Formulario, confirmación con `P-<id>` grande y el destinatario, token en todas las peticiones, accesible | — (bien resuelto). |

### Deuda transversal (S1-S2)
1. **Tests: 0.** `npm test` falla a propósito (`exit 1`). No hay vitest/supertest, ni BD de test, ni Postgres en el CI.
2. **Proceso:** 0 PR; todo son pushes directos a `main` con commits de "Merge branch main". → Activar la protección de rama en `main` (PR obligatorio + CI en verde).
3. **Despliegue:** `npm start` usa `tsx`, que es devDependency (en un build de producción no se instala). No hay paso de `prisma generate` ni de `migrate deploy`.
4. **`README.md` vacío:** las instrucciones de arranque solo están en `AGENTS.md`. El tutor abrirá el README.
5. **`sql/create_tables.sql` es solo referencia** y puede quedarse atrás respecto a `schema.prisma`. Marcarlo como obsoleto o borrarlo.

---

## 3. Problemas encontrados (por prioridad)

| # | Problema | Impacto | Arreglo |
|---|---|---|---|
| 1 | **Render gratis bloquea SMTP (puertos 465/587).** El plan propone Gmail SMTP para la demo. | El email **no saldría** desde la app desplegada. | Enviar por una **API HTTP** (Resend, Brevo…) en el despliegue y Nodemailer + Ethereal en local, tras una función `sendMail()` única. Otra opción: pagar la instancia o hacer la demo en local. |
| 2 | **JWT de 15 min sin refresco** (plan y `MSAL-auth-integration.md`). | Recepción tendría que volver a entrar cada 15 minutos y, si caduca a mitad de un alta, el 401 la manda al login y pierde el formulario. Inusable en un turno. | Decidir hoy (ver sección 4). |
| 3 | **Rate limit general de 100 peticiones cada 15 min por IP, sin `trust proxy`.** | En Render todas las peticiones llegan con la IP del proxy, así que **todo el mundo comparte el cupo**. Un alta gasta unas 5 peticiones (búsquedas + POST), así que con unas 20 altas cada 15 minutos la app se bloquea. En la demo, con la clase detrás de la misma IP, aún antes. | `app.set('trust proxy', 1)`; subir el límite general; limitadores **estrictos solo** en `login` y `verify-code`. |
| 4 | **El login no tiene rate limit propio** (el plan solo lo prevé para `verify-code`). | Fuerza bruta contra las contraseñas. | Añadirlo en 3.A (p. ej. 5-10/min por IP). |
| 5 | No hay migración para `location_id SET NULL → RESTRICT` ("cuando se toque `packages`" no tiene dueño). | Si se borra una ubicación, se pierde dónde están sus paquetes. | Incluirla en la migración única del sprint 3. De paso, `location_id NOT NULL`, porque la API ya la exige. |
| 6 | `GET /auth/config` en modo microsoft devuelve `clientId` y `tenantId` (`auth.service.ts:12`). | El plan dice que devuelve solo el modo. | En 3.A. |
| 7 | Una ruta inexistente de `/api/v1` devuelve el 404 en HTML de Express, no JSON. | Menor (el front lo gestiona). | Un 404 JSON para `/api` antes del `errorHandler`. |

---

## 4. Decisiones que hay que tomar HOY (bloquean el sprint 3)

| # | Decisión | Recomendación |
|---|---|---|
| D1 | **Duración de la sesión** (JWT de 15 min). | JWT de **8 h (un turno)**, configurable con `JWT_EXPIRES_IN`. Es una app interna y el token está en `sessionStorage`. Sin refresh tokens en el MVP. |
| D2 | **`verify-code` en 1 o 2 pasos** (punto 6.6 del plan). | **2 pasos:** `POST /packages/verify-code {code}` devuelve el paquete y **no lo marca**; `POST /packages/deliver {code}` lo marca como entregado. Recepción comprueba el nombre antes de entregar y se evitan entregas por un código mal tecleado. Los dos con rate limit. |
| D3 | **¿Se muestra la ubicación al teclear el código?** (6.8) | **Sí.** Recepción necesita saber en qué estantería está el paquete. |
| D4 | **Roles:** ¿se mantienen o se pasa a `can_login`? (6.7 y sección 7) | **Mantener los roles en el sprint 3.** Cambiarlos toca todas las rutas mientras tres personas trabajan en paralelo. El problema real (cualquier `staff` entra) solo aparece con Microsoft, así que se decide en el sprint 5. |
| D5 | **Proveedor de email** en local y en el despliegue. | Local: Ethereal. Despliegue: proveedor por API HTTP (ver problema 1). Destinatarios del seed con **emails del equipo** (con alias `+algo` si el proveedor los admite), nunca `example.com` para la demo. |

También: **nombrar a la persona de contacto (UPC)** y **confirmar el estado de la petición a IT**.

---

## 5. Sprint 3 (8-9 dic): qué hay que hacer

### Kickoff (los tres juntos, ~45 min)
1. Cerrar D1-D5.
2. Contrato JSON de los endpoints nuevos (`login`, `verify-code`, `deliver`, `resend-notification`), escrito en un `.md` del repo.
3. **Una sola migración del sprint 3**, la hace una persona la primera hora y entra por PR antes que nada. Si no, los tres bloques crean migraciones a la vez y se pisan. Incluye:
   - `pickup_codes` (id, package_id, code_hash, expires_at, used_at, created_at) + índice único parcial sobre `code_hash` `WHERE used_at IS NULL`.
   - `email_notifications`: `created_at`, `sent_at`, `error`, `to_email` (copia del email al que se envió).
   - Índice único `lower(email)`.
   - `location_id` → `RESTRICT` (+ `NOT NULL`).
4. Acordar la interfaz del módulo de códigos **antes de programar**: `generatePickupCode()` y `hashPickupCode(code)`. Así 3.C no depende de que 3.B haya terminado (en sus tests inserta los códigos directamente).

### Bloques

| Bloque | Tareas (ajustadas al estado real) |
|---|---|
| **3.A** Auth real | Lo del plan: proveedor JWT, servicio único de emisión, `POST /auth/login` con Argon2id + `DUMMY_HASH`, seed con contraseñas, **borrar el mock** (`mock.provider`, `mock-login`, `DEMO_USER_EMAIL`), `roleOf` a un sitio compartido, `AUTH_MODE = local \| microsoft`, `JWT_SECRET`, `/auth/config` solo con el modo, `helmet`. **Además:** rate limit del login, `trust proxy`, `JWT_EXPIRES_IN` (D1), contraseña del seed leída de una variable de entorno (no versionada) y quitar el mensaje 404 de `login.js:13`. *(`express.static` ya está hecho: se quita de la lista.)* |
| **3.B** Códigos + email | `pickup_codes` (`randomInt`, 6 dígitos con ceros a la izquierda, reintento si choca con uno activo, HMAC con `PICKUP_CODE_SECRET`, caducidad de 7 días) creado **dentro** de la transacción del alta. Email asíncrono tras el commit → `email_notifications` (`sent` o `failed`). `POST /packages/:id/resend-notification` (código nuevo, invalida el anterior). Transporte según D5. Variables `SMTP_*`/API y `MAIL_FROM` en `config.ts` y `.env.example`. |
| **3.C** Entrega | **Primero (mañana del 8): infraestructura de tests**, porque nadie la tiene asignada y bloquea la definición de "hecho": vitest + supertest, BD de test, servicio Postgres en el CI y `npm test` real. Después, `verify-code` + `deliver` (D2) con rate limit propio y estricto, que guarda `personal_delivered_by` y `delivered_at` en el paquete. Pantalla `deliver.html`: teclear el código → `P-<id>`, nombre y ubicación → "Confirmar entrega". |

### Deuda de los sprints 1-2 que se cierra en el sprint 3
- **Tests de 2.A y 2.B** (cada autor, en cuanto 3.C deje la infraestructura).
- `GET /users`: límite siempre y no devolver nada sin `search`. `POST /packages`: rechazar destinatarios inactivos.
- **Despliegue** (dueño a decidir hoy; **fecha límite el 9 por la noche**): build con `npm ci --include=dev && npx prisma generate --config prisma7.config.ts`, pre-deploy con `prisma migrate deploy --config prisma7.config.ts` y seed de producción. Sin despliegue el 9, el 11 hay riesgo.
- README con el arranque local y la URL desplegada.
- Protección de rama en `main`.

### Orden y dependencias dentro del sprint
`migración del kickoff` → todos. `3.A` cambia `requireAuth`: hasta que entre, 3.B y 3.C siguen con el mock, y cuando entre cada uno vuelve a ejecutar el seed. `3.C` usa `hashPickupCode` de 3.B, con la interfaz acordada en el kickoff.

---

## 6. Huecos en la planificación (más allá del sprint 3)

1. **Tests sin dueño:** el plan los exige en cada bloque, pero ningún bloque monta la infraestructura. → Asignada a 3.C.
2. **Bloques "independientes" que no lo son:** 3.C depende de 3.B; 4.B (detalle, reenviar) depende de 3.B y 3.C. → Contratos de módulo en el kickoff, no solo de la API.
3. **Migraciones en paralelo:** el plan pone una migración por bloque, y con tres bloques a la vez chocan. → Una migración por sprint, al empezar.
4. **Sin "deshacer entrega":** una entrega marcada por error no se puede revertir desde la app. → Por eso es importante `verify-code` en 2 pasos (D2): recepción comprueba el nombre antes de confirmar.
5. **Contraseñas en producción:** no hay registro ni cambio de contraseña. → Aceptarlo para el MVP; el alta del personal la hace el seed con contraseñas sacadas del entorno. Decirlo en la defensa como limitación conocida.
6. **Navegación duplicada en cada HTML:** cada pantalla nueva obliga a editar el `<nav>` de todas las demás, lo que provoca conflictos en el sprint 4 (tres pantallas a la vez). → Generar el nav desde `app.js` en el sprint 3.
7. **Demo del 11 en Render gratis:** el servicio se duerme tras 15 minutos sin tráfico y tarda ~1 minuto en arrancar. → Abrirlo 5 minutos antes. Datos de demo (paquetes en varios estados) en el seed: el plan lo deja para "los tres juntos", pero hay que asignarlo dentro de un bloque del sprint 4.
8. **Sprint 4 cargado y con el control el día 11:** no deja margen para arreglar cosas. → Congelar funcionalidades el 11 por la mañana; lo que no esté, pasa al sprint 5.
9. **Observabilidad:** no hay log de peticiones; los errores solo salen por `console.error`. Para depurar en Render basta con `morgan` o un log por petición. Barato y útil.

---

## 7. Checklist de la reunión

- [ ] Demo de los sprints 1-2 (abrir `receive.html` directamente; el login aún da 404).
- [ ] Decidir D1-D5 + persona de contacto UPC + estado de la petición a IT.
- [ ] ¿Hay despliegue? Si no, ¿quién lo hace y para cuándo?
- [ ] Sorteo de 3.A / 3.B / 3.C.
- [ ] Quién hace la migración del kickoff (primera hora del 8).
- [ ] Activar la protección de rama en `main` desde ya.
