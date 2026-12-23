-- Member giving: manual M-Pesa entries
ALTER TABLE "CellContribution" ADD COLUMN "mpesaCode" TEXT;
ALTER TABLE "CellContribution" ADD COLUMN "payerPhone" TEXT;
ALTER TABLE "CellContribution" ADD COLUMN "selfRecorded" BOOLEAN NOT NULL DEFAULT false;
CREATE UNIQUE INDEX "CellContribution_mpesaCode_key" ON "CellContribution"("mpesaCode");