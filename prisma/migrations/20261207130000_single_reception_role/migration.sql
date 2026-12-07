-- Un solo rol: recepción. Sustituye is_admin por is_reception.
ALTER TABLE "users" ADD COLUMN "is_reception" BOOLEAN NOT NULL DEFAULT false;

-- Quien era admin (el usuario de demo del seed) operaba la app: conserva el acceso.
UPDATE "users" SET "is_reception" = true WHERE "is_admin" = true;

ALTER TABLE "users" DROP COLUMN "is_admin";
