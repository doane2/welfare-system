-- Governance v3: recusal, pastoral case notes and council sharing
ALTER TABLE "PastoralCase" ADD COLUMN "sharedWithCouncil" BOOLEAN NOT NULL DEFAULT false, ADD COLUMN "sharedAt" TIMESTAMP(3), ADD COLUMN "sharedById" TEXT;

CREATE TABLE "AgendaRecusal" (
  "id" TEXT NOT NULL,
  "agendaItemId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "note" TEXT,
  "declaredById" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "withdrawnAt" TIMESTAMP(3),
  CONSTRAINT "AgendaRecusal_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "AgendaRecusal_agendaItemId_withdrawnAt_idx" ON "AgendaRecusal"("agendaItemId", "withdrawnAt");

CREATE TABLE "PastoralNote" (
  "id" TEXT NOT NULL,
  "caseId" TEXT NOT NULL,
  "kind" TEXT NOT NULL,
  "bodySealed" TEXT NOT NULL,
  "authorId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "PastoralNote_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "PastoralNote_caseId_createdAt_idx" ON "PastoralNote"("caseId", "createdAt");