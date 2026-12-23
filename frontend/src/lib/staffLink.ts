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

/** The scanner's address for one event, e.g. "/staff-scan/workshop-pizza". */
export const scannerPath = (event: { id: string | number; slug?: string | null }): string =>
  `/staff-scan/${encodeURIComponent(String(event.slug || event.id))}`;
