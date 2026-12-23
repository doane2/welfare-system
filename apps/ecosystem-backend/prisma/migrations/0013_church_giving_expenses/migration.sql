ALTER TYPE "PaymentRoute" ADD VALUE IF NOT EXISTS 'CHURCH';

ALTER TABLE "StkRequest" ALTER COLUMN "cellId" DROP NOT NULL;
ALTER TABLE "StkRequest" ADD COLUMN "fund" TEXT;

CREATE TABLE "ChurchGift" (
  "id" TEXT NOT NULL,
  "receiptNo" TEXT NOT NULL,
  "fund" TEXT NOT NULL,
  "memberId" TEXT,
  "contributorName" TEXT,
  "payerPhone" TEXT,
  "amount" DECIMAL(12,2) NOT NULL,
  "method" "PaymentMethod" NOT NULL,
  "status" "ContributionStatus" NOT NULL DEFAULT 'POSTED',
  "reference" TEXT,
  "transactionId" TEXT,
  "paidAt" TIMESTAMP(3) NOT NULL,
  "selfRecorded" BOOLEAN NOT NULL DEFAULT false,
  "recordedById" TEXT,
  "confirmedById" TEXT,
  "voidReason" TEXT,
  "voidedById" TEXT,
  "voidedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ChurchGift_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ChurchGift_receiptNo_key" ON "ChurchGift"("receiptNo");
CREATE UNIQUE INDEX "ChurchGift_reference_key" ON "ChurchGift"("reference");
CREATE UNIQUE INDEX "ChurchGift_transactionId_key" ON "ChurchGift"("transactionId");
CREATE INDEX "ChurchGift_memberId_idx" ON "ChurchGift"("memberId");
CREATE INDEX "ChurchGift_fund_paidAt_idx" ON "ChurchGift"("fund", "paidAt");
CREATE INDEX "ChurchGift_status_idx" ON "ChurchGift"("status");

CREATE TABLE "Expense" (
  "id" TEXT NOT NULL,
  "voucherNo" TEXT NOT NULL,
  "category" TEXT NOT NULL,
  "fund" TEXT NOT NULL,
  "payee" TEXT NOT NULL,
  "payeePhone" TEXT,
  "purpose" TEXT NOT NULL,
  "amount" DECIMAL(12,2) NOT NULL,
  "paye" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "shif" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "nssf" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "housing" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "method" "PaymentMethod" NOT NULL,
  "reference" TEXT NOT NULL,
  "paidOn" DATE NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'PENDING',
  "recordedById" TEXT NOT NULL,
  "approvedById" TEXT,
  "approvedAt" TIMESTAMP(3),
  "voidReason" TEXT,
  "voidedById" TEXT,
  "voidedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Expense_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "Expense_voucherNo_key" ON "Expense"("voucherNo");
CREATE INDEX "Expense_paidOn_idx" ON "Expense"("paidOn");
CREATE INDEX "Expense_status_idx" ON "Expense"("status");
