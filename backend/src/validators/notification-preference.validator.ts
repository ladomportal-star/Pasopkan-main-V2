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
    // Every number that gets the alerts, main number first (up to 5). Wins over whatsappPhone.
    whatsappPhones: z.array(z.string().trim().max(32)).max(5).optional(),
    whatsappLanguage: z.enum(["lo", "en"]).optional(),
  })
  .strict();
