import { db } from "../config/database.ts";
import { env } from "../config/env.ts";
import type { Prisma } from "../lib/prisma.ts";

/**
 * Read-only view of the WhatsApp alerts outbox for the admin dashboard: what was sent to which
 * organizer, and what happened to it (from our send attempt and from Meta's delivery receipts).
 */

/** What an admin needs to know about one alert, in one word. */
export type WhatsAppOutcome = "waiting" | "sent" | "delivered" | "read" | "failed";
export type WhatsAppAdminFilter = "all" | "failed" | "waiting" | "delivered";

type Row = {
  status: string;
  deliveryStatus: string | null;
  lastError: string | null;
  deliveryError: string | null;
};

export function outcomeOf(row: Row): { outcome: WhatsAppOutcome; reason: string | null } {
  if (row.status === "pending" || row.status === "sending") {
    // A retry is waiting: show why the last attempt failed, if it did.
    return { outcome: "waiting", reason: row.lastError };
  }
  if (row.status === "failed") return { outcome: "failed", reason: row.lastError };
  if (row.deliveryStatus === "failed") return { outcome: "failed", reason: row.deliveryError };
  if (row.deliveryStatus === "read") return { outcome: "read", reason: null };
  if (row.deliveryStatus === "delivered") return { outcome: "delivered", reason: null };
  return { outcome: "sent", reason: null };
}

/** "+8562055551234" -> "+856 20 •••• 1234": enough to recognise a number, not to copy it. */
export function maskPhone(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  if (digits.length < 7) return "••••";
  const last = digits.slice(-4);
  if (digits.startsWith("856") && digits.length >= 10)
    return `+856 ${digits.slice(3, 5)} •••• ${last}`;
  return `+${digits.slice(0, 2)} •••• ${last}`;
}

const failedWhere: Prisma.WhatsAppMessageWhereInput = {
  OR: [{ status: "failed" }, { status: "sent", deliveryStatus: "failed" }],
};
const waitingWhere: Prisma.WhatsAppMessageWhereInput = { status: { in: ["pending", "sending"] } };
const deliveredWhere: Prisma.WhatsAppMessageWhereInput = {
  status: "sent",
  deliveryStatus: { in: ["delivered", "read"] },
};

function whereFor(filter: WhatsAppAdminFilter): Prisma.WhatsAppMessageWhereInput {
  if (filter === "failed") return failedWhere;
  if (filter === "waiting") return waitingWhere;
  if (filter === "delivered") return deliveredWhere;
  return {};
}

/** The message's own text values, named by template (see whatsapp.service queue functions). */
function describe(kind: string, params: unknown) {
  const p = Array.isArray(params) ? params.map(String) : [];
  if (kind === "booking") {
    return {
      title: p[1] ?? "",
      tickets: p[0] ?? "",
      when: p[2] ?? "",
      orderNumber: p[3] ?? "",
      total: p[4] ?? "",
    };
  }
  if (kind === "daily_summary") {
    return { title: p[0] ?? "", orders: p[1] ?? "", tickets: p[2] ?? "", total: p[3] ?? "" };
  }
  return { title: p[1] ?? "", tickets: p[0] ?? "", orderNumber: p[2] ?? "", total: p[3] ?? "" };
}

export async function listWhatsAppMessagesForAdmin(opts: {
  filter: WhatsAppAdminFilter;
  cursor?: string;
  limit: number;
}) {
  const rows = await db.whatsAppMessage.findMany({
    where: whereFor(opts.filter),
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: opts.limit + 1,
    ...(opts.cursor ? { cursor: { id: opts.cursor }, skip: 1 } : {}),
    include: {
      user: { select: { firstName: true, lastName: true, email: true, contactEmail: true } },
    },
  });
  const page = rows.slice(0, opts.limit);

  const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  const recent = { createdAt: { gte: since } };
  const [total, delivered, read, failed, waiting] = await Promise.all([
    db.whatsAppMessage.count({ where: recent }),
    db.whatsAppMessage.count({ where: { ...recent, ...deliveredWhere } }),
    db.whatsAppMessage.count({ where: { ...recent, status: "sent", deliveryStatus: "read" } }),
    db.whatsAppMessage.count({ where: { ...recent, ...failedWhere } }),
    db.whatsAppMessage.count({ where: { ...recent, ...waitingWhere } }),
  ]);

  return {
    setup: {
      sending: env.whatsapp.configured,
      receipts: Boolean(env.whatsapp.webhookVerifyToken && env.whatsapp.appSecret),
    },
    summary: { days: 30, total, delivered, read, failed, waiting },
    messages: page.map((m) => {
      const name = [m.user.firstName, m.user.lastName].filter(Boolean).join(" ").trim();
      return {
        id: m.id,
        kind: m.kind,
        organizer: { name: name || null, email: m.user.contactEmail || m.user.email || null },
        phone: maskPhone(m.toPhone),
        template: m.template,
        language: m.language,
        ...describe(m.kind, m.params),
        ...outcomeOf(m),
        attempts: m.attempts,
        createdAt: m.createdAt.toISOString(),
        sentAt: m.sentAt?.toISOString() ?? null,
        deliveredAt: m.deliveredAt?.toISOString() ?? null,
        readAt: m.readAt?.toISOString() ?? null,
      };
    }),
    nextCursor: rows.length > opts.limit ? (page.at(-1)?.id ?? null) : null,
  };
}
