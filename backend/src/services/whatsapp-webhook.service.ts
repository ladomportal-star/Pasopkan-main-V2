import { createHmac, timingSafeEqual } from "node:crypto";
import { db } from "../config/database.ts";
import { env } from "../config/env.ts";
import { logger } from "../utils/logger.ts";

/**
 * WhatsApp delivery receipts. Meta calls our webhook with the status of each message we sent
 * (sent -> delivered -> read, or failed with a reason). We store it on the WhatsAppMessage row so
 * an admin can see why an organizer did not get an alert. Phone numbers are never logged.
 */

export type DeliveryStatus = "sent" | "delivered" | "read" | "failed";
const RANK: Record<string, number> = { sent: 1, delivered: 2, read: 3 };

/** GET verification handshake: returns the challenge to echo, or null to refuse. */
export function verifyWhatsAppSubscription(query: Record<string, unknown>): string | null {
  const expected = env.whatsapp.webhookVerifyToken;
  if (!expected) return null;
  const mode = query["hub.mode"];
  const token = query["hub.verify_token"];
  const challenge = query["hub.challenge"];
  if (mode !== "subscribe" || typeof token !== "string" || typeof challenge !== "string") {
    return null;
  }
  return safeEqual(token, expected) ? challenge : null;
}

/** Checks X-Hub-Signature-256 ("sha256=<hex HMAC of the raw body with the app secret>"). */
export function verifyWhatsAppSignature(rawBody: Buffer, header: string | undefined): boolean {
  const secret = env.whatsapp.appSecret;
  if (!secret || !header?.startsWith("sha256=")) return false;
  const expected = createHmac("sha256", secret).update(rawBody).digest("hex");
  return safeEqual(header.slice("sha256=".length), expected);
}

function safeEqual(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

interface StatusEvent {
  id?: unknown;
  status?: unknown;
  timestamp?: unknown;
  errors?: Array<{
    code?: unknown;
    title?: unknown;
    message?: unknown;
    error_data?: { details?: unknown };
  }>;
}

/** Pulls the status events out of a webhook body. Anything else (incoming messages) is ignored. */
export function extractStatuses(payload: unknown): StatusEvent[] {
  const out: StatusEvent[] = [];
  const entries = (payload as { entry?: unknown })?.entry;
  if (!Array.isArray(entries)) return out;
  for (const entry of entries) {
    const changes = (entry as { changes?: unknown })?.changes;
    if (!Array.isArray(changes)) continue;
    for (const change of changes) {
      const statuses = (change as { value?: { statuses?: unknown } })?.value?.statuses;
      if (Array.isArray(statuses)) out.push(...(statuses as StatusEvent[]));
    }
  }
  return out;
}

function describeError(event: StatusEvent): string {
  const e = event.errors?.[0];
  if (!e) return "failed (no reason given)";
  const parts = [
    e.code !== undefined ? `code ${String(e.code)}` : "",
    typeof e.title === "string" ? e.title : "",
    typeof e.error_data?.details === "string" ? e.error_data.details : "",
  ].filter(Boolean);
  return (parts.join(": ") || "failed").slice(0, 500);
}

/** Records every status in a webhook body. Returns how many matched one of our messages. */
export async function recordWhatsAppStatuses(payload: unknown): Promise<number> {
  let matched = 0;
  for (const event of extractStatuses(payload)) {
    if (typeof event.id !== "string" || typeof event.status !== "string") continue;
    const status = event.status;
    if (!["sent", "delivered", "read", "failed"].includes(status)) continue;
    const seconds = Number(event.timestamp);
    const at = Number.isFinite(seconds) && seconds > 0 ? new Date(seconds * 1000) : new Date();
    const reason = status === "failed" ? describeError(event) : null;

    const message = await db.whatsAppMessage.findFirst({
      where: { providerMessageId: event.id },
      select: { id: true, deliveryStatus: true },
    });
    if (status === "failed") {
      logger.warn(
        `[whatsapp] message ${event.id} was not delivered: ${reason}${message ? "" : " (not a Pasopkan alert)"}`,
      );
    }
    if (!message) continue;
    matched++;

    const current = RANK[message.deliveryStatus ?? ""] ?? 0;
    if (status === "failed") {
      // A late "failed" never hides a message that already reached the phone.
      if (current >= RANK.delivered) continue;
      await db.whatsAppMessage.update({
        where: { id: message.id },
        data: { deliveryStatus: "failed", deliveryError: reason },
      });
      continue;
    }
    // Receipts can arrive out of order: never move backwards (read -> delivered).
    if (RANK[status] > current) {
      await db.whatsAppMessage.update({
        where: { id: message.id },
        data: {
          deliveryStatus: status,
          deliveryError: null,
          ...(status === "delivered" || status === "read" ? { deliveredAt: at } : {}),
          ...(status === "read" ? { readAt: at } : {}),
        },
      });
    }
  }
  return matched;
}
