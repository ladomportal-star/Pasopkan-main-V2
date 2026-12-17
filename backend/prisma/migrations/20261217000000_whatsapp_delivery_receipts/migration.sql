-- WhatsApp delivery receipts (sent / delivered / read / failed) reported by Meta's webhook.
ALTER TABLE "WhatsAppMessage" ADD COLUMN "deliveryStatus" TEXT;
ALTER TABLE "WhatsAppMessage" ADD COLUMN "deliveryError" TEXT;
ALTER TABLE "WhatsAppMessage" ADD COLUMN "deliveredAt" TIMESTAMPTZ(3);
ALTER TABLE "WhatsAppMessage" ADD COLUMN "readAt" TIMESTAMPTZ(3);

CREATE INDEX "WhatsAppMessage_providerMessageId_idx" ON "WhatsAppMessage"("providerMessageId");
