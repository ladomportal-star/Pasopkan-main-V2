-- Which standard checkout details ("gender", "age") gate staff may see after a scan.
-- NULL means none, so nothing changes for existing events.
ALTER TABLE "EventPrivateDetails" ADD COLUMN "staffBuyerFields" JSONB;
