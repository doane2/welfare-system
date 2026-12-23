ALTER TABLE "ecosystem"."DutyAssignment" ADD COLUMN "swapNote" TEXT;
CREATE TABLE "ecosystem"."Unavailability" ("id" TEXT PRIMARY KEY, "memberId" TEXT NOT NULL, "fromDate" DATE NOT NULL, "toDate" DATE NOT NULL, "reason" TEXT, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE INDEX "Unavailability_memberId_idx" ON "ecosystem"."Unavailability"("memberId");