import { registerSW } from 'virtual:pwa-register';
import { EXPENSE_CATEGORY_ICONS, ILLUSTRATIONS, INCOME_CATEGORY_ICONS } from '../types.ts';

type SwUpdateTrigger = (reloadPage?: boolean) => Promise<void>;

export type OfflineCacheState =
  | 'checking'
  | 'ready'
  | 'preparing'
  | 'missing'
  | 'dev-preview'
  | 'unsupported';

let swRegistration: ServiceWorkerRegistration | null = null;
let triggerSwUpdate: SwUpdateTrigger | null = null;
let initialized = false;
let lastUpdateCheckMs = 0;
let controllerChangeWired = false;
let iconsWarmed = false;
let offlineCacheState: OfflineCacheState = 'checking';

const offlineStatusListeners = new Set<(state: OfflineCacheState) => void>();

function emitOfflineState(next: OfflineCacheState): void {
  offlineCacheState = next;
  offlineStatusListeners.forEach((cb) => cb(next));
}

export function getOfflineCacheState(): OfflineCacheState {
  return offlineCacheState;
}

export function subscribeOfflineCacheState(
  listener: (state: OfflineCacheState) => void
): () => void {
  offlineStatusListeners.add(listener);
  listener(offlineCacheState);
  return () => {
    offlineStatusListeners.delete(listener);
  };
}

const SW_RELOAD_GUARD_KEY = 'cely_sw_reloaded_at_v1';
const LOCAL_IMAGES_CACHE_NAME = 'local-images-cache';

const EXTRA_OFFLINE_ICONS = [
  '/assets/aistudio/IMG_2671_50642236.png',
  '/apple-touch-icon.png',
  '/pwa-192x192.png',
  '/pwa-512x512.png',
  '/pwa-maskable-512x512.png',
  '/src/assets/images/fitness_correr_sticker_1798731149092.jpg',
  '/src/assets/images/fitness_medidas_sticker_1798731148399.jpg',
  '/src/assets/images/fitness_nutricion_sticker_1798731148664.jpg',
];

async function getAllOfflineImageUrls(): Promise<string[]> {
  return Array.from(
    new Set(
      [
        ...Object.values(ILLUSTRATIONS),
        ...Object.values(EXPENSE_CATEGORY_ICONS),
        ...Object.values(INCOME_CATEGORY_ICONS),
        ...EXTRA_OFFLINE_ICONS,
      ].filter((u) => typeof u === 'string' && u.startsWith('/'))
    )
  );
}

async function hasCachedAppShellAndImages(): Promise<{ shell: boolean; imagesReady: boolean }> {
  if (typeof window === 'undefined' || !('caches' in window)) {
    return { shell: false, imagesReady: false };
  }
  let shell = false;
  const cachedPaths = new Set<string>();
  try {
    const keys = await window.caches.keys();
    for (const key of keys) {
      if (!key.includes('precache') && !key.includes('workbox') && key !== LOCAL_IMAGES_CACHE_NAME) {
        continue;
      }
      const cache = await window.caches.open(key);
      const cachedEntries = await cache.keys();
      for (const req of cachedEntries) {
        try {
          const pathname = new URL(req.url).pathname;
          cachedPaths.add(pathname);
          if (
            (key.includes('precache') || key.includes('workbox')) &&
            (pathname === '/index.html' || pathname === '/')
          ) {
            shell = true;
          }
        } catch {
          // Ignore malformed cache keys
        }
      }
    }
    const requiredImages = await getAllOfflineImageUrls();
    const imagesReady = requiredImages.every((url) => cachedPaths.has(url));
    return { shell, imagesReady };
  } catch {
    return { shell: false, imagesReady: false };
  }
}

export async function refreshOfflineCacheStatus(): Promise<OfflineCacheState> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    emitOfflineState('unsupported');
    return 'unsupported';
  }
  if (import.meta.env.DEV) {
    emitOfflineState('dev-preview');
    return 'dev-preview';
  }
  try {
    const reg =
      swRegistration || (await navigator.serviceWorker.getRegistration().catch(() => null)) || null;
    if (reg) swRegistration = reg;
    const { shell, imagesReady } = await hasCachedAppShellAndImages();
    const isActive = Boolean(reg?.active || navigator.serviceWorker.controller);
    if (isActive && shell && imagesReady) {
      emitOfflineState('ready');
      return 'ready';
    }
    if (reg?.installing || reg?.waiting) {
      emitOfflineState('preparing');
      return 'preparing';
    }
    emitOfflineState('missing');
    return 'missing';
  } catch {
    emitOfflineState('missing');
    return 'missing';
  }
}

async function warmOfflineImageCache(force = false): Promise<void> {
  if (iconsWarmed && !force) return;
  if (typeof window === 'undefined' || !('caches' in window)) return;
  if (typeof navigator !== 'undefined' && !navigator.onLine) return;
  iconsWarmed = true;

  try {
    const cache = await window.caches.open(LOCAL_IMAGES_CACHE_NAME);
    const urls = Array.from(
      new Set(
        [
          ...Object.values(ILLUSTRATIONS),
          ...Object.values(EXPENSE_CATEGORY_ICONS),
          ...Object.values(INCOME_CATEGORY_ICONS),
          ...EXTRA_OFFLINE_ICONS,
        ].filter((u) => typeof u === 'string' && u.startsWith('/'))
      )
    );
    const batchSize = 6;
    for (let i = 0; i < urls.length; i += batchSize) {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        iconsWarmed = false;
        return;
      }
      const batch = urls.slice(i, i + batchSize);
      await Promise.all(
        batch.map(async (url) => {
          try {
            const existing = await cache.match(url, { ignoreVary: true });
            if (existing) return;
            const res = await fetch(url, { cache: 'default' });
            if (res.ok) {
              if (
                /\.jfif(\?|$)/i.test(url) &&
                !(res.headers.get('content-type') || '').includes('image/')
              ) {
                const buf = await res.arrayBuffer();
                await cache.put(
                  url,
                  new Response(buf, {
                    status: res.status,
                    statusText: res.statusText,
                    headers: { 'Content-Type': 'image/jpeg' },
                  })
                );
              } else {
                await cache.put(url, res);
              }
            }
          } catch {
            // Skip individual image errors so offline shell always stays healthy
          }
        })
      );
    }
  } catch {
    iconsWarmed = false;
  }
}

export async function prepareOfflineCacheNow(): Promise<OfflineCacheState> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    emitOfflineState('unsupported');
    return 'unsupported';
  }
  if (import.meta.env.DEV) {
    emitOfflineState('dev-preview');
    return 'dev-preview';
  }

  emitOfflineState('preparing');
  await requestPersistentOfflineStorage();

  try {
    let reg =
      swRegistration || (await navigator.serviceWorker.getRegistration().catch(() => null)) || null;
    if (!reg && typeof navigator !== 'undefined' && navigator.onLine) {
      reg = await navigator.serviceWorker.register('/sw.js', {
        scope: '/',
        updateViaCache: 'none',
      });
    }
    if (reg) {
      swRegistration = reg;
      if (typeof navigator !== 'undefined' && navigator.onLine && reg.active && !reg.installing) {
        await reg.update().catch(() => {});
      }
      // Wait briefly for SW activation on iOS Safari
      await Promise.race([
        navigator.serviceWorker.ready,
        new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 6000)),
      ]);
    }
    await warmOfflineImageCache(true);
  } catch {
    // Fall through to honest cache check
  }

  return refreshOfflineCacheStatus();
}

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
      // Avoid racing an in-progress initial SW installation on iOS Safari
      if (reg.installing) {
        return false;
      }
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

  if (!('serviceWorker' in navigator)) {
    emitOfflineState('unsupported');
    return;
  }

  if (import.meta.env.DEV) {
    emitOfflineState('dev-preview');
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

  emitOfflineState('preparing');
  let hasController = Boolean(navigator.serviceWorker.controller);

  // Warm images immediately only if SW is already controlling the page;
  // otherwise wait until SW finishes precaching index.html + JS/CSS first (crucial on iOS!).
  if (hasController) {
    void warmOfflineImageCache();
    void refreshOfflineCacheStatus();
  } else {
    void navigator.serviceWorker.ready
      .then(() => {
        void warmOfflineImageCache();
        void refreshOfflineCacheStatus();
      })
      .catch(() => {});
  }

  if (!controllerChangeWired) {
    controllerChangeWired = true;
    let refreshing = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hasController) {
        hasController = Boolean(navigator.serviceWorker.controller);
        void warmOfflineImageCache();
        void refreshOfflineCacheStatus();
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

      // Only check for updates if there is already an active SW (prevents aborting first install on iOS)
      if (registration.active && !registration.installing) {
        void checkForAppUpdate(true);
        void warmOfflineImageCache();
      }
      void refreshOfflineCacheStatus();

      // Re-check periodically while open
      window.setInterval(() => {
        void checkForAppUpdate(false);
      }, 10 * 60 * 1000);
    },
    onNeedRefresh() {
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      if (triggerSwUpdate) {
        void triggerSwUpdate(true);
      }
    },
    onOfflineReady() {
      emitOfflineState('ready');
      void warmOfflineImageCache();
    },
  });

  window.addEventListener('online', () => {
    void requestPersistentOfflineStorage();
    void checkForAppUpdate(true);
    void warmOfflineImageCache();
    void refreshOfflineCacheStatus();
  });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      void requestPersistentOfflineStorage();
      void checkForAppUpdate(false);
      void warmOfflineImageCache();
      void refreshOfflineCacheStatus();
    }
  });

  // Safari / iOS bfcache restore
  window.addEventListener('pageshow', (event) => {
    if ((event as PageTransitionEvent).persisted) {
      void checkForAppUpdate(false);
      void refreshOfflineCacheStatus();
    }
  });
}
