-- Section 3.8 recommended features. Additive only: nothing existing is dropped or rewritten.
ALTER TABLE ecosystem."Member" ADD COLUMN "language" TEXT NOT NULL DEFAULT 'en';
ALTER TABLE ecosystem."Member" ADD COLUMN "smsOnly" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE ecosystem."Member" ADD CONSTRAINT "member_language" CHECK ("language" IN ('en', 'sw'));
ALTER TABLE ecosystem."CellActivity" ADD COLUMN "clientId" TEXT;
CREATE UNIQUE INDEX "CellActivity_clientId_key" ON ecosystem."CellActivity"("clientId");

CREATE TABLE ecosystem."ConsentRecord" (
  "id" TEXT PRIMARY KEY, "memberId" TEXT NOT NULL, "purpose" TEXT NOT NULL, "granted" BOOLEAN NOT NULL,
  "noticeVersion" TEXT NOT NULL, "source" TEXT NOT NULL, "note" TEXT, "recordedById" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "consent_purpose" CHECK ("purpose" IN ('RECORDS', 'NOTICES', 'FOLLOW_UP'))
);
CREATE INDEX "ConsentRecord_memberId_purpose_createdAt_idx" ON ecosystem."ConsentRecord"("memberId", "purpose", "createdAt");
CREATE TRIGGER consent_locked BEFORE UPDATE OR DELETE ON ecosystem."ConsentRecord" FOR EACH ROW EXECUTE FUNCTION ecosystem.forbid_change();
INSERT INTO ecosystem."ConsentRecord" ("id", "memberId", "purpose", "granted", "noticeVersion", "source", "createdAt")
  SELECT gen_random_uuid()::text, m."id", 'RECORDS', true, '2026-12', 'REGISTER', COALESCE(m."consentAt", CURRENT_TIMESTAMP)
  FROM ecosystem."Member" m WHERE m."consentAt" IS NOT NULL;

CREATE TABLE ecosystem."DataRequest" (
  "id" TEXT PRIMARY KEY, "requestNo" TEXT NOT NULL, "memberId" TEXT NOT NULL, "type" TEXT NOT NULL, "details" TEXT,
  "status" TEXT NOT NULL DEFAULT 'OPEN', "response" TEXT, "handledById" TEXT, "dueAt" TIMESTAMP(3) NOT NULL,
  "completedAt" TIMESTAMP(3), "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "datareq_type" CHECK ("type" IN ('ACCESS', 'CORRECTION', 'ERASURE', 'RESTRICTION', 'WITHDRAW_CONSENT')),
  CONSTRAINT "datareq_status" CHECK ("status" IN ('OPEN', 'IN_PROGRESS', 'COMPLETED', 'REJECTED'))
);
CREATE UNIQUE INDEX "DataRequest_requestNo_key" ON ecosystem."DataRequest"("requestNo");
CREATE INDEX "DataRequest_memberId_idx" ON ecosystem."DataRequest"("memberId");
CREATE INDEX "DataRequest_status_dueAt_idx" ON ecosystem."DataRequest"("status", "dueAt");

CREATE TABLE ecosystem."MessageDelivery" (
  "id" TEXT PRIMARY KEY, "memberId" TEXT, "phone" TEXT, "email" TEXT, "kind" TEXT NOT NULL, "subject" TEXT NOT NULL,
  "body" TEXT NOT NULL, "language" TEXT NOT NULL DEFAULT 'en', "status" TEXT NOT NULL DEFAULT 'PENDING',
  "attempts" INTEGER NOT NULL DEFAULT 0, "error" TEXT, "relatedType" TEXT, "relatedId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "sentAt" TIMESTAMP(3),
  CONSTRAINT "delivery_status" CHECK ("status" IN ('PENDING', 'SENT', 'FAILED', 'SKIPPED'))
);
CREATE INDEX "MessageDelivery_status_createdAt_idx" ON ecosystem."MessageDelivery"("status", "createdAt");
CREATE INDEX "MessageDelivery_memberId_idx" ON ecosystem."MessageDelivery"("memberId");

CREATE TABLE ecosystem."ReconciliationRun" (
  "id" TEXT PRIMARY KEY, "kind" TEXT NOT NULL, "fileName" TEXT NOT NULL, "fileSha256" TEXT NOT NULL,
  "periodStart" TIMESTAMP(3), "periodEnd" TIMESTAMP(3), "rows" INTEGER NOT NULL, "newItems" INTEGER NOT NULL,
  "recorded" INTEGER NOT NULL, "missing" INTEGER NOT NULL, "mismatched" INTEGER NOT NULL, "duplicates" INTEGER NOT NULL,
  "statementTotal" DECIMAL(14, 2) NOT NULL, "systemTotal" DECIMAL(14, 2) NOT NULL, "summary" JSONB NOT NULL,
  "createdById" TEXT NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "ReconciliationRun_createdAt_idx" ON ecosystem."ReconciliationRun"("createdAt");
CREATE INDEX "ReconciliationRun_fileSha256_idx" ON ecosystem."ReconciliationRun"("fileSha256");

CREATE TABLE ecosystem."MembershipTransfer" (
  "id" TEXT PRIMARY KEY, "requestNo" TEXT NOT NULL, "direction" TEXT NOT NULL, "memberId" TEXT, "personName" TEXT NOT NULL,
  "phone" TEXT, "otherChurch" TEXT NOT NULL, "otherChurchContact" TEXT, "reason" TEXT, "status" TEXT NOT NULL DEFAULT 'REQUESTED',
  "requestedById" TEXT NOT NULL, "bySelf" BOOLEAN NOT NULL DEFAULT false, "decisionNote" TEXT, "decidedById" TEXT,
  "decidedAt" TIMESTAMP(3), "boardMeetingId" TEXT, "votesFor" INTEGER, "votesAgainst" INTEGER, "votesAbstain" INTEGER,
  "letterNo" TEXT, "letterIssuedAt" TIMESTAMP(3), "completedAt" TIMESTAMP(3), "cancelReason" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "transfer_direction" CHECK ("direction" IN ('IN', 'OUT')),
  CONSTRAINT "transfer_status" CHECK ("status" IN ('REQUESTED', 'APPROVED', 'REJECTED', 'COMPLETED', 'CANCELLED'))
);
CREATE UNIQUE INDEX "MembershipTransfer_requestNo_key" ON ecosystem."MembershipTransfer"("requestNo");
CREATE UNIQUE INDEX "MembershipTransfer_letterNo_key" ON ecosystem."MembershipTransfer"("letterNo");
CREATE INDEX "MembershipTransfer_memberId_idx" ON ecosystem."MembershipTransfer"("memberId");
CREATE INDEX "MembershipTransfer_status_idx" ON ecosystem."MembershipTransfer"("status");

CREATE TABLE ecosystem."MemberMilestone" (
  "id" TEXT PRIMARY KEY, "memberId" TEXT NOT NULL, "type" TEXT NOT NULL, "occurredOn" DATE NOT NULL, "place" TEXT,
  "officiant" TEXT, "notes" TEXT, "certificateNo" TEXT NOT NULL, "recordedById" TEXT NOT NULL, "voidedAt" TIMESTAMP(3),
  "voidReason" TEXT, "voidedById" TEXT, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "milestone_type" CHECK ("type" IN ('BAPTISM', 'PROFESSION_OF_FAITH', 'REBAPTISM', 'CHILD_DEDICATION', 'MEMBERSHIP_RESTORED'))
);
CREATE UNIQUE INDEX "MemberMilestone_certificateNo_key" ON ecosystem."MemberMilestone"("certificateNo");
CREATE INDEX "MemberMilestone_memberId_idx" ON ecosystem."MemberMilestone"("memberId");

CREATE TABLE ecosystem."NominationCycle" (
  "id" TEXT PRIMARY KEY, "title" TEXT NOT NULL, "year" INTEGER NOT NULL, "termStartsOn" DATE NOT NULL, "termEndsOn" DATE NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'OPEN', "closeReason" TEXT, "createdById" TEXT NOT NULL, "activatedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "cycle_status" CHECK ("status" IN ('OPEN', 'ACTIVATED', 'CLOSED')),
  CONSTRAINT "cycle_dates" CHECK ("termEndsOn" > "termStartsOn")
);
CREATE TABLE ecosystem."Nomination" (
  "id" TEXT PRIMARY KEY, "cycleId" TEXT NOT NULL, "officeType" TEXT NOT NULL, "departmentId" TEXT, "committeeId" TEXT, "cellId" TEXT,
  "position" TEXT, "nomineeMemberId" TEXT NOT NULL, "status" TEXT NOT NULL DEFAULT 'NOMINATED', "note" TEXT, "decisionNote" TEXT,
  "activationNote" TEXT, "nominatedById" TEXT NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Nomination_cycleId_fkey" FOREIGN KEY ("cycleId") REFERENCES ecosystem."NominationCycle"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "nomination_office" CHECK ("officeType" IN ('DEPARTMENT_LEADER', 'DEPARTMENT_ASSISTANT', 'COMMITTEE_SEAT', 'CELL_LEADER', 'CELL_SECRETARY')),
  CONSTRAINT "nomination_status" CHECK ("status" IN ('NOMINATED', 'ACCEPTED', 'DECLINED', 'RATIFIED', 'REJECTED', 'ACTIVATED'))
);
CREATE INDEX "Nomination_cycleId_idx" ON ecosystem."Nomination"("cycleId");

CREATE TABLE ecosystem."DutyType" (
  "id" TEXT PRIMARY KEY, "name" TEXT NOT NULL, "isRequired" BOOLEAN NOT NULL DEFAULT false, "isActive" BOOLEAN NOT NULL DEFAULT true,
  "sortOrder" INTEGER NOT NULL DEFAULT 0, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "DutyType_name_key" ON ecosystem."DutyType"("name");
CREATE TABLE ecosystem."DutyService" (
  "id" TEXT PRIMARY KEY, "serviceDate" DATE NOT NULL, "title" TEXT, "notes" TEXT, "status" TEXT NOT NULL DEFAULT 'DRAFT',
  "createdById" TEXT NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "service_status" CHECK ("status" IN ('DRAFT', 'PUBLISHED', 'CANCELLED'))
);
CREATE UNIQUE INDEX "DutyService_serviceDate_key" ON ecosystem."DutyService"("serviceDate");
CREATE TABLE ecosystem."DutyAssignment" (
  "id" TEXT PRIMARY KEY, "serviceId" TEXT NOT NULL, "dutyTypeId" TEXT NOT NULL, "memberId" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'ASSIGNED', "declineReason" TEXT, "notifiedAt" TIMESTAMP(3), "remindedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "DutyAssignment_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES ecosystem."DutyService"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "DutyAssignment_dutyTypeId_fkey" FOREIGN KEY ("dutyTypeId") REFERENCES ecosystem."DutyType"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "assignment_status" CHECK ("status" IN ('ASSIGNED', 'CONFIRMED', 'DECLINED', 'REMOVED'))
);
CREATE UNIQUE INDEX "DutyAssignment_serviceId_dutyTypeId_memberId_key" ON ecosystem."DutyAssignment"("serviceId", "dutyTypeId", "memberId");
CREATE INDEX "DutyAssignment_memberId_idx" ON ecosystem."DutyAssignment"("memberId");
INSERT INTO ecosystem."DutyType" ("id", "name", "isRequired", "sortOrder") VALUES
  (gen_random_uuid()::text, 'Platform host', true, 1), (gen_random_uuid()::text, 'Scripture reading', false, 2),
  (gen_random_uuid()::text, 'Prayer', false, 3), (gen_random_uuid()::text, 'Sermon', true, 4),
  (gen_random_uuid()::text, 'Praise and worship leader', false, 5), (gen_random_uuid()::text, 'Ushering', true, 6),
  (gen_random_uuid()::text, 'Offertory', false, 7), (gen_random_uuid()::text, 'Sound and media', false, 8)
  ON CONFLICT ("name") DO NOTHING;

CREATE TABLE ecosystem."Resource" (
  "id" TEXT PRIMARY KEY, "name" TEXT NOT NULL, "kind" TEXT NOT NULL, "capacity" INTEGER, "quantity" INTEGER NOT NULL DEFAULT 1,
  "location" TEXT, "notes" TEXT, "isActive" BOOLEAN NOT NULL DEFAULT true, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "resource_kind" CHECK ("kind" IN ('VENUE', 'EQUIPMENT')), CONSTRAINT "resource_qty" CHECK ("quantity" > 0)
);
CREATE UNIQUE INDEX "Resource_name_key" ON ecosystem."Resource"("name");
CREATE TABLE ecosystem."Booking" (
  "id" TEXT PRIMARY KEY, "resourceId" TEXT NOT NULL, "title" TEXT NOT NULL, "startsAt" TIMESTAMP(3) NOT NULL, "endsAt" TIMESTAMP(3) NOT NULL,
  "quantity" INTEGER NOT NULL DEFAULT 1, "bookedById" TEXT NOT NULL, "cellId" TEXT, "departmentId" TEXT,
  "status" TEXT NOT NULL DEFAULT 'CONFIRMED', "cancelReason" TEXT, "cancelledById" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Booking_resourceId_fkey" FOREIGN KEY ("resourceId") REFERENCES ecosystem."Resource"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "booking_status" CHECK ("status" IN ('CONFIRMED', 'CANCELLED')), CONSTRAINT "booking_span" CHECK ("endsAt" > "startsAt"),
  CONSTRAINT "booking_qty" CHECK ("quantity" > 0)
);
CREATE INDEX "Booking_resourceId_startsAt_idx" ON ecosystem."Booking"("resourceId", "startsAt");
CREATE INDEX "Booking_bookedById_idx" ON ecosystem."Booking"("bookedById");

CREATE TABLE ecosystem."PastoralAccess" (
  "id" TEXT PRIMARY KEY, "userId" TEXT NOT NULL, "grantedById" TEXT NOT NULL, "grantedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "revokedAt" TIMESTAMP(3), "revokeReason" TEXT
);
CREATE UNIQUE INDEX "one_active_pastoral_access" ON ecosystem."PastoralAccess"("userId") WHERE "revokedAt" IS NULL;
CREATE TABLE ecosystem."PastoralCase" (
  "id" TEXT PRIMARY KEY, "memberId" TEXT NOT NULL, "type" TEXT NOT NULL, "basis" TEXT NOT NULL, "status" TEXT NOT NULL DEFAULT 'OPEN',
  "assignedToId" TEXT NOT NULL, "createdById" TEXT NOT NULL, "openedOn" DATE NOT NULL, "nextVisitOn" DATE, "concernSealed" TEXT NOT NULL,
  "closedAt" TIMESTAMP(3), "closedReason" TEXT, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "pcase_type" CHECK ("type" IN ('VISIT', 'ILLNESS', 'BEREAVEMENT', 'COUNSELLING', 'SPIRITUAL', 'OTHER')),
  CONSTRAINT "pcase_basis" CHECK ("basis" IN ('REQUESTED_BY_MEMBER', 'MEMBER_CONSENTED', 'URGENT_WELFARE')),
  CONSTRAINT "pcase_status" CHECK ("status" IN ('OPEN', 'FOLLOW_UP', 'CLOSED'))
);
CREATE INDEX "PastoralCase_assignedToId_status_idx" ON ecosystem."PastoralCase"("assignedToId", "status");
CREATE INDEX "PastoralCase_createdById_idx" ON ecosystem."PastoralCase"("createdById");
CREATE TABLE ecosystem."PastoralVisit" (
  "id" TEXT PRIMARY KEY, "caseId" TEXT NOT NULL, "visitedOn" DATE NOT NULL, "visitorId" TEXT NOT NULL, "notesSealed" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "PastoralVisit_caseId_fkey" FOREIGN KEY ("caseId") REFERENCES ecosystem."PastoralCase"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "PastoralVisit_caseId_idx" ON ecosystem."PastoralVisit"("caseId");
CREATE TRIGGER pastoral_visit_locked BEFORE UPDATE OR DELETE ON ecosystem."PastoralVisit" FOR EACH ROW EXECUTE FUNCTION ecosystem.forbid_change();
