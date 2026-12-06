-- CreateEnum
CREATE TYPE "package_event_type" AS ENUM ('received');

-- CreateTable
CREATE TABLE "package_events" (
    "id" SERIAL NOT NULL,
    "package_id" INTEGER NOT NULL,
    "type" "package_event_type" NOT NULL,
    "user_id" INTEGER NOT NULL,
    "detail" JSONB,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "package_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "package_events_package_id_idx" ON "package_events"("package_id");

-- AddForeignKey
ALTER TABLE "package_events" ADD CONSTRAINT "package_events_package_id_fkey" FOREIGN KEY ("package_id") REFERENCES "packages"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "package_events" ADD CONSTRAINT "package_events_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
