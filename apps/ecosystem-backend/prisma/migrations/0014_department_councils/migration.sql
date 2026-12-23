ALTER TABLE "ChurchOffice" ADD COLUMN IF NOT EXISTS "title" TEXT;

CREATE TABLE IF NOT EXISTS "DepartmentCouncil" ("id" TEXT NOT NULL PRIMARY KEY, "departmentId" TEXT NOT NULL, "leaderMemberId" TEXT NOT NULL,
  "createdById" TEXT NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "sentAt" TIMESTAMP(3), "archivedAt" TIMESTAMP(3), "archiveReason" TEXT);
CREATE UNIQUE INDEX IF NOT EXISTS "DepartmentCouncil_one_active" ON "DepartmentCouncil"("departmentId") WHERE "archivedAt" IS NULL;

CREATE TABLE IF NOT EXISTS "DepartmentCouncilMember" ("id" TEXT NOT NULL PRIMARY KEY,
  "councilId" TEXT NOT NULL REFERENCES "DepartmentCouncil"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "memberId" TEXT, "visitorName" TEXT, "visitorPhone" TEXT, "title" TEXT, "addedById" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "removedAt" TIMESTAMP(3), "removeReason" TEXT);
CREATE INDEX IF NOT EXISTS "DepartmentCouncilMember_councilId_idx" ON "DepartmentCouncilMember"("councilId");
