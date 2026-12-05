# AGENTS.md

Gestión de paquetes de la recepción de EDEM (proyecto de curso, en español).

## Contexto
- `plan_aplicacion.md` es el documento de diseño de referencia (arquitectura, flujo, API, modelo de datos, reparto por sprints). Léelo antes de implementar y mantenlo como fuente de decisiones.
- Stack: backend Node + TypeScript (Express 5, Prisma 7, zod) con capas `routes → controllers → services → repositories`; PostgreSQL en Docker (`docker-compose.yml`); front estático en `static/` (HTML/JS/CSS sin framework) que consume `/api/v1`.
- El repo está en construcción y crecerá: comprueba el estado real del código antes de asumir qué existe. Si el plan y el código difieren, manda el código, y avisa de la discrepancia.
- Variables de entorno en `.env` (plantilla: `.env.example`). `.env` no se sube.
- `sql/` es solo referencia; la fuente de verdad del esquema es `prisma/schema.prisma` y sus migraciones.

## Comandos y trampas
- Arranque local: `.env` a partir de `.env.example` → `docker compose up -d db` (Postgres en el puerto 5433) → `npm install` → migraciones → `npx prisma generate` → `npm run dev`.
- La config de Prisma está en `prisma7.config.ts` (nombre no estándar): pasa `--config prisma7.config.ts` a los comandos de Prisma. El cliente se genera en `generated/prisma` (ignorado por git): sin `prisma generate` fallan `npm run dev` y `npm run typecheck`.
- Seed: `npx tsx prisma/seed-manuals.ts` (no hay script de npm ni `seed` configurado en Prisma).
- `npm run typecheck` es la única verificación que existe; `npm test` aún es un placeholder.

## Convenciones
- Código, rutas de la API y nombres de BD en inglés; documentación (`.md`) y comentarios en español.
- Auth: login local (email + contraseña con Argon2id) que emite un JWT propio. **No hay registro**: los usuarios los da de alta la organización (en desarrollo, el seed). Microsoft es una integración futura y opcional que debe emitir el mismo JWT; ver `MSAL-auth-integration.md` y la sección de autenticación de `plan_aplicacion.md`. El resto de la app solo lee `req.user`.
- Datos de prueba y seeds siempre ficticios.
- Cambios a `main` por PR, con tests de lo que se construye.
