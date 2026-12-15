import { z } from "zod";

export const notificationPreferencesBody = z
  .object({
    pushEnabled: z.boolean(),
    emailEnabled: z.boolean(),
    systemUpdatesEnabled: z.boolean(),
    eventStatusEnabled: z.boolean(),
    refundsEnabled: z.boolean(),
    payoutsEnabled: z.boolean(),
    // Organizer WhatsApp alerts. Optional so older clients keep working.
    whatsappMode: z.enum(["off", "instant", "daily"]).optional(),
    whatsappPhone: z.string().trim().max(32).nullable().optional(),
    whatsappLanguage: z.enum(["lo", "en"]).optional(),
  })
  .strict();
