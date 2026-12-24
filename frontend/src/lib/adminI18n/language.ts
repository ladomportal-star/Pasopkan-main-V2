/** The language of the admin screens. Kept apart from their texts, so that LanguageProvider,
 *  which every visitor loads, does not bring the whole admin dictionary with it. */
let active: "lo" | "en" = "lo";

export function setAdminLanguage(lang: "lo" | "en") {
  active = lang;
}

export function adminLanguage() {
  return active;
}
