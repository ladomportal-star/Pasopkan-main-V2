import { db } from "../config/database.ts";
import type { Prisma } from "../lib/prisma.ts";
import type { Notification } from "../generated/prisma/client.ts";
export type NotificationType =
  "upcomingEvent" | "ticket" | "promo" | "verified" | "system" | "noted";
/**
 * The setting (Account › Notification settings) that can switch a notification off.
 * Leave it out for messages a person must always get: payment confirmations,
 * cancelled events, new orders for organizers and admin work items.
 */
export type NotificationTopic = "eventStatus" | "refunds" | "payouts" | "system";
const TOPIC_SETTING = {
  eventStatus: "eventStatusEnabled",
  refunds: "refundsEnabled",
  payouts: "payoutsEnabled",
  system: "systemUpdatesEnabled",
} as const;
export interface NewNotification {
  type?: NotificationType;
  topic?: NotificationTopic;
  title: string;
  titleLo?: string;
  message: string;
  messageLo?: string;
  data?: Record<string, string>;
}
const toApi = (row: Notification) => {
  const data =
    row.data && typeof row.data === "object" && !Array.isArray(row.data)
      ? (row.data as Record<string, unknown>)
      : {};
  return {
    ...row,
    userId: undefined,
    eventId: typeof data.eventId === "string" ? data.eventId : undefined,
    status: typeof data.status === "string" ? data.status : undefined,
    rejectionReason: typeof data.rejectionReason === "string" ? data.rejectionReason : undefined,
    isUnread: row.readAt === null,
    createdAt: row.createdAt.toISOString(),
  };
};
/**
 * Add a notification to a person's inbox. Returns null, without failing the caller's
 * transaction, when the account does not exist or has switched this topic off.
 */
export async function createNotification(
  userUid: string,
  input: NewNotification,
  exec: Prisma.TransactionClient = db,
) {
  const { topic, ...content } = input;
  const user = await exec.user.findUnique({
    where: { authId: userUid },
    select: { id: true, notificationPreferences: true },
  });
  if (!user) return null;
  if (topic && user.notificationPreferences?.[TOPIC_SETTING[topic]] === false) return null;
  return toApi(await exec.notification.create({ data: { ...content, userId: user.id } }));
}

/** Auth IDs of admins who can act on a work item (not suspended or deleted). */
export async function activeAdminUids(exec: Prisma.TransactionClient = db) {
  const admins = await exec.user.findMany({
    where: { role: "admin", isSuspended: false, deletedAt: null },
    select: { authId: true },
  });
  return admins.map((admin) => admin.authId);
}

/** Recipients filter: people who have not switched off "System updates and announcements". */
export const wantsSystemUpdates = {
  OR: [
    { notificationPreferences: { is: null } },
    { notificationPreferences: { is: { systemUpdatesEnabled: true } } },
  ],
};
// Scheduled broadcasts are stored with a future createdAt and stay invisible
// to the recipient until that time. The minute of slack absorbs clock drift
// between app servers and the database, so ordinary notifications never hide.
const owner = (userUid: string) => ({
  user: { authId: userUid },
  createdAt: { lte: new Date(Date.now() + 60_000) },
});
export async function listNotifications(
  userUid: string,
  opts: { unreadOnly?: boolean; limit: number },
) {
  const [rows, unreadCount] = await Promise.all([
    db.notification.findMany({
      where: { ...owner(userUid), ...(opts.unreadOnly ? { readAt: null } : {}) },
      orderBy: { createdAt: "desc" },
      take: opts.limit,
    }),
    db.notification.count({ where: { ...owner(userUid), readAt: null } }),
  ]);
  return { notifications: rows.map(toApi), unreadCount };
}
export async function markRead(userUid: string, id: string) {
  const row = await db.notification.findFirst({ where: { id, ...owner(userUid) } });
  if (!row) return false;
  await db.notification.updateMany({
    where: { id, ...owner(userUid), readAt: null },
    data: { readAt: new Date() },
  });
  return true;
}
export async function markAllRead(userUid: string) {
  return (
    await db.notification.updateMany({
      where: { ...owner(userUid), readAt: null },
      data: { readAt: new Date() },
    })
  ).count;
}
export async function deleteNotification(userUid: string, id: string) {
  return (await db.notification.deleteMany({ where: { id, ...owner(userUid) } })).count > 0;
}
export async function clearNotifications(userUid: string) {
  return (await db.notification.deleteMany({ where: owner(userUid) })).count;
}
