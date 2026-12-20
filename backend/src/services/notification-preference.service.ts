import { db } from "../config/database.ts";
import { HttpError } from "../middlewares/error.middleware.ts";
import {
  MAX_WHATSAPP_PHONES,
  normalizeWhatsAppPhone,
  whatsappEnabled,
  whatsappRecipients,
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
  whatsappPhones?: string[];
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
  whatsappExtraPhones: true,
  whatsappLanguage: true,
  whatsappOptInAt: true,
  updatedAt: true,
} as const;

type StoredPreferences = {
  whatsappPhone: string | null;
  whatsappExtraPhones: string[];
};

/** API shape: all numbers as one list (main number first) instead of the two stored columns. */
const present = <T extends StoredPreferences>({ whatsappExtraPhones, ...rest }: T) => ({
  ...rest,
  whatsappPhones: whatsappRecipients({ whatsappPhone: rest.whatsappPhone, whatsappExtraPhones }),
});

const PHONE_HINT = "e.g. 020 5555 1234 or +66 81 234 5678";

/**
 * Normalizes the numbers an organizer typed. Blank entries are ignored and repeats dropped.
 * With strict, a number that is not valid is an error; otherwise it is left out.
 */
function normalizePhones(input: string[], strict: boolean): string[] {
  const phones: string[] = [];
  for (const raw of input) {
    if (!raw.trim()) continue;
    const phone = normalizeWhatsAppPhone(raw);
    if (!phone) {
      if (strict) throw new HttpError(422, `"${raw.trim()}" is not a WhatsApp number (${PHONE_HINT})`);
      continue;
    }
    if (!phones.includes(phone)) phones.push(phone);
  }
  if (phones.length > MAX_WHATSAPP_PHONES)
    throw new HttpError(422, `Add up to ${MAX_WHATSAPP_PHONES} WhatsApp numbers`);
  return phones;
}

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
  return withAvailability(present(preferences), Boolean(user.organizer));
}

export async function saveNotificationPreferences(
  authId: string,
  preferences: NotificationPreferences,
) {
  const user = await getAccount(authId);
  const { whatsappMode, whatsappPhone, whatsappPhones, whatsappLanguage, ...base } = preferences;
  // Older clients send one number (whatsappPhone); it replaces the main number only.
  const typed =
    whatsappPhones ?? (whatsappPhone !== undefined ? (whatsappPhone ? [whatsappPhone] : []) : undefined);
  const replacesAll = whatsappPhones !== undefined;

  const whatsapp: {
    whatsappMode?: WhatsAppMode;
    whatsappPhone?: string | null;
    whatsappExtraPhones?: string[];
    whatsappLanguage?: WhatsAppLanguage;
    whatsappOptInAt?: Date | null;
  } = {};
  const setPhones = (phones: string[]) => {
    whatsapp.whatsappPhone = phones[0] ?? null;
    if (replacesAll || phones.length === 0) whatsapp.whatsappExtraPhones = phones.slice(1);
  };

  if (whatsappMode !== undefined) {
    if (whatsappMode === "off") {
      // Turning alerts off withdraws consent; the numbers are kept so it is easy to switch back.
      whatsapp.whatsappMode = "off";
      whatsapp.whatsappOptInAt = null;
      if (typed !== undefined) setPhones(normalizePhones(typed, false));
    } else {
      if (!user.organizer) throw new HttpError(403, "WhatsApp alerts are for organizers");
      if (!whatsappEnabled()) throw new HttpError(503, "WhatsApp alerts are not available yet");
      const phones = normalizePhones(typed ?? [], true);
      if (phones.length === 0) throw new HttpError(422, `Enter a WhatsApp number, ${PHONE_HINT}`);
      const current = await db.notificationPreference.findUnique({
        where: { userId: user.id },
        select: {
          whatsappMode: true,
          whatsappPhone: true,
          whatsappExtraPhones: true,
          whatsappOptInAt: true,
        },
      });
      whatsapp.whatsappMode = whatsappMode;
      setPhones(phones);
      const next = whatsappRecipients({
        whatsappPhone: phones[0],
        whatsappExtraPhones: replacesAll ? phones.slice(1) : current?.whatsappExtraPhones,
      });
      const before = current ? whatsappRecipients(current) : [];
      // Turning alerts on, or adding a number, is the moment the organizer agrees (for everyone
      // they add). Removing a number or changing the mode keeps the earlier agreement.
      const keepsConsent =
        current?.whatsappOptInAt &&
        current.whatsappMode !== "off" &&
        next.every((phone) => before.includes(phone));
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
  return withAvailability(present(saved), Boolean(user.organizer));
}
