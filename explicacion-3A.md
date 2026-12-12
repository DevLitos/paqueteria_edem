# Qué se ha hecho en 3.A (explicado para aprender)

## La idea en una frase
Antes la app **fingía** que había alguien logueado (el "mock"). Ahora hay **login de verdad**: email + contraseña → el servidor te da un **token** → con ese token haces el resto de peticiones.

## El flujo
```
1. Login:   POST /auth/login { email, password }
            → el servidor comprueba la contraseña → devuelve { token }
2. El front guarda el token y lo manda en cada petición:
            Authorization: Bearer <token>
3. requireAuth (en cada petición protegida):
            verifica el token → busca al usuario en la BD → ¿activo y de recepción?
            sí → deja req.user y sigue · no → 401 / 403
```

## Las piezas nuevas

| Archivo | Qué hace | Por qué |
|---|---|---|
| `services/password.ts` | Guarda las contraseñas como **hash Argon2id** y las verifica | Nunca se guarda la contraseña en claro: si roban la BD, no pueden leerlas |
| `services/token.service.ts` | **Firma** y **verifica** el JWT | Un solo sitio para esto; Microsoft lo reutilizará en el futuro |
| `auth/jwt.provider.ts` | Lee el token de la cabecera, lo verifica y **recarga el usuario de la BD** | Si das de baja a alguien, deja de entrar en la siguiente petición, no cuando caduque el token |
| `auth/reception-access.ts` | La regla: **activo + `is_reception`** | Está en un solo sitio y la usan el login y cada petición |
| `services/auth.service.ts` | La lógica del login | Ver "trucos de seguridad" abajo |
| `middlewares/rate-limit.ts` | Máximo de intentos de login fallidos por IP (10 cada 15 min) y 100 peticiones/min en la API | Evita que alguien pruebe contraseñas a lo bestia (fuerza bruta) |
| `middlewares/validate.ts` + `schemas/auth.schema.ts` | Valida el body del login con zod (email válido, en minúsculas) | Los datos malos se rechazan con 400 antes de llegar al servicio |
| Migración `users_email_lower_unique` | Email único **sin distinguir mayúsculas** | Que no puedan existir `Ana@x.com` y `ana@x.com` a la vez |
| `seed-manuals.ts` | Crea usuarios de recepción con contraseña (la lee de `.env`) | Para poder entrar en local. La contraseña nunca va al repo |
| `prisma/create-user.ts` | Crear un usuario de recepción desde la terminal | No hay registro en la app |
| `app.ts` | `helmet`, `trust proxy`, 404 en JSON | Ver abajo |
| `checks/` | Scripts que prueban todo contra la API arrancada | Son los "tests" del bloque |

Se **borraron**: el proveedor mock, `POST /auth/mock-login` y `DEMO_USER_EMAIL`.

## Conceptos clave

**Hash de contraseña.** Una función de un solo sentido: de la contraseña sale el hash, pero del hash no se puede volver a la contraseña. Para comprobar un login, se vuelve a calcular y se compara. Argon2id es lento **a propósito**, para que probar millones de contraseñas cueste mucho.

**JWT (JSON Web Token).** Un texto firmado con un secreto (`JWT_SECRET`) que solo conoce el servidor. Lleva dentro `sub` (el id del usuario) y cuándo caduca. Si alguien lo modifica, la firma deja de cuadrar y se rechaza. **No va cifrado**: cualquiera puede leerlo, por eso solo lleva el id y nada privado.

**401 vs 403.**
- **401**: no sé quién eres (sin token, token falso o caducado, contraseña mala).
- **403**: sé quién eres, pero no puedes entrar (de baja o no eres de recepción).

## Trucos de seguridad del login

1. **Mismo mensaje siempre.** Contraseña mala y email inexistente responden igual (`Invalid credentials`). Así no se puede averiguar qué emails existen.
2. **Mismo tiempo siempre (`DUMMY_HASH`).** Si el email no existe, se verifica igualmente contra un hash falso. Si no, la respuesta rápida delataría que el email no existe.
3. **El 403 solo tras la contraseña correcta.** Si no, cualquiera podría saber quién es de recepción sin saber su contraseña.
4. **Algoritmo fijado (`HS256`).** Se rechazan tokens con `alg: none` (un ataque clásico: un token "sin firma").

## Lo de `app.ts`
- **helmet**: añade cabeceras de seguridad al navegador (por ejemplo, solo ejecutar scripts del propio servidor) y quita `X-Powered-By: Express`, que regala información.
- **trust proxy**: en Render todas las peticiones llegan a través de un proxy. Sin esto, el rate limit vería a todo el mundo como una sola IP y bloquearía a todos a la vez.
- **404 en JSON**: una ruta de la API que no existe responde `{ "error": ... }` en vez de una página HTML.

## Variables nuevas en `.env`
| Variable | Para qué |
|---|---|
| `AUTH_MODE=local` | Login con email y contraseña (`microsoft` = futuro, hoy 501) |
| `JWT_SECRET` | Secreto con el que se firman los tokens (mín. 32 caracteres) |
| `JWT_TTL_MINUTES` | Cuánto dura la sesión (15 por defecto) |
| `LOGIN_RATE_LIMIT_MAX` | Intentos fallidos de login por IP (10) |
| `TRUST_PROXY` | 0 en local, 1 en Render |
| `SEED_RECEPTION_PASSWORD` | Contraseña de los usuarios de recepción del seed |
