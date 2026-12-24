-- When ticket sales were paused, by an admin or by an organizer's approved request.
-- NULL means on sale, so nothing changes for existing events.
ALTER TABLE "Event" ADD COLUMN "salesPausedAt" TIMESTAMPTZ(3);
