import type { Prisma } from "../lib/prisma.ts";
import { db } from "../config/database.ts";

/** One day's organizer settings, saved from "Manage bookings" (keyed by YYYY-MM-DD). */
export interface DayOverride {
  isClosed?: boolean;
  notes?: string;
  slotOverrides?: Record<string, { isPaused?: boolean; extraCapacity?: number }>;
}

type Client = Prisma.TransactionClient | typeof db;

export const bookingOverridesKey = (eventId: string) => `booking_overrides:${eventId}`;

export async function readBookingOverrides(
  client: Client,
  eventId: string,
): Promise<Record<string, DayOverride>> {
  const row = await client.siteSetting.findUnique({ where: { id: bookingOverridesKey(eventId) } });
  const data = row?.data;
  return data && typeof data === "object" && !Array.isArray(data)
    ? (data as Record<string, DayOverride>)
    : {};
}

/** Why a booking date/slot cannot be sold, or null when it is open. */
export function bookingBlockReason(
  overrides: Record<string, DayOverride>,
  date: string,
  slot: string,
): string | null {
  const day = overrides[date];
  if (!day) return null;
  if (day.isClosed) return "The organizer has closed booking for this day";
  if (day.slotOverrides?.[slot]?.isPaused)
    return "The organizer has paused this time slot";
  return null;
}

/**
 * What buyers may see: closed days and paused slots from today on.
 * Organizer notes stay private.
 */
export function publicBookingClosures(
  overrides: Record<string, DayOverride>,
  today = new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10),
) {
  const closures: Record<string, { closed: boolean; pausedSlots: string[] }> = {};
  for (const [date, day] of Object.entries(overrides)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < today || !day) continue;
    const pausedSlots = Object.entries(day.slotOverrides ?? {})
      .filter(([, slot]) => slot?.isPaused)
      .map(([slot]) => slot);
    if (day.isClosed || pausedSlots.length)
      closures[date] = { closed: !!day.isClosed, pausedSlots };
  }
  return closures;
}
