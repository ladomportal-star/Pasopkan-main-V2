-- An event can be paid out several times: each paid row covers the sales not paid before it.
-- Existing rows are kept as they are.
DROP INDEX "EventPayout_eventId_key";
CREATE INDEX "EventPayout_eventId_idx" ON "EventPayout"("eventId");

-- At most one open payout per event (it only holds an edited fee until the transfer is recorded).
CREATE UNIQUE INDEX "EventPayout_eventId_pending_key" ON "EventPayout"("eventId") WHERE "status" = 'pending';
