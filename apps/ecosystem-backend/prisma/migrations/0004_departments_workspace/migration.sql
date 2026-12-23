-- 0004_departments_workspace: feature 3.3 Departmental Management

CREATE TYPE "DepartmentRole" AS ENUM ('LEADER', 'ASSISTANT_LEADER', 'SECRETARY', 'TREASURER', 'COMMITTEE_MEMBER', 'MEMBER');
CREATE TYPE "WorkItemStatus" AS ENUM ('NOT_STARTED', 'IN_PROGRESS', 'DONE', 'BLOCKED', 'CANCELLED');

-- Department profile fields
ALTER TABLE "Department"
  ADD COLUMN "slug" TEXT,
  ADD COLUMN "color" TEXT,
  ADD COLUMN "icon" TEXT,
  ADD COLUMN "mission" TEXT,
  ADD COLUMN "isSeeded" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "sortOrder" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "archivedAt" TIMESTAMP(3),
  ADD COLUMN "archiveReason" TEXT;
UPDATE "Department" SET "slug" = trim(both '-' from regexp_replace(lower("name"), '[^a-z0-9]+', '-', 'g'));
CREATE UNIQUE INDEX "Department_slug_key" ON "Department"("slug");

-- Roster roles
ALTER TABLE "DepartmentMember"
  ADD COLUMN "role" "DepartmentRole" NOT NULL DEFAULT 'MEMBER',
  ADD COLUMN "leftReason" TEXT,
  ADD COLUMN "addedById" TEXT;
-- close accidental duplicate active rows before the unique guard
UPDATE "DepartmentMember" a SET "leftAt" = CURRENT_TIMESTAMP, "leftReason" = 'Duplicate row closed by migration'
WHERE a."leftAt" IS NULL AND EXISTS (
  SELECT 1 FROM "DepartmentMember" b
  WHERE b."departmentId" = a."departmentId" AND b."memberId" = a."memberId" AND b."leftAt" IS NULL
    AND (b."joinedAt" > a."joinedAt" OR (b."joinedAt" = a."joinedAt" AND b."id" > a."id")));
CREATE INDEX "DepartmentMember_departmentId_role_idx" ON "DepartmentMember"("departmentId", "role");
CREATE UNIQUE INDEX "DepartmentMember_one_active_member" ON "DepartmentMember"("departmentId", "memberId") WHERE "leftAt" IS NULL;
CREATE UNIQUE INDEX "DepartmentMember_one_active_seat" ON "DepartmentMember"("departmentId", "role") WHERE "leftAt" IS NULL AND "role" IN ('LEADER', 'ASSISTANT_LEADER');

CREATE TABLE "DepartmentMemberHistory" (
    "id" TEXT NOT NULL,
    "departmentId" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "fromRole" "DepartmentRole",
    "toRole" "DepartmentRole",
    "reason" TEXT,
    "byId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "DepartmentMemberHistory_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "WorkObjective" (
    "id" TEXT NOT NULL,
    "departmentId" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "status" "WorkItemStatus" NOT NULL DEFAULT 'NOT_STARTED',
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "archivedAt" TIMESTAMP(3),
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "WorkObjective_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "WorkMilestone" (
    "id" TEXT NOT NULL,
    "objectiveId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "dueOn" DATE NOT NULL,
    "status" "WorkItemStatus" NOT NULL DEFAULT 'NOT_STARTED',
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "WorkMilestone_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "WorkActivity" (
    "id" TEXT NOT NULL,
    "departmentId" TEXT NOT NULL,
    "objectiveId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "venue" TEXT,
    "startsOn" DATE NOT NULL,
    "endsOn" DATE,
    "status" "WorkItemStatus" NOT NULL DEFAULT 'NOT_STARTED',
    "progress" INTEGER NOT NULL DEFAULT 0,
    "completedAt" TIMESTAMP(3),
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "WorkActivity_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "DepartmentMemberHistory_departmentId_createdAt_idx" ON "DepartmentMemberHistory"("departmentId", "createdAt");
CREATE INDEX "DepartmentMemberHistory_memberId_idx" ON "DepartmentMemberHistory"("memberId");
CREATE INDEX "WorkObjective_departmentId_year_idx" ON "WorkObjective"("departmentId", "year");
CREATE INDEX "WorkMilestone_objectiveId_dueOn_idx" ON "WorkMilestone"("objectiveId", "dueOn");
CREATE INDEX "WorkActivity_departmentId_startsOn_idx" ON "WorkActivity"("departmentId", "startsOn");
CREATE INDEX "WorkActivity_objectiveId_idx" ON "WorkActivity"("objectiveId");

ALTER TABLE "DepartmentMemberHistory" ADD CONSTRAINT "DepartmentMemberHistory_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "DepartmentMemberHistory" ADD CONSTRAINT "DepartmentMemberHistory_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "Member"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "WorkObjective" ADD CONSTRAINT "WorkObjective_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "WorkMilestone" ADD CONSTRAINT "WorkMilestone_objectiveId_fkey" FOREIGN KEY ("objectiveId") REFERENCES "WorkObjective"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "WorkActivity" ADD CONSTRAINT "WorkActivity_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "WorkActivity" ADD CONSTRAINT "WorkActivity_objectiveId_fkey" FOREIGN KEY ("objectiveId") REFERENCES "WorkObjective"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Carry the old flat work-plan rows into the new structure (objective + optional activity)
INSERT INTO "WorkObjective" ("id", "departmentId", "year", "title", "status", "createdById", "createdAt", "updatedAt")
SELECT 'wp-' || "id", "departmentId", "year", "objective",
  (CASE WHEN "progress" >= 100 THEN 'DONE' WHEN "progress" > 0 THEN 'IN_PROGRESS' ELSE 'NOT_STARTED' END)::"WorkItemStatus",
  'migration', "createdAt", CURRENT_TIMESTAMP
FROM "WorkPlanItem";
INSERT INTO "WorkActivity" ("id", "departmentId", "objectiveId", "title", "startsOn", "status", "progress", "createdById", "createdAt", "updatedAt")
SELECT 'wpa-' || "id", "departmentId", 'wp-' || "id", "activity", COALESCE("dueOn", make_date("year", 1, 1)),
  (CASE WHEN "progress" >= 100 THEN 'DONE' WHEN "progress" > 0 THEN 'IN_PROGRESS' ELSE 'NOT_STARTED' END)::"WorkItemStatus",
  LEAST("progress", 100), 'migration', "createdAt", CURRENT_TIMESTAMP
FROM "WorkPlanItem" WHERE "activity" IS NOT NULL AND "activity" <> '';