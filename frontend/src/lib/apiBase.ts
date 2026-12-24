const configuredApiOrigin = String(import.meta.env?.VITE_API_URL ?? "").trim();

if (configuredApiOrigin && !/^https?:\/\//i.test(configuredApiOrigin)) {
  throw new Error(
    "VITE_API_URL must be an absolute http(s) origin, for example https://api.pasopkan.la",
  );
}

/** Fully-qualified in production; same-origin in local development. */
export const API_BASE_URL = `${configuredApiOrigin.replace(/\/+$/, "")}/api`;

/** Build an API URL without duplicating or omitting the `/api` prefix. */
export function apiUrl(path: string): string {
  return `${API_BASE_URL}${path.startsWith("/") ? path : `/${path}`}`;
}
