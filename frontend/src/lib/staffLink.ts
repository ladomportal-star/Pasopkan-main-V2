import { safeStorage } from "./storage";

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** The staff entry's id as 22 letters instead of 36, so the link is short enough to send. */
export function toStaffKey(id: string): string {
  const bytes = id.replace(/-/g, "").match(/../g)!.map((hex) => parseInt(hex, 16));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** The staff entry's id from a link's key, or null when the key was copied incompletely. */
export function fromStaffKey(key: string): string | null {
  try {
    const hex = Array.from(atob(key.replace(/-/g, "+").replace(/_/g, "/")), (c) =>
      c.charCodeAt(0).toString(16).padStart(2, "0"),
    ).join("");
    const id = hex.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5");
    return UUID.test(id) ? id : null;
  } catch {
    return null;
  }
}

const storageKey = (eventRef: string) => `staffLink:${eventRef}`;

/** Keep the pass on this phone, so staff can reload the scanner without the full link. */
export const savedStaffPass = {
  get: (eventRef: string): string | null => safeStorage.getItem(storageKey(eventRef)),
  set: (eventRef: string, id: string) => safeStorage.setItem(storageKey(eventRef), id),
  remove: (eventRef: string) => safeStorage.removeItem(storageKey(eventRef)),
};

/** Browsers inside chat apps. Staff often move on to Chrome or Safari from there for the camera,
 *  and only the address goes with them, so it has to keep the key. */
export const inChatAppBrowser = (): boolean =>
  /FBAN|FBAV|FB_IAB|Instagram|Line\/|MicroMessenger|Telegram|WhatsApp|; wv\)/i.test(navigator.userAgent);

/** The link staff receive. It has no event name: each Lao letter becomes 9 characters once copied. */
export const staffLinkPath = (id: string): string => `/s/${toStaffKey(id)}`;

/** The scanner's address for one event, e.g. "/staff-scan/workshop-pizza". */
export const scannerPath = (event: { id: string | number; slug?: string | null }): string =>
  `/staff-scan/${encodeURIComponent(String(event.slug || event.id))}`;
