/** The page files that are worth fetching before the app itself is ready. */
export type StartPage =
  | 'Account'
  | 'ApprovalCenter'
  | 'CategoryEvents'
  | 'Checkout'
  | 'Dashboard'
  | 'EventDetails'
  | 'Help'
  | 'Login'
  | 'StaffScanner';

export const EVENTS_PATH = '/events?limit=100';
export const HOME_HERO_PATH = '/site-settings/home_hero';
export const LOGIN_PICTURE_PATH = '/site-settings/login_picture';
/** Tailwind's `lg` size, from which the login page shows its picture. */
export const COMPUTER_SCREEN = '(min-width: 64rem)';

/**
 * What an opened address will need: its page file, and the first things that page asks the API
 * for. The paths must be written exactly as the pages ask for them; a wrong one costs one wasted
 * request and changes nothing else.
 */
export function startPlan(pathname: string, signedIn: boolean): { page?: StartPage; data: string[] } {
  const path = pathname.replace(/\/+$/, '') || '/';
  if (path === '/') return { data: [EVENTS_PATH, HOME_HERO_PATH, '/blogs'] };
  const event = /^\/event\/([^/]+)$/.exec(path);
  if (event) return { page: 'EventDetails', data: [`/events/${event[1]}`] };
  if (/^\/category\/[^/]+$/.test(path)) return { page: 'CategoryEvents', data: [EVENTS_PATH] };
  if (/^\/(s|staff-scan)\/[^/]+$/.test(path)) return { page: 'StaffScanner', data: [] };
  if (/^\/(login|register)$/i.test(path)) return { page: 'Login', data: [LOGIN_PICTURE_PATH] };
  if (path === '/help') return { page: 'Help', data: ['/site-settings/support'] };
  const account: Record<string, { page: StartPage; data: string[] }> = {
    '/dashboard': { page: 'Dashboard', data: ['/tickets'] },
    '/checkout': { page: 'Checkout', data: [] },
    '/account': { page: 'Account', data: [] },
    '/PskAdmin': { page: 'ApprovalCenter', data: [] },
  };
  // Signed out, these pages open the sign-in page instead.
  if (account[path]) return signedIn ? account[path] : { page: 'Login', data: [LOGIN_PICTURE_PATH] };
  return { data: [] };
}
