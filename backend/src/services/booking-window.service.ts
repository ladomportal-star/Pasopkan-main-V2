import { db } from "../config/database.ts";
import type { Prisma } from "../lib/prisma.ts";

/** Buyers can book a booking event from today up to this many days ahead (today included). */
export const BOOKING_WINDOW_DAYS = 30;
const DAY_MS = 86_400_000;
const LIVE = ["published", "sold_out"] as const;

export const laosToday = (now: Date) =>
  new Date(now.getTime() + 7 * 3600_000).toISOString().slice(0, 10);
const dayOf = (d: Date) => d.toISOString().slice(0, 10);

/**
 * Booking events have no end date: they stay open until an admin or the organizer stops them.
 * Sales run on real dates, so keep each live booking event's dates filled up to
 * BOOKING_WINDOW_DAYS ahead, repeating its weekdays with the latest slots for that weekday.
 * Returns how many dates were added.
 */
export async function extendBookingWindows(now = new Date()): Promise<number> {
  const today = laosToday(now);
  const lastDay = dayOf(
    new Date(Date.parse(`${today}T00:00:00Z`) + (BOOKING_WINDOW_DAYS - 1) * DAY_MS),
  );
  const events = await db.event.findMany({
    where: { dateType: "booking", status: { in: [...LIVE] } },
    select: {
      id: true,
      dates: {
        orderBy: { date: "asc" },
        select: { date: true, startTime: true, endTime: true, timeSlots: true, capacity: true },
      },
    },
  });
  let added = 0;
  for (const event of events) {
    if (!event.dates.length) continue;
    // The newest day for each weekday carries that weekday's current slots and capacity.
    const template = new Map<number, (typeof event.dates)[number]>();
    for (const row of event.dates) template.set(row.date.getUTCDay(), row);
    const last = dayOf(event.dates[event.dates.length - 1].date);
    const rows: Prisma.EventDateCreateManyInput[] = [];
    for (
      let t = Math.max(Date.parse(`${last}T00:00:00Z`) + DAY_MS, Date.parse(`${today}T00:00:00Z`));
      t <= Date.parse(`${lastDay}T00:00:00Z`);
      t += DAY_MS
    ) {
      const date = new Date(t);
      const like = template.get(date.getUTCDay());
      if (!like) continue;
      rows.push({
        eventId: event.id,
        date,
        startTime: like.startTime,
        endTime: like.endTime,
        timeSlots: (like.timeSlots ?? undefined) as Prisma.InputJsonValue | undefined,
        capacity: like.capacity,
      });
    }
    if (!rows.length) continue;
    await db.$transaction([
      db.eventDate.createMany({ data: rows }),
      db.event.update({ where: { id: event.id }, data: { endDate: rows[rows.length - 1].date } }),
    ]);
    added += rows.length;
  }
  return added;
}

/** The last day buyers may book right now (Vientiane date, YYYY-MM-DD). */
export function lastBookableDay(now = new Date()): string {
  const today = laosToday(now);
  return dayOf(new Date(Date.parse(`${today}T00:00:00Z`) + (BOOKING_WINDOW_DAYS - 1) * DAY_MS));
}
