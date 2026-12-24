/**
 * Whether this browser may hold a sign-in: a saved Supabase session, or the address Google
 * returns to. When it holds none, the page can open at once as signed out, without first
 * downloading the sign-in library. Any doubt counts as "maybe".
 */
export function maySignIn(): boolean {
  try {
    if (/[?#&](access_token|refresh_token|code|error|type)=/.test(window.location.search + window.location.hash)) {
      return true;
    }
    for (let i = 0; i < window.localStorage.length; i += 1) {
      if (/^sb-.+-auth-token/.test(window.localStorage.key(i) ?? '')) return true;
    }
    return false;
  } catch {
    return true;
  }
}

/** The saved access token when it is still good for a while; the app refreshes it otherwise. */
export function freshToken(token: string | null, now = Date.now()): string | null {
  try {
    const payload = (token ?? '').split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const expires = Number(JSON.parse(atob(payload)).exp) * 1000;
    return expires > now + 3 * 60_000 ? token : null;
  } catch {
    return null;
  }
}
