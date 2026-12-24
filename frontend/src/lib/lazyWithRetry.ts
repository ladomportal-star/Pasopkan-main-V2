import { ComponentType, lazy } from 'react';

const RELOADED_KEY = 'psk_chunk_refresh';

/**
 * Imports a separate file of the app. If it cannot be fetched (e.g. following a deployment
 * where the file names changed), the window reloads once so the browser gets the new names.
 */
export function importOrReload<T>(factory: () => Promise<T>): Promise<T> {
  return factory().catch((error) => {
    const refreshed = sessionStorage.getItem(RELOADED_KEY);
    if (!refreshed) {
      sessionStorage.setItem(RELOADED_KEY, 'true');
      window.location.reload();
      return new Promise<T>(() => {});
    }
    sessionStorage.removeItem(RELOADED_KEY);
    throw error;
  });
}

/** A page or panel in its own file. `preload` downloads the file ahead, without ever reloading. */
export function lazyWithRetry<T extends ComponentType<any>>(factory: () => Promise<{ default: T }>) {
  return Object.assign(lazy(() => importOrReload(factory)), {
    preload: () => void factory().catch(() => {}),
  });
}
