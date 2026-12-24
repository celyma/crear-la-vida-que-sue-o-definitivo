import { registerSW } from 'virtual:pwa-register';

type SwUpdateTrigger = (reloadPage?: boolean) => Promise<void>;

let swRegistration: ServiceWorkerRegistration | null = null;
let triggerSwUpdate: SwUpdateTrigger | null = null;
let initialized = false;
let lastUpdateCheckMs = 0;
let controllerChangeWired = false;

const SW_RELOAD_GUARD_KEY = 'cely_sw_reloaded_at_v1';

function canSafelyReloadForUpdate(): boolean {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return false;
  }
  try {
    const raw = window.sessionStorage.getItem(SW_RELOAD_GUARD_KEY);
    const prev = raw ? Number(raw) : 0;
    if (Number.isFinite(prev) && Date.now() - prev < 12000) {
      return false;
    }
    window.sessionStorage.setItem(SW_RELOAD_GUARD_KEY, String(Date.now()));
    return true;
  } catch {
    return false;
  }
}

async function requestPersistentOfflineStorage(): Promise<void> {
  if (typeof navigator === 'undefined') return;
  try {
    const storage = navigator.storage;
    if (!storage || typeof storage.persist !== 'function') return;
    const already = typeof storage.persisted === 'function' ? await storage.persisted() : false;
    if (!already) {
      await storage.persist();
    }
  } catch {
    // Ignore unsupported storage persistence APIs (older WebKit/private contexts)
  }
}

export async function checkForAppUpdate(force = false): Promise<boolean> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return false;
  if (typeof navigator !== 'undefined' && !navigator.onLine) return false;

  const now = Date.now();
  if (!force && now - lastUpdateCheckMs < 25000) {
    return false;
  }
  lastUpdateCheckMs = now;

  try {
    const reg =
      swRegistration || (await navigator.serviceWorker.getRegistration().catch(() => null)) || null;
    if (reg) {
      swRegistration = reg;
      await reg.update();
      if (reg.waiting && triggerSwUpdate) {
        await triggerSwUpdate(true);
        return true;
      }
      return true;
    }
  } catch {
    // Ignore transient offline or SW check errors
  }
  return false;
}

async function cleanupLegacyDevServiceWorkers(): Promise<void> {
  try {
    const regs = await navigator.serviceWorker.getRegistrations();
    for (const reg of regs) {
      const urls = [reg.active?.scriptURL, reg.waiting?.scriptURL, reg.installing?.scriptURL].filter(
        Boolean
      ) as string[];
      if (urls.some((u) => u.includes('dev-sw.js'))) {
        await reg.unregister().catch(() => false);
      }
    }
    if ('caches' in window) {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((k) => k.includes('workbox') || k.includes('precache'))
          .map((k) => caches.delete(k).catch(() => false))
      );
    }
  } catch {
    // Ignore SW cleanup errors in restricted contexts
  }
}

export function registerAppAutoUpdates(): void {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;

  void requestPersistentOfflineStorage();

  if (!('serviceWorker' in navigator)) return;

  if (import.meta.env.DEV) {
    void (async () => {
      await cleanupLegacyDevServiceWorkers();
      try {
        swRegistration = await navigator.serviceWorker.register('/sw-notifications.js', {
          scope: '/',
          updateViaCache: 'none',
        });
      } catch {
        // Ignore registration errors in restricted dev iframes
      }
    })();
    return;
  }

  let hasController = Boolean(navigator.serviceWorker.controller);

  if (!controllerChangeWired) {
    controllerChangeWired = true;
    let refreshing = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hasController) {
        hasController = Boolean(navigator.serviceWorker.controller);
        return;
      }
      if (refreshing || !canSafelyReloadForUpdate()) return;
      refreshing = true;
      window.location.reload();
    });
  }

  triggerSwUpdate = registerSW({
    immediate: true,
    onRegisteredSW(_swUrl, registration) {
      if (!registration) return;
      swRegistration = registration;

      // Check for newer app version right away when online
      void checkForAppUpdate(true);

      // Re-check periodically while open
      window.setInterval(() => {
        void checkForAppUpdate(false);
      }, 10 * 60 * 1000);
    },
    onNeedRefresh() {
      if (triggerSwUpdate) {
        void triggerSwUpdate(true);
      }
    },
    onOfflineReady() {
      // App assets cached for offline use
    },
  });

  window.addEventListener('online', () => {
    void checkForAppUpdate(true);
  });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      void checkForAppUpdate(false);
    }
  });

  // Safari / iOS bfcache restore
  window.addEventListener('pageshow', (event) => {
    if ((event as PageTransitionEvent).persisted) {
      void checkForAppUpdate(false);
    }
  });
}
