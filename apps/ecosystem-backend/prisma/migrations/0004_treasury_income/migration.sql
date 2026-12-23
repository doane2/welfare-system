CREATE TABLE ecosystem."Income" (
  "id" TEXT PRIMARY KEY, "receivedOn" DATE NOT NULL, "category" TEXT NOT NULL, "description" TEXT,
  "amount" DECIMAL(12,2) NOT NULL CHECK ("amount" > 0), "method" ecosystem."PaymentMethod" NOT NULL,
  "reference" TEXT NOT NULL, "recordedById" TEXT NOT NULL, "voidReason" TEXT, "voidedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "Income_live_reference" ON ecosystem."Income" ("reference") WHERE "voidedAt" IS NULL;
CREATE TRIGGER income_no_delete BEFORE DELETE ON ecosystem."Income" FOR EACH ROW EXECUTE FUNCTION ecosystem.forbid_change();