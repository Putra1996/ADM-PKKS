/**
 * Tiny service worker registration + cache versioning.
 *
 * The worker (public/sw.js) precaches the application shell and serves a
 * cache-first strategy for hashed assets, network-first for HTML. Google Drive
 * requests are never cached so documents always reflect Drive.
 */

export const SW_VERSION = 'adm-pkks-v1';

export function registerServiceWorker(): void {
  if (typeof window === 'undefined') return;
  if (!('serviceWorker' in navigator)) return;
  if (import.meta.env.DEV) return; // avoid stale caches while developing
  if (!window.isSecureContext) return;

  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('/sw.js', { scope: '/' })
      .then((reg) => {
        // Check for updates unobtrusively every hour.
        window.setInterval(() => reg.update().catch(() => undefined), 60 * 60 * 1000);
      })
      .catch(() => {
        /* offline support is optional — never block the app */
      });
  });
}

export async function clearAppCaches(): Promise<void> {
  if (typeof caches === 'undefined') return;
  const keys = await caches.keys();
  await Promise.all(keys.filter((k) => k.startsWith('adm-pkks')).map((k) => caches.delete(k)));
}
