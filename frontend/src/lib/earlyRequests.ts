/**
 * Requests that start before the app itself has downloaded. `src/boot.ts` begins the ones the
 * opened page needs; `lib/api.ts` picks each answer up once instead of asking again. Anything
 * unusual (an error, another account, an old answer) is ignored and the app asks normally, so
 * this only ever saves time.
 */
interface EarlyRequest {
  token: string | null;
  startedAt: number;
  response: Promise<Response | null>;
}

declare global {
  interface Window {
    __pasopkanEarly?: Record<string, EarlyRequest>;
  }
}

const MAX_AGE_MS = 15_000;

/** The headers of an API request. Without a body or account it stays a "simple" request, which
 *  the browser sends at once instead of first asking the API's server for permission. */
export function requestHeaders(token: string | null, hasBody: boolean): Record<string, string> {
  return {
    ...(hasBody ? { "Content-Type": "application/json" } : {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

export function startEarlyRequest(method: string, url: string, token: string | null, body?: string) {
  const early = (window.__pasopkanEarly ??= {});
  const response = fetch(url, { method, headers: requestHeaders(token, body !== undefined), body }).catch(
    () => null,
  );
  early[`${method} ${url} ${body ?? ""}`] = { token, startedAt: Date.now(), response };
  return response;
}

/** The answer to a request that boot already sent, or null when the app must ask itself. */
export async function takeEarlyRequest(
  method: string,
  url: string,
  token: string | null,
  body?: string,
): Promise<Response | null> {
  const early = typeof window === "undefined" ? undefined : window.__pasopkanEarly;
  const key = `${method} ${url} ${body ?? ""}`;
  const found = early?.[key];
  if (!early || !found) return null;
  delete early[key];
  if (found.token !== token || Date.now() - found.startedAt > MAX_AGE_MS) return null;
  const response = await found.response;
  return response?.ok ? response : null;
}
