/** Run work that is not needed for the first screen: a moment after the page has loaded, so it
 *  does not compete with the pictures, and only while the phone is not busy. */
export function whenIdle(work: () => void): () => void {
  let cancelled = false;
  const run = () => {
    if (!cancelled) work();
  };
  const wait = () => window.setTimeout(() => {
    if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(run, { timeout: 3000 });
    else run(); // Safari
  }, 1500);
  if (document.readyState === 'complete') wait();
  else window.addEventListener('load', wait, { once: true });
  return () => {
    cancelled = true;
    window.removeEventListener('load', wait);
  };
}

/** False for visitors who asked their phone to save data, or whose connection is very slow. */
export function mayDownloadAhead(): boolean {
  const connection = (navigator as Navigator & {
    connection?: { saveData?: boolean; effectiveType?: string };
  }).connection;
  return !connection?.saveData && !/2g/.test(connection?.effectiveType ?? '');
}
