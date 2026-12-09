-- Quitamos la unicidad global sobre code_hash
DROP INDEX "pickup_codes_code_hash_key";

-- Unicidad solo entre códigos no usados (plan, sección 3B)
CREATE UNIQUE INDEX "pickup_codes_code_hash_unused_key"
  ON "pickup_codes" ("code_hash") WHERE "used_at" IS NULL;

-- Índice normal para buscar también códigos usados o caducados
CREATE INDEX "pickup_codes_code_hash_idx" ON "pickup_codes" ("code_hash");
