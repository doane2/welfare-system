-- Head of household. A plain column (no foreign key) so removing a member never blocks on it; the API clears it.
ALTER TABLE "Household" ADD COLUMN "headId" TEXT;