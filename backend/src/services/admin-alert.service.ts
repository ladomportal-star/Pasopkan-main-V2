import { env } from "../config/env.ts";
import { logger } from "../utils/logger.ts";
import { isLaoMobilePhone, normalizeLaoMobilePhone } from "../utils/phone.ts";
import { sendTransactionalSms } from "./sms-hook.service.ts";

export const MAX_ADMIN_ALERT_PHONES = 5;

/** Admin alert numbers from ADMIN_ALERT_PHONES: Lao mobiles only, deduplicated, at most 5. */
export function adminAlertPhones(raw: string = env.adminAlertPhones): string[] {
  const phones = raw
    .split(/[,;\s]+/)
    .map((part) => part.trim())
    .filter(Boolean)
    .map(normalizeLaoMobilePhone)
    .filter(isLaoMobilePhone);
  return [...new Set(phones)].slice(0, MAX_ADMIN_ALERT_PHONES);
}

/** Shorten organizer-written text so one alert stays a short SMS. */
export function clip(text: string, max = 40) {
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

/**
 * Text every admin alert number about something an admin has to act on.
 * Call it after the database change has committed. It never throws: the user's
 * action already succeeded, and the in-app admin notification is the record.
 */
export async function alertAdmins(message: string): Promise<number> {
  const phones = adminAlertPhones();
  if (!phones.length) return 0;
  const text = `Pasopkan admin: ${message.trim()}`.slice(0, 300);
  let sent = 0;
  for (const phone of phones) {
    try {
      await sendTransactionalSms(phone, text);
      sent += 1;
    } catch (error) {
      logger.warn(
        { status: (error as { status?: unknown })?.status, phoneLast4: phone.slice(-4) },
        "Admin alert SMS was not sent",
      );
    }
  }
  return sent;
}
