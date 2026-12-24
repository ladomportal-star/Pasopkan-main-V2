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

/**
 * May a booking be used now? Only on its own day in Laos; a session that runs past midnight
 * ("20:00 - 01:00") stays open until it ends.
 */
export function isBookedNow(day: string, time: string | null | undefined, now = new Date()) {
  const lao = (at: number) => new Date(at + 7 * 60 * 60 * 1000).toISOString();
  if (day === lao(now.getTime()).slice(0, 10)) return true;
  if (day !== lao(now.getTime() - 24 * 60 * 60 * 1000).slice(0, 10)) return false;
  const range = /^\s*(\d{1,2}:\d{2})\s*[-–]\s*(\d{1,2}:\d{2})\s*$/.exec(time ?? "");
  if (!range) return false;
  const [start, end] = [range[1].padStart(5, "0"), range[2].padStart(5, "0")];
  return end < start && lao(now.getTime()).slice(11, 16) < end;
}

/**
 * The first day of an event with set dates, while check-in is still closed; null once it is open.
 * Check-in opens at midnight in Laos, or 6 hours before a start in the small hours. Booking events
 * return null: each ticket has its own day there (isBookedNow).
 */
export function checkInOpensOn(
  event: {
    dateType: string;
    startDate: Date | null;
    startTime: string | null;
    dates: { date: Date }[];
  },
  now = new Date(),
): string | null {
  if (event.dateType === "booking") return null;
  const days = [event.startDate, ...event.dates.map((d) => d.date)].filter((d) => d !== null);
  if (days.length === 0) return null;
  const first = dayOf(new Date(Math.min(...days.map((d) => d.getTime()))));
  const midnight = Date.parse(`${first}T00:00:00+07:00`);
  const clock = /^\s*(\d{1,2}):(\d{2})(?!.*pm)/i.exec(event.startTime ?? "");
  const starts = clock ? midnight + (Number(clock[1]) * 60 + Number(clock[2])) * 60_000 : Infinity;
  return now.getTime() < Math.min(midnight, starts - 6 * 3600_000) ? first : null;
}
/** "5:00 PM" or "17:00" as "17:00". */
export function clockOf(value: string | null | undefined): string | null {
  const m = /(\d{1,2}):(\d{2})\s*(am|pm)?/i.exec(value ?? "");
  if (!m) return null;
  let hour = Number(m[1]);
  const suffix = m[3]?.toLowerCase();
  if (suffix === "pm" && hour < 12) hour += 12;
  if (suffix === "am" && hour === 12) hour = 0;
  if (hour > 23 || Number(m[2]) > 59) return null;
  return `${String(hour).padStart(2, "0")}:${m[2]}`;
}

/** Has a booking time already begun in Laos? Times without a clock time never count as begun. */
export function hasSlotStarted(day: string, time: string, now = new Date()): boolean {
  const lao = new Date(now.getTime() + 7 * 3600_000).toISOString();
  if (day !== lao.slice(0, 10)) return day < lao.slice(0, 10);
  const start = clockOf(time);
  return start !== null && start <= lao.slice(11, 16);
}

type EventDays = {
  dateType: string;
  startDate: Date | null;
  startTime: string | null;
  endDate: Date | null;
  endTime: string | null;
  dates: { date: Date }[];
};
/**
 * The last day of an event with set dates, once it is over in Laos; null before that. A night that
 * runs past midnight is over when it closes, or at 06:00 when the event has no end time. Booking
 * events return null: each ticket has its own day there (isBookedNow).
 */
export function checkInEndedOn(event: EventDays, now = new Date()): string | null {
  if (event.dateType === "booking") return null;
  const last = [event.startDate, event.endDate, ...event.dates.map((d) => d.date)]
    .flatMap((d) => (d ? [dayOf(d)] : []))
    .sort()
    .at(-1);
  if (!last || last >= laosToday(now)) return null;
  const hours = `${clockOf(event.startTime) ?? "18:00"} - ${clockOf(event.endTime) ?? "06:00"}`;
  return isBookedNow(last, hours, now) ? null : last;
}
/** Is a ticket's day over? The guest's e-ticket and the gate use the same rules. */
export function isTicketOver(
  order: { selectedDate: string | null; selectedTime: string | null; event: EventDays },
  now = new Date(),
): boolean {
  if (order.event.dateType !== "booking") return checkInEndedOn(order.event, now) !== null;
  const day = /^\d{4}-\d{2}-\d{2}/.exec(order.selectedDate ?? "")?.[0];
  return Boolean(day && day < laosToday(now) && !isBookedNow(day, order.selectedTime, now));
}
/** What checkInOpensOn and checkInEndedOn read. */
export const eventDaysSelect = {
  dateType: true,
  startDate: true,
  startTime: true,
  endDate: true,
  endTime: true,
  dates: { select: { date: true } },
} as const;
