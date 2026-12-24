/**
 * Runs before the app: a very small file that the page loads first. While the app's code is
 * still downloading it already asks the API for the data of the opened page, and fetches that
 * page's own file and its main picture. See `earlyStart` in vite.config.ts, which builds this
 * file and fills in __PAGE_FILES__. Everything here is optional: without it the app only
 * starts a little later.
 */
import { apiUrl } from './lib/apiBase';
import { startEarlyRequest } from './lib/earlyRequests';
import { EVENT_PICTURE_SIZES, HERO_SIZES, largeImage, publicMediaUrl } from './lib/media';
import { freshToken, maySignIn } from './lib/savedSession';
import { COMPUTER_SCREEN, HOME_HERO_PATH, LOGIN_PICTURE_PATH, startPlan, type StartPage } from './lib/startPlan';

declare const __PAGE_FILES__: Record<StartPage | 'signIn', string[]>;

function fetchFiles(files: string[]) {
  for (const href of files) {
    const link = document.createElement('link');
    link.rel = 'modulepreload';
    link.crossOrigin = '';
    link.href = href;
    document.head.appendChild(link);
  }
}

function fetchPicture(url: unknown, sizes: string) {
  if (typeof url !== 'string' || !url) return;
  const picture = largeImage(url.trim());
  const img = new Image();
  img.fetchPriority = 'high';
  // The same candidates as on the page, so the page reuses this download.
  img.sizes = sizes;
  if (picture.srcSet) img.srcset = picture.srcSet;
  img.src = picture.src;
}

function start() {
  const returning = maySignIn();
  let saved: string | null = null;
  try {
    saved = window.localStorage.getItem('token');
  } catch {
    // Storage can be unavailable (private mode): open as signed out.
  }
  const plan = startPlan(window.location.pathname, returning);
  if (returning || plan.page === 'Login') fetchFiles(__PAGE_FILES__.signIn);
  if (plan.page) fetchFiles(__PAGE_FILES__[plan.page]);

  // Someone who may be signed in is served with their own account or not early at all.
  const token = returning ? freshToken(saved) : null;
  if (returning && !token) return;
  if (token) void startEarlyRequest('POST', apiUrl('/account/sync'), token, '{}');
  for (const path of plan.data) {
    if (path === LOGIN_PICTURE_PATH && !window.matchMedia(COMPUTER_SCREEN).matches) continue;
    const answer = startEarlyRequest('GET', apiUrl(path), token);
    if (path !== HOME_HERO_PATH && path !== LOGIN_PICTURE_PATH && plan.page !== 'EventDetails') continue;
    void answer
      .then((response) => (response?.ok ? response.clone().json() : null))
      .then((body) => {
        if (path === HOME_HERO_PATH) fetchPicture(body?.data?.slides?.[0]?.imageUrl, HERO_SIZES);
        else if (path === LOGIN_PICTURE_PATH) fetchPicture(body?.data?.imageUrl, '50vw');
        else {
          const cover = String(body?.event?.coverImageUrl ?? '');
          fetchPicture(publicMediaUrl(cover, import.meta.env.VITE_SUPABASE_URL) ?? cover, EVENT_PICTURE_SIZES);
        }
      })
      .catch(() => {});
  }
}

try {
  start();
} catch {
  // The app loads the page as usual.
}
