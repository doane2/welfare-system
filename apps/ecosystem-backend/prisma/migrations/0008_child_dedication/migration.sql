-- Child dedication requests and records. Additive only.
CREATE TABLE ecosystem."ChildDedication" (
  "id" TEXT PRIMARY KEY, "requestNo" TEXT NOT NULL, "memberId" TEXT, "childName" TEXT NOT NULL, "childDob" DATE NOT NULL,
  "childGender" TEXT, "fatherName" TEXT, "motherName" TEXT, "guardianName" TEXT, "guardianPhone" TEXT, "guardianEmail" TEXT,
  "preferredOn" DATE, "notes" TEXT, "status" TEXT NOT NULL DEFAULT 'REQUESTED', "scheduledOn" DATE, "place" TEXT, "officiant" TEXT,
  "decisionNote" TEXT, "decidedById" TEXT, "decidedAt" TIMESTAMP(3), "completedAt" TIMESTAMP(3), "recordedById" TEXT,
  "bySelf" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "dedication_status" CHECK ("status" IN ('REQUESTED', 'APPROVED', 'REJECTED', 'COMPLETED', 'CANCELLED'))
);
CREATE UNIQUE INDEX "ChildDedication_requestNo_key" ON ecosystem."ChildDedication"("requestNo");
CREATE INDEX "ChildDedication_status_idx" ON ecosystem."ChildDedication"("status");
CREATE INDEX "ChildDedication_memberId_idx" ON ecosystem."ChildDedication"("memberId");