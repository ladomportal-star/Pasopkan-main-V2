import { db } from "../config/database.ts";
import { env } from "../config/env.ts";
import type { Prisma } from "../lib/prisma.ts";
import { logger } from "../utils/logger.ts";
import { normalizeLaoMobilePhone } from "../utils/phone.ts";

/**
 * WhatsApp sales alerts for organizers, sent with Meta's WhatsApp Cloud API.
 *
 * Messages are written to the WhatsAppMessage outbox inside the transaction that produced them
 * (for an order: the one that confirms the payment), then delivered by processWhatsAppOutbox.
 * A WhatsApp failure therefore never affects a payment, and each message is sent at most once
 * per dedupeKey. Everything is off until WHATSAPP_ACCESS_TOKEN and WHATSAPP_PHONE_NUMBER_ID are set.
 */

export type WhatsAppMode = "off" | "instant" | "daily";
export type WhatsAppLanguage = "lo" | "en";
export const WHATSAPP_MODES: readonly WhatsAppMode[] = ["off", "instant", "daily"];
export const WHATSAPP_LANGUAGES: readonly WhatsAppLanguage[] = ["lo", "en"];

const MAX_ATTEMPTS = 3;
/** Laos is UTC+7 all year (no daylight saving). */
const LAOS_OFFSET_MS = 7 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
/** An alert this old is no longer useful (e.g. sending was switched on much later). */
const MAX_PENDING_AGE_MS = DAY_MS;
/** A row left in "sending" this long belongs to a process that stopped mid-send. */
const STALE_SENDING_MS = 15 * 60 * 1000;

export class WhatsAppSendError extends Error {
  constructor(
    message: string,
    /** True when retrying cannot help (invalid number, unknown template, bad token). */
    public readonly permanent: boolean,
  ) {
    super(message);
  }
}

export interface WhatsAppTemplateMessage {
  to: string;
  template: string;
  language: string;
  params: string[];
}
export type WhatsAppSender = (message: WhatsAppTemplateMessage) => Promise<{ id: string }>;

/** Turns what a person typed into an E.164 number (+8562055501234), or null if it is not one. */
export function normalizeWhatsAppPhone(input: string): string | null {
  const lao = normalizeLaoMobilePhone(input);
  const compact = lao.replace(/[\s().-]/g, "");
  return /^\+[1-9]\d{7,14}$/.test(compact) ? compact : null;
}

/** Most numbers one organizer can send alerts to: the main number plus 4 more. */
export const MAX_WHATSAPP_PHONES = 5;

/** Every number an organizer's alerts go to, main number first, without repeats. */
export function whatsappRecipients(pref: {
  whatsappPhone: string | null;
  whatsappExtraPhones?: string[] | null;
}): string[] {
  if (!pref.whatsappPhone) return [];
  const all = [pref.whatsappPhone, ...(pref.whatsappExtraPhones ?? [])];
  return [...new Set(all)].slice(0, MAX_WHATSAPP_PHONES);
}

/**
 * The main number keeps the plain key (one alert per order or day, as before); each extra number
 * gets its own key so it is sent once too.
 */
const recipientKey = (base: string, phone: string, index: number) =>
  index === 0 ? base : `${base}:${phone}`;

/** Meta rejects template parameters with line breaks, tabs or long runs of spaces. */
const cleanParam = (value: string) => value.replace(/\s+/g, " ").trim().slice(0, 200) || "-";

export const formatKip = (amount: number, language: WhatsAppLanguage) =>
  `${amount.toLocaleString("en-US")} ${language === "lo" ? "ກີບ" : "LAK"}`;

/** Laos calendar date (YYYY-MM-DD) of an instant. */
export const laosDate = (at: Date) =>
  new Date(at.getTime() + LAOS_OFFSET_MS).toISOString().slice(0, 10);

const cloudApiSender: WhatsAppSender = async ({ to, template, language, params }) => {
  const { apiVersion, phoneNumberId, accessToken } = env.whatsapp;
  let response: Response;
  try {
    response = await fetch(
      `https://graph.facebook.com/${apiVersion}/${encodeURIComponent(phoneNumberId)}/messages`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          messaging_product: "whatsapp",
          recipient_type: "individual",
          to: to.replace(/^\+/, ""),
          type: "template",
          template: {
            name: template,
            language: { code: language },
            components: [
              { type: "body", parameters: params.map((text) => ({ type: "text", text })) },
            ],
          },
        }),
        signal: AbortSignal.timeout(10_000),
      },
    );
  } catch (err) {
    throw new WhatsAppSendError(`WhatsApp API unreachable: ${(err as Error).message}`, false);
  }
  const body = (await response.json().catch(() => ({}))) as {
    messages?: Array<{ id?: string }>;
    error?: { message?: string; code?: number };
  };
  if (!response.ok) {
    const detail = body.error?.message ?? `HTTP ${response.status}`;
    const code = body.error?.code ? ` (code ${body.error.code})` : "";
    // 429 and 5xx can succeed later; other 4xx (bad number, template, token) will not.
    const permanent = response.status >= 400 && response.status < 500 && response.status !== 429;
    throw new WhatsAppSendError(`WhatsApp API: ${detail}${code}`, permanent);
  }
  const id = body.messages?.[0]?.id;
  if (!id) throw new WhatsAppSendError("WhatsApp API returned no message ID", false);
  return { id };
};

let sender: WhatsAppSender = cloudApiSender;
let enabledOverride: boolean | undefined;

/** Tests only: replace the Cloud API call and switch sending on without real credentials. */
export function setWhatsAppSenderForTests(fake?: WhatsAppSender) {
  sender = fake ?? cloudApiSender;
  enabledOverride = fake ? true : undefined;
}

export const whatsappEnabled = () => enabledOverride ?? env.whatsapp.configured;

/** "2026-12-20" + "14:00" -> "20/12/2026 14:00"; anything unexpected is passed through. */
export function formatBookingWhen(date?: string | null, time?: string | null) {
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(date ?? "");
  const day = iso ? `${iso[3]}/${iso[2]}/${iso[1]}` : (date ?? "").trim();
  return [day, (time ?? "").trim()].filter(Boolean).join(" ") || "-";
}

/**
 * Queue an alert for the event's organizer when an order is paid. Call inside the transaction
 * that confirms the order.
 *  - Booking events: alert at once whenever WhatsApp alerts are on, because the organizer has
 *    a booked slot to prepare for.
 *  - Standard events: alert at once only for "every paid order"; "daily summary" waits for the
 *    16:00 daily summary instead.
 */
export async function queueOrderWhatsApp(
  tx: Prisma.TransactionClient,
  input: {
    organizerUserId: string;
    orderId: string;
    orderNumber: string;
    eventTitle: string;
    tickets: number;
    totalKip: number;
    isBooking: boolean;
    selectedDate?: string | null;
    selectedTime?: string | null;
  },
) {
  if (!whatsappEnabled()) return;
  const pref = await tx.notificationPreference.findUnique({
    where: { userId: input.organizerUserId },
    select: {
      whatsappMode: true,
      whatsappPhone: true,
      whatsappExtraPhones: true,
      whatsappLanguage: true,
      whatsappOptInAt: true,
    },
  });
  if (!pref?.whatsappPhone || !pref.whatsappOptInAt) return;
  const sendNow =
    pref.whatsappMode === "instant" || (pref.whatsappMode === "daily" && input.isBooking);
  if (!sendNow) return;
  const language = pref.whatsappLanguage === "en" ? "en" : "lo";
  const total = formatKip(input.totalKip, language);
  const params = input.isBooking
    ? [
        String(input.tickets),
        input.eventTitle,
        formatBookingWhen(input.selectedDate, input.selectedTime),
        input.orderNumber,
        total,
      ]
    : [String(input.tickets), input.eventTitle, input.orderNumber, total];
  await tx.whatsAppMessage.createMany({
    data: whatsappRecipients(pref).map((phone, index) => ({
      userId: input.organizerUserId,
      kind: input.isBooking ? "booking" : "order",
      dedupeKey: recipientKey(`order:${input.orderId}`, phone, index),
      toPhone: phone,
      template: input.isBooking ? env.whatsapp.bookingTemplate : env.whatsapp.orderTemplate,
      language,
      params: params.map(cleanParam),
    })),
    skipDuplicates: true,
  });
}

/** "14/12/2026" for a whole Laos day, else "14/12 16:00 - 15/12 16:00". */
function summaryLabel(start: Date, end: Date, hour: number): string {
  const [y, m, d] = laosDate(start).split("-");
  if (hour === 0) return `${d}/${m}/${y}`;
  const [, m2, d2] = laosDate(end).split("-");
  const time = `${String(hour).padStart(2, "0")}:00`;
  return `${d}/${m} ${time} - ${d2}/${m2} ${time}`;
}

/**
 * Once a day, at WHATSAPP_DAILY_HOUR Laos time or later, queue a sales summary for each organizer
 * who chose the daily summary. It covers the 24 hours that end at that hour today (e.g. 16:00
 * yesterday to 16:00 today), so every sale is in exactly one summary, even if a run is late.
 * Standard events only: booking events were already alerted one by one. Quiet days send nothing.
 */
export async function queueDailyWhatsAppSummaries(now = new Date()): Promise<number> {
  if (!whatsappEnabled()) return 0;
  const local = new Date(now.getTime() + LAOS_OFFSET_MS);
  const hour = env.whatsapp.dailyHour;
  if (local.getUTCHours() < hour) return 0;
  const today = local.toISOString().slice(0, 10);
  const todayStart = new Date(Date.parse(`${today}T00:00:00Z`) - LAOS_OFFSET_MS);
  const windowEnd = new Date(todayStart.getTime() + hour * 60 * 60 * 1000);
  const windowStart = new Date(windowEnd.getTime() - DAY_MS);
  const dateLabel = summaryLabel(windowStart, windowEnd, hour);

  const notYetToday = {
    OR: [{ whatsappDigestSentFor: null }, { whatsappDigestSentFor: { not: today } }],
  };
  const due = await db.notificationPreference.findMany({
    where: {
      whatsappMode: "daily",
      whatsappPhone: { not: null },
      whatsappOptInAt: { not: null },
      ...notYetToday,
    },
    select: {
      userId: true,
      whatsappPhone: true,
      whatsappExtraPhones: true,
      whatsappLanguage: true,
    },
  });

  let queued = 0;
  for (const pref of due) {
    // Claim today's summary first, so two server instances never both send it.
    const claimed = await db.notificationPreference.updateMany({
      where: { userId: pref.userId, ...notYetToday },
      data: { whatsappDigestSentFor: today },
    });
    if (claimed.count !== 1 || !pref.whatsappPhone) continue;

    const organizer = await db.organizer.findUnique({
      where: { userId: pref.userId },
      select: { id: true },
    });
    if (!organizer) continue;
    const orders = await db.order.findMany({
      where: {
        status: "confirmed",
        paidAt: { gte: windowStart, lt: windowEnd },
        event: { organizerId: organizer.id, dateType: { not: "booking" } },
      },
      select: { totalKip: true, _count: { select: { items: true } } },
    });
    if (orders.length === 0) continue;

    const language = pref.whatsappLanguage === "en" ? "en" : "lo";
    const tickets = orders.reduce((sum, order) => sum + order._count.items, 0);
    const total = orders.reduce((sum, order) => sum + order.totalKip, 0);
    const params = [
      dateLabel,
      String(orders.length),
      String(tickets),
      formatKip(total, language),
    ].map(cleanParam);
    const result = await db.whatsAppMessage.createMany({
      data: whatsappRecipients(pref).map((phone, index) => ({
        userId: pref.userId,
        kind: "daily_summary",
        dedupeKey: recipientKey(`daily:${pref.userId}:${today}`, phone, index),
        toPhone: phone,
        template: env.whatsapp.dailyTemplate,
        language,
        params,
      })),
      skipDuplicates: true,
    });
    queued += result.count;
  }
  return queued;
}

let processing = false;

/** Deliver queued messages. Safe to call often and from several server instances. */
export async function processWhatsAppOutbox(limit = 20): Promise<{ sent: number; failed: number }> {
  const result = { sent: 0, failed: 0 };
  if (!whatsappEnabled() || processing) return result;
  processing = true;
  try {
    const now = Date.now();
    await db.whatsAppMessage.updateMany({
      where: { status: "sending", updatedAt: { lt: new Date(now - STALE_SENDING_MS) } },
      data: { status: "pending" },
    });
    await db.whatsAppMessage.updateMany({
      where: { status: "pending", createdAt: { lt: new Date(now - MAX_PENDING_AGE_MS) } },
      data: { status: "failed", lastError: "Expired before it could be sent" },
    });

    const due = await db.whatsAppMessage.findMany({
      where: { status: "pending" },
      orderBy: { createdAt: "asc" },
      take: limit,
    });
    for (const message of due) {
      const claimed = await db.whatsAppMessage.updateMany({
        where: { id: message.id, status: "pending" },
        data: { status: "sending", attempts: { increment: 1 } },
      });
      if (claimed.count !== 1) continue;
      const attempts = message.attempts + 1;
      try {
        const { id } = await sender({
          to: message.toPhone,
          template: message.template,
          language: message.language,
          params: Array.isArray(message.params) ? message.params.map(String) : [],
        });
        await db.whatsAppMessage.update({
          where: { id: message.id },
          data: { status: "sent", providerMessageId: id, sentAt: new Date(), lastError: null },
        });
        result.sent += 1;
      } catch (err) {
        const error = err as Error;
        const final =
          (err instanceof WhatsAppSendError && err.permanent) || attempts >= MAX_ATTEMPTS;
        await db.whatsAppMessage.update({
          where: { id: message.id },
          data: { status: final ? "failed" : "pending", lastError: error.message.slice(0, 500) },
        });
        if (final) result.failed += 1;
        // The phone number is never logged.
        logger.warn(
          `[whatsapp] ${message.kind} message ${message.id} ${final ? "failed" : "will be retried"}: ${error.message}`,
        );
      }
    }
  } finally {
    processing = false;
  }
  return result;
}

/** Send newly queued messages soon, without waiting for the next timer tick. */
export function kickWhatsAppOutbox() {
  if (!whatsappEnabled() || env.isTest) return;
  setImmediate(() => {
    processWhatsAppOutbox().catch((err) =>
      logger.error("[whatsapp] sending queued messages failed:", (err as Error).message),
    );
  });
}
