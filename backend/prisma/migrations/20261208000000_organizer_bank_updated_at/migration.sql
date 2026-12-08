-- When the payout bank details last changed. Separate from updatedAt, which moves on any
-- profile edit. Existing rows stay NULL: no recent change is known for them.
ALTER TABLE "Organizer" ADD COLUMN "bankUpdatedAt" TIMESTAMPTZ(3);
