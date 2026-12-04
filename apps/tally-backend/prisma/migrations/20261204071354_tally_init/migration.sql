-- CreateEnum
CREATE TYPE "TallyAdminRole" AS ENUM ('PRIMARY', 'FINANCE');

-- CreateEnum
CREATE TYPE "TallyDepartment" AS ENUM ('MEN', 'WOMEN', 'CHILDREN', 'YOUTH', 'UNALLOCATED');

-- CreateEnum
CREATE TYPE "TallyCategory" AS ENUM ('GENERAL', 'ADOPT_SECTION', 'ADOPT_SCREEN', 'FIFTY_PERSON_CHALLENGE', 'HUNDRED_PERSON_CHALLENGE', 'INDIVIDUAL_GROUP', 'PLEDGE_PAYMENT');

-- CreateEnum
CREATE TYPE "TallyContributionStatus" AS ENUM ('VERIFIED', 'VOIDED');

-- CreateEnum
CREATE TYPE "TallyContributionSource" AS ENUM ('MANUAL', 'IMPORT');

-- CreateEnum
CREATE TYPE "TallyPledgeStatus" AS ENUM ('OPEN', 'PARTIAL', 'FULFILLED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "TallyImportBatchStatus" AS ENUM ('STAGED', 'COMMITTED', 'DISCARDED');

-- CreateEnum
CREATE TYPE "TallyImportRowStatus" AS ENUM ('NEW', 'DUPLICATE', 'IGNORED', 'INVALID');

-- CreateEnum
CREATE TYPE "TallyRequestStatus" AS ENUM ('PENDING', 'MATCHED', 'REJECTED');

-- CreateEnum
CREATE TYPE "TallyInquiryStatus" AS ENUM ('NEW', 'READ', 'RESOLVED');

-- CreateTable
CREATE TABLE "tally_admins" (
    "id" TEXT NOT NULL,
    "fullName" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "password" TEXT NOT NULL,
    "role" "TallyAdminRole" NOT NULL DEFAULT 'FINANCE',
    "isPrimary" BOOLEAN NOT NULL DEFAULT false,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "mustChangePassword" BOOLEAN NOT NULL DEFAULT true,
    "tokenVersion" INTEGER NOT NULL DEFAULT 0,
    "failedLoginAttempts" INTEGER NOT NULL DEFAULT 0,
    "lockedUntil" TIMESTAMP(3),
    "otpCode" TEXT,
    "otpExpiry" TIMESTAMP(3),
    "otpAttempts" INTEGER NOT NULL DEFAULT 0,
    "inviteTokenHash" TEXT,
    "inviteExpiry" TIMESTAMP(3),
    "deactivatedAt" TIMESTAMP(3),
    "createdByAdminId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "tally_admins_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tally_campaigns" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL DEFAULT 'led-display',
    "name" TEXT NOT NULL DEFAULT 'Crater LED Display Mission',
    "targetAmount" DECIMAL(12,2) NOT NULL DEFAULT 956000,
    "milestonePercent" INTEGER NOT NULL DEFAULT 35,
    "milestoneDeadline" TIMESTAMP(3),
    "paybill" TEXT NOT NULL DEFAULT '856121',
    "accountReference" TEXT NOT NULL DEFAULT 'Panel-26',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "tally_campaigns_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tally_contributions" (
    "id" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "transactionCode" TEXT NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "transactionDate" TIMESTAMP(3) NOT NULL,
    "recordedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "category" "TallyCategory" NOT NULL DEFAULT 'GENERAL',
    "department" "TallyDepartment" NOT NULL DEFAULT 'UNALLOCATED',
    "contributorName" TEXT,
    "contributorPhone" TEXT,
    "isAnonymous" BOOLEAN NOT NULL DEFAULT false,
    "notes" TEXT,
    "status" "TallyContributionStatus" NOT NULL DEFAULT 'VERIFIED',
    "source" "TallyContributionSource" NOT NULL DEFAULT 'MANUAL',
    "voidReason" TEXT,
    "voidedAt" TIMESTAMP(3),
    "voidedById" TEXT,
    "recordedById" TEXT NOT NULL,
    "importBatchId" TEXT,
    "pledgeId" TEXT,

    CONSTRAINT "tally_contributions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tally_sponsorship_units" (
    "id" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "screen" INTEGER NOT NULL,
    "label" TEXT NOT NULL,
    "targetAmount" DECIMAL(12,2) NOT NULL DEFAULT 119500,
    "sponsorName" TEXT,
    "isAnonymous" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "tally_sponsorship_units_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tally_sponsorship_allocations" (
    "id" TEXT NOT NULL,
    "contributionId" TEXT NOT NULL,
    "unitId" TEXT NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tally_sponsorship_allocations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tally_pledges" (
    "id" TEXT NOT NULL,
    "pledgerName" TEXT NOT NULL,
    "phone" TEXT,
    "amount" DECIMAL(12,2) NOT NULL,
    "department" "TallyDepartment" NOT NULL DEFAULT 'UNALLOCATED',
    "dueDate" TIMESTAMP(3),
    "status" "TallyPledgeStatus" NOT NULL DEFAULT 'OPEN',
    "notes" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "tally_pledges_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tally_import_batches" (
    "id" TEXT NOT NULL,
    "filename" TEXT NOT NULL,
    "fileType" TEXT NOT NULL,
    "fileHash" TEXT NOT NULL,
    "status" "TallyImportBatchStatus" NOT NULL DEFAULT 'STAGED',
    "totalRows" INTEGER NOT NULL DEFAULT 0,
    "newRows" INTEGER NOT NULL DEFAULT 0,
    "duplicateRows" INTEGER NOT NULL DEFAULT 0,
    "ignoredRows" INTEGER NOT NULL DEFAULT 0,
    "invalidRows" INTEGER NOT NULL DEFAULT 0,
    "importedById" TEXT NOT NULL,
    "committedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tally_import_batches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tally_import_rows" (
    "id" TEXT NOT NULL,
    "batchId" TEXT NOT NULL,
    "rowNumber" INTEGER NOT NULL,
    "transactionCode" TEXT,
    "amount" DECIMAL(12,2),
    "transactionDate" TIMESTAMP(3),
    "reference" TEXT,
    "payerDetails" TEXT,
    "status" "TallyImportRowStatus" NOT NULL,
    "reason" TEXT,
    "contributionId" TEXT,

    CONSTRAINT "tally_import_rows_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tally_verification_requests" (
    "id" TEXT NOT NULL,
    "contributorName" TEXT,
    "transactionCode" TEXT NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "category" TEXT,
    "contact" TEXT,
    "status" "TallyRequestStatus" NOT NULL DEFAULT 'PENDING',
    "matchedContributionId" TEXT,
    "reviewedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tally_verification_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tally_updates" (
    "id" TEXT NOT NULL,
    "weekEnding" TIMESTAMP(3) NOT NULL,
    "title" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "milestone" TEXT,
    "isPublished" BOOLEAN NOT NULL DEFAULT false,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "tally_updates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tally_weekly_reports" (
    "id" TEXT NOT NULL,
    "weekEnding" TIMESTAMP(3) NOT NULL,
    "snapshot" JSONB NOT NULL,
    "pdfUrl" TEXT,
    "generatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tally_weekly_reports_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tally_inquiries" (
    "id" TEXT NOT NULL,
    "fullName" TEXT NOT NULL,
    "email" TEXT,
    "phone" TEXT,
    "subject" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "status" "TallyInquiryStatus" NOT NULL DEFAULT 'NEW',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tally_inquiries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tally_audit_logs" (
    "id" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "entity" TEXT NOT NULL,
    "entityId" TEXT,
    "details" TEXT,
    "ip" TEXT,
    "userId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tally_audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "tally_admins_email_key" ON "tally_admins"("email");

-- CreateIndex
CREATE UNIQUE INDEX "tally_campaigns_slug_key" ON "tally_campaigns"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "tally_contributions_transactionCode_key" ON "tally_contributions"("transactionCode");

-- CreateIndex
CREATE INDEX "tally_contributions_transactionDate_idx" ON "tally_contributions"("transactionDate");

-- CreateIndex
CREATE INDEX "tally_contributions_status_department_idx" ON "tally_contributions"("status", "department");

-- CreateIndex
CREATE INDEX "tally_contributions_pledgeId_idx" ON "tally_contributions"("pledgeId");

-- CreateIndex
CREATE UNIQUE INDEX "tally_sponsorship_units_number_key" ON "tally_sponsorship_units"("number");

-- CreateIndex
CREATE UNIQUE INDEX "tally_sponsorship_allocations_contributionId_unitId_key" ON "tally_sponsorship_allocations"("contributionId", "unitId");

-- CreateIndex
CREATE UNIQUE INDEX "tally_import_batches_fileHash_key" ON "tally_import_batches"("fileHash");

-- CreateIndex
CREATE INDEX "tally_import_rows_batchId_status_idx" ON "tally_import_rows"("batchId", "status");

-- CreateIndex
CREATE INDEX "tally_verification_requests_status_idx" ON "tally_verification_requests"("status");

-- CreateIndex
CREATE UNIQUE INDEX "tally_weekly_reports_weekEnding_key" ON "tally_weekly_reports"("weekEnding");

-- CreateIndex
CREATE INDEX "tally_audit_logs_createdAt_idx" ON "tally_audit_logs"("createdAt");

-- AddForeignKey
ALTER TABLE "tally_admins" ADD CONSTRAINT "tally_admins_createdByAdminId_fkey" FOREIGN KEY ("createdByAdminId") REFERENCES "tally_admins"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tally_contributions" ADD CONSTRAINT "tally_contributions_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "tally_campaigns"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tally_contributions" ADD CONSTRAINT "tally_contributions_voidedById_fkey" FOREIGN KEY ("voidedById") REFERENCES "tally_admins"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tally_contributions" ADD CONSTRAINT "tally_contributions_recordedById_fkey" FOREIGN KEY ("recordedById") REFERENCES "tally_admins"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tally_contributions" ADD CONSTRAINT "tally_contributions_importBatchId_fkey" FOREIGN KEY ("importBatchId") REFERENCES "tally_import_batches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tally_contributions" ADD CONSTRAINT "tally_contributions_pledgeId_fkey" FOREIGN KEY ("pledgeId") REFERENCES "tally_pledges"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tally_sponsorship_units" ADD CONSTRAINT "tally_sponsorship_units_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "tally_campaigns"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tally_sponsorship_allocations" ADD CONSTRAINT "tally_sponsorship_allocations_contributionId_fkey" FOREIGN KEY ("contributionId") REFERENCES "tally_contributions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tally_sponsorship_allocations" ADD CONSTRAINT "tally_sponsorship_allocations_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "tally_sponsorship_units"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tally_pledges" ADD CONSTRAINT "tally_pledges_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "tally_admins"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tally_import_batches" ADD CONSTRAINT "tally_import_batches_importedById_fkey" FOREIGN KEY ("importedById") REFERENCES "tally_admins"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tally_import_rows" ADD CONSTRAINT "tally_import_rows_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "tally_import_batches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tally_audit_logs" ADD CONSTRAINT "tally_audit_logs_userId_fkey" FOREIGN KEY ("userId") REFERENCES "tally_admins"("id") ON DELETE SET NULL ON UPDATE CASCADE;
