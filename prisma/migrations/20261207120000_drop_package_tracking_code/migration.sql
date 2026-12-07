-- Se elimina el nº de seguimiento del transportista: el paquete se identifica por su id (P-<id>).

-- AlterTable
ALTER TABLE "packages" DROP COLUMN "tracking_code";
