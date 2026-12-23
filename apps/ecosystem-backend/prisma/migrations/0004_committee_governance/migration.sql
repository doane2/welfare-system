-- Governance v2: committee description, confidentiality, archive, default term; seat position on role assignments.
-- Additive only. No data is changed or removed.
ALTER TABLE "Committee"
  ADD COLUMN "description" TEXT,
  ADD COLUMN "isConfidential" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "archivedAt" TIMESTAMP(3),
  ADD COLUMN "archiveReason" TEXT,
  ADD COLUMN "termMonths" INTEGER NOT NULL DEFAULT 12;

ALTER TABLE "RoleAssignment" ADD COLUMN "position" TEXT;
