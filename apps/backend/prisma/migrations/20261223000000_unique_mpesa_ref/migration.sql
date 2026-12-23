CREATE UNIQUE INDEX IF NOT EXISTS "Payment_mpesaRef_key" ON "Payment"("mpesaRef");
DROP INDEX IF EXISTS "Payment_mpesaRef_idx";
