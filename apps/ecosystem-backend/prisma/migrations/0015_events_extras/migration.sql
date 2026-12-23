ALTER TABLE "ecosystem"."Event" ADD COLUMN "seriesId" TEXT;
ALTER TABLE "ecosystem"."EventChild" ADD COLUMN "attended" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "ecosystem"."Task" ADD COLUMN "status" TEXT NOT NULL DEFAULT 'TODO', ADD COLUMN "checklist" JSONB;