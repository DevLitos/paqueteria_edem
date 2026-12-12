-- CreateIndex
CREATE INDEX "packages_owner_id_received_at_idx" ON "packages"("owner_id", "received_at" DESC);

-- CreateIndex
CREATE INDEX "packages_received_at_idx" ON "packages"("received_at" DESC);
