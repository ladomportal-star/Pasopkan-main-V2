-- Organizers can send WhatsApp alerts to up to 5 numbers: whatsappPhone plus up to 4 more.

ALTER TABLE "NotificationPreference"
  ADD COLUMN "whatsappExtraPhones" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
