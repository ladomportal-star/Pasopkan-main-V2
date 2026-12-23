-- Gate staff scan with their personal link and have no account, so a check-in may
-- belong to a staff entry instead of a user. Existing rows are kept as they are.
ALTER TABLE "CheckIn" ALTER COLUMN "checkedInByUserId" DROP NOT NULL;
ALTER TABLE "CheckIn" ADD COLUMN "checkedInByStaffId" UUID;
ALTER TABLE "CheckIn" ADD CONSTRAINT "CheckIn_checkedInByStaffId_fkey"
  FOREIGN KEY ("checkedInByStaffId") REFERENCES "EventStaff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "CheckIn_checkedInByStaffId_idx" ON "CheckIn"("checkedInByStaffId");

-- When the staff link was first opened, so the organizer can see who is ready.
ALTER TABLE "EventStaff" ADD COLUMN "openedAt" TIMESTAMPTZ(3);
