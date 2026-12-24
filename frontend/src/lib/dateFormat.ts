/** Today in Laos, as YYYY-MM-DD, whatever the device's timezone is. */
export const todayInLaos = (): string =>
  new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Vientiane" });

/** May this booking be used now? Mirrors isBookedNow on the server, which decides. */
export function isBookedNow(day: string, time?: string | null): boolean {
  const today = todayInLaos();
  if (day === today) return true;
  const yesterday = new Date(Date.parse(today) - 86_400_000).toISOString().slice(0, 10);
  const range = /^\s*(\d{1,2}:\d{2})\s*[-–]\s*(\d{1,2}:\d{2})\s*$/.exec(time ?? "");
  if (day !== yesterday || !range) return false;
  const [start, end] = [range[1].padStart(5, "0"), range[2].padStart(5, "0")];
  const now = new Date(Date.now() + 7 * 3_600_000).toISOString().slice(11, 16);
  return end < start && now < end;
}

/** Is an event with set dates over in Laos? Mirrors checkInEndedOn on the server, which decides: a
 *  night that runs past midnight is over when it closes, or at 06:00 when it has no end time.
 *  Booking events stay open until they are stopped. */
export function isEventPast(event: {
  dateType?: string;
  date?: string;
  endDate?: string;
  time?: string | null;
  endTime?: string | null;
}): boolean {
  const last = event.endDate || event.date;
  if (event.dateType === "booking" || !last || last >= todayInLaos()) return false;
  const clock = (value?: string | null) => /\d{1,2}:\d{2}/.exec(value ?? "")?.[0];
  return !isBookedNow(last, `${clock(event.time) ?? "18:00"} - ${clock(event.endTime) ?? "06:00"}`);
}

/** Has a booking time already begun in Laos? Mirrors hasSlotStarted on the server, which decides. */
export function hasSlotStarted(day: string, time: string): boolean {
  const today = todayInLaos();
  if (day !== today) return day < today;
  const clock = /(\d{1,2}):(\d{2})\s*(am|pm)?/i.exec(time);
  if (!clock) return false;
  const suffix = clock[3]?.toLowerCase();
  const hour = (Number(clock[1]) % (suffix ? 12 : 24)) + (suffix === "pm" ? 12 : 0);
  const now = new Date(Date.now() + 7 * 3_600_000).toISOString().slice(11, 16);
  return `${String(hour).padStart(2, "0")}:${clock[2]}` <= now;
}

/** Format an event date as DD/MM/YYYY without shifting date-only values by timezone. */
export function formatEventDateDDMMYYYY(value?: string | null): string {
  if (!value?.trim()) return "";

  const dateValue = value.trim();
  const isoDate = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/.exec(dateValue);
  const localDate = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(dateValue);

  if (isoDate) {
    const [, year, month, day] = isoDate;
    return `${day.padStart(2, "0")}/${month.padStart(2, "0")}/${year}`;
  }
  if (localDate) {
    const [, day, month, year] = localDate;
    return `${day.padStart(2, "0")}/${month.padStart(2, "0")}/${year}`;
  }

  const parsed = new Date(dateValue);
  if (Number.isNaN(parsed.getTime())) return dateValue;
  const day = String(parsed.getDate()).padStart(2, "0");
  const month = String(parsed.getMonth() + 1).padStart(2, "0");
  return `${day}/${month}/${parsed.getFullYear()}`;
}

type DateLang = "en" | "lo";

const MONTHS: Record<DateLang, string[]> = {
  en: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
  lo: ["ມັງກອນ", "ກຸມພາ", "ມີນາ", "ເມສາ", "ພຶດສະພາ", "ມິຖຸນາ", "ກໍລະກົດ", "ສິງຫາ", "ກັນຍາ", "ຕຸລາ", "ພະຈິກ", "ທັນວາ"],
};
const WEEKDAYS: Record<DateLang, string[]> = {
  en: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"],
  lo: ["ອາທິດ", "ຈັນ", "ອັງຄານ", "ພຸດ", "ພະຫັດ", "ສຸກ", "ເສົາ"],
};

/** Year, month (1-12) and day of a date value, read without timezone shifts. */
function dateParts(value?: string | null): { year: number; month: number; day: number } | null {
  const text = value?.trim();
  if (!text) return null;
  const iso = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/.exec(text);
  if (iso) return { year: +iso[1], month: +iso[2], day: +iso[3] };
  const local = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(text);
  if (local) return { year: +local[3], month: +local[2], day: +local[1] };
  const parsed = new Date(text);
  if (Number.isNaN(parsed.getTime())) return null;
  return { year: parsed.getFullYear(), month: parsed.getMonth() + 1, day: parsed.getDate() };
}

function weekday(parts: { year: number; month: number; day: number }, lang: DateLang) {
  return WEEKDAYS[lang][new Date(Date.UTC(parts.year, parts.month - 1, parts.day)).getUTCDay()];
}

/**
 * A date written out so it reads the same in every country:
 * "Sat, 12 Dec 2026" / "ເສົາ 12 ທັນວາ 2026". Unknown values are returned unchanged.
 */
export function formatEventDate(
  value: string | null | undefined,
  lang: DateLang,
  options: { weekday?: boolean } = {},
): string {
  const parts = dateParts(value);
  if (!parts || parts.month < 1 || parts.month > 12) return value?.trim() ?? "";
  const body = `${parts.day} ${MONTHS[lang][parts.month - 1]} ${parts.year}`;
  if (options.weekday === false) return body;
  return lang === "en" ? `${weekday(parts, lang)}, ${body}` : `${weekday(parts, lang)} ${body}`;
}

/** A start–end range, shortened when both days share a month: "12–14 Dec 2026". */
export function formatEventDateRange(
  start: string | null | undefined,
  end: string | null | undefined,
  lang: DateLang,
): string {
  const a = dateParts(start);
  const b = dateParts(end);
  if (!a) return formatEventDate(start, lang);
  if (!b || (a.year === b.year && a.month === b.month && a.day === b.day)) {
    return formatEventDate(start, lang);
  }
  if (a.year === b.year && a.month === b.month) {
    return `${a.day}–${b.day} ${MONTHS[lang][a.month - 1]} ${a.year}`;
  }
  return `${formatEventDate(start, lang, { weekday: false })} – ${formatEventDate(end, lang, { weekday: false })}`;
}
