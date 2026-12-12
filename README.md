# paqueteria_edem
Gestión de paquetes de la recepción de EDEM

## Arranque local

1. Copia `.env.example` a `.env` y rellena:
   - `JWT_SECRET` (mínimo 32 caracteres): `node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"`
   - `SEED_RECEPTION_PASSWORD` (mínimo 12 caracteres): contraseña de los usuarios de recepción del seed.
2. Levanta la BD: `docker compose up -d db`
3. Instala y prepara:
   ```bash
   npm install
   npx prisma migrate dev --config prisma7.config.ts
   npx prisma generate --config prisma7.config.ts
   npm run seed
   ```
4. Arranca: `npm run dev` y abre `http://localhost:3000`.
5. Entra con `recepcion@paqueteria.local` y la contraseña de `SEED_RECEPTION_PASSWORD`.

Para dar de alta otro usuario de recepción: `npm run create-user` (no hay registro en la app).

## Verificación

- `npm run typecheck`
- Con la API arrancada, los scripts de `checks/` (instrucciones en la cabecera de cada uno), por ejemplo `npx tsx checks/s3a.ts`.

Diseño y reparto por sprints: `plan_aplicacion.md`.
