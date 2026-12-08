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

  const base = import.meta.env.BASE_URL || '/';
  const register = () => {
    navigator.serviceWorker
      .register(`${base}sw.js`, { scope: base })
      .then((reg) => {
        // Check for updates unobtrusively every hour.
        window.setInterval(() => reg.update().catch(() => undefined), 60 * 60 * 1000);
      })
      .catch(() => {
        /* offline support is optional — never block the app */
      });
  };

  // Wait for the page to be interactive and idle so the first paint stays fast.
  const schedule = () => {
    const idle = (window as Window & { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => void })
      .requestIdleCallback;
    if (idle) idle(register, { timeout: 3000 });
    else window.setTimeout(register, 1200);
  };

  if (document.readyState === 'complete') schedule();
  else window.addEventListener('load', schedule, { once: true });
}

export async function clearAppCaches(): Promise<void> {
  if (typeof caches === 'undefined') return;
  const keys = await caches.keys();
  await Promise.all(keys.filter((k) => k.startsWith('adm-pkks')).map((k) => caches.delete(k)));
}
