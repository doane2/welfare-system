ALTER TABLE "Announcement" ADD COLUMN IF NOT EXISTS "titleSw" TEXT, ADD COLUMN IF NOT EXISTS "bodySw" TEXT,
  ADD COLUMN IF NOT EXISTS "rsvpEnabled" BOOLEAN NOT NULL DEFAULT false, ADD COLUMN IF NOT EXISTS "notifiedAt" TIMESTAMP(3);
CREATE TABLE IF NOT EXISTS "AnnouncementRead" ("id" TEXT NOT NULL PRIMARY KEY, "announcementId" TEXT NOT NULL, "userId" TEXT NOT NULL,
  "rsvp" TEXT, "seenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE UNIQUE INDEX IF NOT EXISTS "AnnouncementRead_announcementId_userId_key" ON "AnnouncementRead"("announcementId", "userId");
UPDATE "Announcement" SET "notifiedAt" = "publishedAt" WHERE "publishedAt" IS NOT NULL;