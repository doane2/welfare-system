-- AlterTable
ALTER TABLE "tally_verification_requests" ADD COLUMN     "rejectReason" TEXT,
ADD COLUMN     "reviewedAt" TIMESTAMP(3);
