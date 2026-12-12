-- Email único sin distinguir mayúsculas (plan, sección 3).

-- 1) Normaliza los emails existentes. Si hubiera dos que solo difieren en mayúsculas,
--    este UPDATE falla (los dos pasarían a ser iguales y ux_users_email, el índice exacto,
--    lo impide): es lo que queremos, porque hay que resolverlo a mano antes de seguir.
UPDATE "users" SET "email" = lower("email") WHERE "email" <> lower("email");

-- 2) Índice único por expresión. Se mantiene ux_users_email (exacto) porque Prisma lo
--    necesita en schema.prisma para findUnique/upsert por email. Prisma no sabe expresar
--    este índice: vive solo en la migración.
CREATE UNIQUE INDEX "ux_users_email_lower" ON "users" (lower("email"));
