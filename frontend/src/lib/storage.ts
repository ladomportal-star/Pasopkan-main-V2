class SafeStorage {
  private memoryStorage: Record<string, string> = {};

  private isLocalStorageAvailable(): boolean {
    try {
      // Only look: a test write here would tell every other open tab that storage changed.
      return typeof window !== 'undefined' && Boolean(window.localStorage);
    } catch (e) {
      return false;
    }
  }

  getItem(key: string): string | null {
    let localVal: string | null = null;
    if (this.isLocalStorageAvailable()) {
      try {
        localVal = window.localStorage.getItem(key);
      } catch (e) {
        console.warn('Storage read failed. Using memory fallback.', e);
      }
    }
    if (localVal !== null && localVal !== undefined) {
      this.memoryStorage[key] = localVal;
      return localVal;
    }
    return this.memoryStorage[key] !== undefined ? this.memoryStorage[key] : null;
  }

  /**
   * Attempt quota recovery by trimming disposable items and oversized caching keys
   */
  private recoverQuota(targetKey: string, targetValue: string): boolean {
    if (typeof window === 'undefined' || !window.localStorage) return false;

    // 1. First priority disposable / transient keys to purge
    const disposableKeys = [
      'eventDraft',
      'pasopkan_notif_last_refresh'
    ];

    for (const dKey of disposableKeys) {
      if (dKey !== targetKey) {
        try {
          window.localStorage.removeItem(dKey);
        } catch (_) {}
      }
    }

    // Try writing after clearing disposable keys
    try {
      window.localStorage.setItem(targetKey, targetValue);
      return true;
    } catch (_) {}

    // 2. Clear non-essential large assets if quota is still exceeded
    // Oversized base64 profile pictures or temporary staff caches can exceed 2-4MB
    const largeCacheKeys = [
      'pasopkan_user_profile_pic',
      'pasopkan_staff_links',
      'pasopkan_user_notifications'
    ];

    for (const lKey of largeCacheKeys) {
      if (lKey !== targetKey) {
        try {
          window.localStorage.removeItem(lKey);
        } catch (_) {}
      }
    }

    try {
      window.localStorage.setItem(targetKey, targetValue);
      return true;
    } catch (_) {}

    // Browser storage is for small preferences/session values only. Business
    // records (attendees, tickets, notifications) must never be compacted or
    // silently rewritten here; those belong in the backend database.
    try {
      window.localStorage.setItem(targetKey, targetValue);
      return true;
    } catch (_) {
      return false;
    }
  }

  setItem(key: string, value: string): void {
    const strVal = String(value);
    this.memoryStorage[key] = strVal;

    if (this.isLocalStorageAvailable()) {
      try {
        window.localStorage.setItem(key, strVal);
      } catch (e) {
        console.warn(`Storage write failed for key "${key}". Attempting quota recovery...`, e);
        const recovered = this.recoverQuota(key, strVal);
        if (!recovered) {
          console.warn(`Quota recovery write could not persist "${key}" to localStorage. Retained safely in memory storage.`);
        }
      }
    }
  }

  removeItem(key: string): void {
    delete this.memoryStorage[key];
    if (this.isLocalStorageAvailable()) {
      try {
        window.localStorage.removeItem(key);
      } catch (e) {
        console.warn('Storage deletion failed. Using memory fallback.', e);
      }
    }
  }

  clear(): void {
    this.memoryStorage = {};
    if (this.isLocalStorageAvailable()) {
      try {
        window.localStorage.clear();
      } catch (e) {
        console.warn('Storage clear failed. Using memory fallback.', e);
      }
    }
  }
}

export const safeStorage = new SafeStorage();

