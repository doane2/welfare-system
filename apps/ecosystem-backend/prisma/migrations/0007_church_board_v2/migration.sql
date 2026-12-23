-- Church Board v2
ALTER TABLE "AgendaItem" ADD COLUMN "kind" TEXT NOT NULL DEFAULT 'GENERAL', ADD COLUMN "refId" TEXT;
ALTER TABLE "Announcement" ADD COLUMN "kind" TEXT NOT NULL DEFAULT 'GENERAL', ADD COLUMN "refId" TEXT;

CREATE TABLE "ChurchOffice" (
  "id" TEXT NOT NULL,
  "memberId" TEXT NOT NULL,
  "office" TEXT NOT NULL,
  "isChair" BOOLEAN NOT NULL DEFAULT false,
  "startsAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "endsAt" TIMESTAMP(3),
  "revokedAt" TIMESTAMP(3),
  "revokeReason" TEXT,
  "addedById" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ChurchOffice_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "ChurchOffice_memberId_idx" ON "ChurchOffice"("memberId");
CREATE INDEX "ChurchOffice_office_revokedAt_idx" ON "ChurchOffice"("office", "revokedAt");

CREATE TABLE "ElderCharge" (
  "id" TEXT NOT NULL,
  "elderMemberId" TEXT NOT NULL,
  "departmentId" TEXT NOT NULL,
  "appointedById" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "revokedAt" TIMESTAMP(3),
  "revokeReason" TEXT,
  CONSTRAINT "ElderCharge_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "ElderCharge_departmentId_revokedAt_idx" ON "ElderCharge"("departmentId", "revokedAt");
CREATE INDEX "ElderCharge_elderMemberId_idx" ON "ElderCharge"("elderMemberId");

CREATE TABLE "MeetingRsvp" (
  "id" TEXT NOT NULL,
  "meetingId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "status" TEXT NOT NULL,
  "note" TEXT,
  "byId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "MeetingRsvp_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "MeetingRsvp_meetingId_userId_key" ON "MeetingRsvp"("meetingId", "userId");

CREATE TABLE "AgendaReaction" (
  "id" TEXT NOT NULL,
  "agendaItemId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AgendaReaction_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "AgendaReaction_agendaItemId_userId_key" ON "AgendaReaction"("agendaItemId", "userId");

CREATE TABLE "AgendaComment" (
  "id" TEXT NOT NULL,
  "agendaItemId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "body" TEXT NOT NULL,
  "editedAt" TIMESTAMP(3),
  "deletedAt" TIMESTAMP(3),
  "deletedById" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AgendaComment_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "AgendaComment_agendaItemId_idx" ON "AgendaComment"("agendaItemId");

CREATE TABLE "BusinessMeeting" (
  "id" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "startsAt" TIMESTAMP(3) NOT NULL,
  "venue" TEXT NOT NULL,
  "items" JSONB NOT NULL,
  "note" TEXT,
  "status" TEXT NOT NULL DEFAULT 'SCHEDULED',
  "announcementId" TEXT,
  "cancelReason" TEXT,
  "createdById" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "BusinessMeeting_pkey" PRIMARY KEY ("id")
);