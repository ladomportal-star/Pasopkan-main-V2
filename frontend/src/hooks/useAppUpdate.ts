import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';

const ENTRY = /\/assets\/index-[\w-]+\.js/;
const CHECK_EVERY_MS = 5 * 60_000;
const MIN_GAP_MS = 60_000;
const FIRST_CHECK_MS = 15_000;
// Pages where a reload could lose what the person is typing or paying for.
const BUSY_PATHS = /^\/(create|checkout|payment|staff-scanner|staff-scan\/|s\/)/i;

/** The entry script this page is running, e.g. "/assets/index-abc123.js". */
function runningEntry(): string | null {
  const script = document.querySelector<HTMLScriptElement>('script[type="module"][src*="/assets/index-"]');
  return script?.getAttribute('src')?.match(ENTRY)?.[0] ?? null;
}

/**
 * Keeps open tabs and home-screen apps on the latest deploy. A phone can keep the site open
 * for days, still running the old code. When a newer version is live, the app reloads the next
 * time the person changes page or comes back to it, except on pages where they may be busy.
 */
export function useAppUpdate() {
  const location = useLocation();
  const updateReady = useRef(false);
  const lastCheck = useRef(0);
  const running = useRef<string | null>(null);

  useEffect(() => {
    running.current = runningEntry();
    if (!running.current) return; // Development server: nothing to compare.

    const check = async () => {
      if (updateReady.current || Date.now() - lastCheck.current < MIN_GAP_MS) return;
      lastCheck.current = Date.now();
      try {
        const res = await fetch(`/?app-version=${Date.now()}`, { cache: 'no-store' });
        if (!res.ok) return;
        const live = (await res.text()).match(ENTRY)?.[0];
        if (live && live !== running.current) updateReady.current = true;
      } catch {
        // Offline or blocked: try again later.
      }
    };

    const onVisible = () => {
      if (document.visibilityState !== 'visible') return;
      if (updateReady.current && !BUSY_PATHS.test(window.location.pathname)) {
        window.location.reload();
        return;
      }
      void check().then(() => {
        if (updateReady.current && !BUSY_PATHS.test(window.location.pathname)) window.location.reload();
      });
    };

    // The page was just loaded, so the first check can wait until everything is on the screen.
    const first = window.setTimeout(() => void check(), FIRST_CHECK_MS);
    const timer = window.setInterval(() => void check(), CHECK_EVERY_MS);
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('pageshow', onVisible);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('pageshow', onVisible);
    };
  }, []);

  // On a page change, load the new version at the page the person is going to.
  useEffect(() => {
    if (updateReady.current && !BUSY_PATHS.test(location.pathname)) {
      window.location.reload();
      return;
    }
    void (async () => {
      if (!running.current || updateReady.current || Date.now() - lastCheck.current < MIN_GAP_MS) return;
      lastCheck.current = Date.now();
      try {
        const res = await fetch(`/?app-version=${Date.now()}`, { cache: 'no-store' });
        const live = res.ok ? (await res.text()).match(ENTRY)?.[0] : undefined;
        if (live && live !== running.current) updateReady.current = true;
      } catch {
        // Ignore; the timer checks again.
      }
    })();
  }, [location.pathname]);
}
