CREATE TABLE ecosystem."Asset" (
  "id" TEXT PRIMARY KEY,
  "name" TEXT NOT NULL,
  "location" TEXT,
  "quantity" INTEGER NOT NULL DEFAULT 1,
  "condition" TEXT NOT NULL DEFAULT 'GOOD',
  "retiredAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE ecosystem."EventRegistration" (
  "id" TEXT PRIMARY KEY,
  "eventId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "attended" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "EventRegistration_eventId_userId_key" ON ecosystem."EventRegistration" ("eventId", "userId");