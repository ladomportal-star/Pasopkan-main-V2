/** Today in Laos, as YYYY-MM-DD, whatever the device's timezone is. */
export const todayInLaos = (): string =>
  new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Vientiane" });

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
