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
