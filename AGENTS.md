# AGENTS.md

Gestión de paquetes de la recepción de EDEM (proyecto de curso, en español).

## Contexto
- `plan_aplicacion.md` es el documento de diseño de referencia (arquitectura, flujo, API, modelo de datos, reparto por sprints). Léelo antes de implementar y mantenlo como fuente de decisiones.
- Stack: backend Node + TypeScript (Express 5, Prisma 7, zod) con capas `routes → controllers → services → repositories`; PostgreSQL en Docker (`docker-compose.yml`); front estático en `static/` (HTML/JS/CSS sin framework) que consume `/api/v1`.
- El repo está en construcción y crecerá: comprueba el estado real del código antes de asumir qué existe. Si el plan y el código difieren, manda el código, y avisa de la discrepancia.
- Variables de entorno en `.env` (plantilla: `.env.example`). `.env` no se sube.
- `sql/` es solo referencia; la fuente de verdad del esquema es `prisma/schema.prisma` y sus migraciones.

## Comandos y trampas
- Arranque local: `.env` a partir de `.env.example` (rellena `JWT_SECRET`, mín. 32 caracteres, y `SEED_RECEPTION_PASSWORD`, mín. 12) → `docker compose up -d db` (Postgres en el puerto de `DB_PORT`, 5432 por defecto) → `npm install` → migraciones → `npx prisma generate` → `npm run seed` → `npm run dev`. Se entra con `recepcion@paqueteria.local` y la contraseña de `SEED_RECEPTION_PASSWORD`.
- La config de Prisma está en `prisma7.config.ts` (nombre no estándar): pasa `--config prisma7.config.ts` a los comandos de Prisma. El cliente se genera en `generated/prisma` (ignorado por git): sin `prisma generate` fallan `npm run dev` y `npm run typecheck`.
- Seed: `npm run seed` (`prisma/seed-manuals.ts`, idempotente; no hay `seed` configurado en Prisma). Alta de un usuario de recepción: `npm run create-user` (no hay registro y Prisma Studio no genera el hash).
- Migraciones con índices hechos a mano (`ux_users_email_lower`, el parcial de `pickup_codes`): Prisma no los conoce, así que revisa el SQL que genere `migrate dev` antes de aplicarlo.
- Verificación: `npm run typecheck` y los scripts de `checks/` contra la API arrancada (`npx tsx checks/s3a.ts`; ver la cabecera de cada script). No corren en el CI. `npm test` aún es un placeholder.

## Convenciones
- Código, rutas de la API y nombres de BD en inglés; documentación (`.md`) y comentarios en español.
- Auth: login local (email + contraseña con Argon2id) que emite un JWT propio. **No hay registro**: los usuarios los da de alta la organización (en desarrollo, el seed). Microsoft es una integración futura y opcional que debe emitir el mismo JWT; ver `MSAL-auth-integration.md` y la sección de autenticación de `plan_aplicacion.md`. El resto de la app solo lee `req.user`.
- Datos de prueba y seeds siempre ficticios.
- Cambios a `main` por PR, con tests de lo que se construye.
