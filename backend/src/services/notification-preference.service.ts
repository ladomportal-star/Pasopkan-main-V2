import { db } from "../config/database.ts";
import { HttpError } from "../middlewares/error.middleware.ts";
import {
  normalizeWhatsAppPhone,
  whatsappEnabled,
  type WhatsAppLanguage,
  type WhatsAppMode,
} from "./whatsapp.service.ts";

export const notificationPreferenceDefaults = {
  pushEnabled: true,
  emailEnabled: true,
  systemUpdatesEnabled: true,
  eventStatusEnabled: true,
  refundsEnabled: true,
  payoutsEnabled: true,
};

type NotificationPreferences = typeof notificationPreferenceDefaults & {
  whatsappMode?: WhatsAppMode;
  whatsappPhone?: string | null;
  whatsappLanguage?: WhatsAppLanguage;
};

const preferenceSelect = {
  pushEnabled: true,
  emailEnabled: true,
  systemUpdatesEnabled: true,
  eventStatusEnabled: true,
  refundsEnabled: true,
  payoutsEnabled: true,
  whatsappMode: true,
  whatsappPhone: true,
  whatsappLanguage: true,
  whatsappOptInAt: true,
  updatedAt: true,
} as const;

async function getAccount(authId: string) {
  const user = await db.user.findUnique({
    where: { authId },
    select: { id: true, organizer: { select: { id: true } } },
  });
  if (!user) throw new HttpError(404, "Account not found");
  return user;
}

/** WhatsApp alerts are for organizers, and only once the server has Meta credentials. */
const withAvailability = <T extends object>(preferences: T, isOrganizer: boolean) => ({
  ...preferences,
  whatsappAvailable: whatsappEnabled() && isOrganizer,
});

export async function getNotificationPreferences(authId: string) {
  const user = await getAccount(authId);
  const preferences = await db.notificationPreference.upsert({
    where: { userId: user.id },
    create: { userId: user.id },
    update: {},
    select: preferenceSelect,
  });
  return withAvailability(preferences, Boolean(user.organizer));
}

export async function saveNotificationPreferences(
  authId: string,
  preferences: NotificationPreferences,
) {
  const user = await getAccount(authId);
  const { whatsappMode, whatsappPhone, whatsappLanguage, ...base } = preferences;

  const whatsapp: {
    whatsappMode?: WhatsAppMode;
    whatsappPhone?: string | null;
    whatsappLanguage?: WhatsAppLanguage;
    whatsappOptInAt?: Date | null;
  } = {};
  if (whatsappMode !== undefined) {
    if (whatsappMode === "off") {
      // Turning alerts off withdraws consent; the number is kept so it is easy to switch back.
      whatsapp.whatsappMode = "off";
      whatsapp.whatsappOptInAt = null;
      if (whatsappPhone !== undefined)
        whatsapp.whatsappPhone = whatsappPhone ? normalizeWhatsAppPhone(whatsappPhone) : null;
    } else {
      if (!user.organizer) throw new HttpError(403, "WhatsApp alerts are for organizers");
      if (!whatsappEnabled()) throw new HttpError(503, "WhatsApp alerts are not available yet");
      const phone = whatsappPhone ? normalizeWhatsAppPhone(whatsappPhone) : null;
      if (!phone)
        throw new HttpError(422, "Enter a WhatsApp number, e.g. 020 5555 1234 or +66 81 234 5678");
      const current = await db.notificationPreference.findUnique({
        where: { userId: user.id },
        select: { whatsappMode: true, whatsappPhone: true, whatsappOptInAt: true },
      });
      whatsapp.whatsappMode = whatsappMode;
      whatsapp.whatsappPhone = phone;
      // Turning alerts on (or moving them to another number) is the moment the organizer agrees.
      const keepsConsent =
        current?.whatsappOptInAt &&
        current.whatsappMode !== "off" &&
        current.whatsappPhone === phone;
      whatsapp.whatsappOptInAt = keepsConsent ? current.whatsappOptInAt : new Date();
    }
  }
  if (whatsappLanguage !== undefined) whatsapp.whatsappLanguage = whatsappLanguage;

  const saved = await db.notificationPreference.upsert({
    where: { userId: user.id },
    create: { userId: user.id, ...base, ...whatsapp },
    update: { ...base, ...whatsapp },
    select: preferenceSelect,
  });
  return withAvailability(saved, Boolean(user.organizer));
}
