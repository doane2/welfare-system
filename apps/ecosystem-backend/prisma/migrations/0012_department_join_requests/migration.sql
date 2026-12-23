CREATE TABLE IF NOT EXISTS "DepartmentJoinRequest" ("id" TEXT NOT NULL PRIMARY KEY, "departmentId" TEXT NOT NULL, "memberId" TEXT NOT NULL,
  "note" TEXT, "status" TEXT NOT NULL DEFAULT 'PENDING', "decidedById" TEXT, "decidedAt" TIMESTAMP(3), "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE INDEX IF NOT EXISTS "DepartmentJoinRequest_departmentId_status_idx" ON "DepartmentJoinRequest"("departmentId", "status");
CREATE INDEX IF NOT EXISTS "DepartmentJoinRequest_memberId_idx" ON "DepartmentJoinRequest"("memberId");