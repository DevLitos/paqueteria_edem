-- Se elimina la tabla de eventos: sin deshacer entrega ni correcciones, el ciclo de vida
-- (stored -> delivered) cabe en las columnas de "packages" (received_at, personal_receptor_id,
-- delivered_at, personal_delivered_by).

-- DropForeignKey
ALTER TABLE "package_events" DROP CONSTRAINT "package_events_package_id_fkey";

-- DropForeignKey
ALTER TABLE "package_events" DROP CONSTRAINT "package_events_user_id_fkey";

-- DropTable
DROP TABLE "package_events";

-- DropEnum
DROP TYPE "package_event_type";
