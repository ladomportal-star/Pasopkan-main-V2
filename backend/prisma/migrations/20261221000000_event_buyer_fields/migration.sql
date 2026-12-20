-- Optional buyer details an organizer chooses to ask for at checkout ("email", "gender", "dob").
-- NULL keeps the old behaviour: all of them are asked.

ALTER TABLE "Event" ADD COLUMN "buyerFields" JSONB;
