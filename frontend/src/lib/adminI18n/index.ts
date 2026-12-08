import { ADMIN_EN } from "./en";

/**
 * PskAdmin text is written in Lao; English comes from ADMIN_EN, keyed by the Lao text.
 * LanguageProvider sets the active language before its children render, and the
 * dashboard reads useLanguage(), so a language switch re-renders every admin screen.
 */
let active: "lo" | "en" = "lo";

export function setAdminLanguage(lang: "lo" | "en") {
  active = lang;
}

export function adminLanguage() {
  return active;
}

/** Locale for numbers and dates on admin screens. */
export function adminLocale() {
  return active === "en" ? "en-GB" : "lo-LA";
}

/**
 * Translate a Lao admin string. Values fill {0}, {1}... in both languages.
 * Missing English falls back to Lao, so nothing ever shows blank.
 */
export function tr(lao: string, ...values: Array<string | number>): string {
  const text = active === "en" ? (ADMIN_EN[lao] ?? lao) : lao;
  return values.length
    ? text.replace(/\{(\d+)\}/g, (match, i: string) => (values[Number(i)] ?? match).toString())
    : text;
}

/** For a Lao word whose English depends on context (e.g. singular vs plural). */
export function trAs(lao: string, english: string): string {
  return active === "en" ? english : lao;
}

/** Same names the public site uses for the stored English category keys. */
const CATEGORY_NAMES: Record<string, { en: string; lo: string }> = {
  Sports: { en: "Adventure and Tour", lo: "ການຜະຈົນໄພ ແລະ ທ່ອງທ່ຽວ" },
  Festival: { en: "Festivals", lo: "ເທດສະການ" },
  Workshop: { en: "Workshops", lo: "ເວີກຊັອບ" },
  Voucher: { en: "Voucher and Booking", lo: "Voucher ແລະ ການຈອງ" },
  Other: { en: "Other", lo: "ອື່ນໆ" },
};

export function categoryName(category: string | null | undefined): string {
  if (!category) return "";
  return CATEGORY_NAMES[category]?.[active] ?? category;
}
