import { useCallback, useEffect, useMemo, useState } from 'react';

/**
 * Hash-based router.
 * Hash routing keeps deep links (including every QR code) working on static
 * hosts such as Vercel or GitHub Pages without any rewrite rules.
 */

export type Route =
  | { name: 'beranda' }
  | { name: 'arsip' }
  | { name: 'lihat'; docId: string }
  | { name: 'drive' }
  | { name: 'qr' }
  | { name: 'pindai' }
  | { name: 'pengaturan' }
  | { name: 'bantuan' }
  | { name: 'tentang' }
  | { name: 'tidak-ditemukan'; path: string };

const VALID = new Set(['beranda', 'arsip', 'lihat', 'drive', 'qr', 'pindai', 'pengaturan', 'bantuan', 'tentang']);

export function parseRoute(hash: string): Route {
  // Accept anything that carries a hash: `#/arsip`, `/#/arsip`, or a full URL.
  const value = hash || '';
  const fromHash = value.includes('#') ? value.slice(value.indexOf('#') + 1) : value;
  const clean = fromHash.replace(/^\/?/, '').split('?')[0];
  const [head, ...rest] = clean.split('/').filter(Boolean);
  if (!head) return { name: 'beranda' };
  if (!VALID.has(head)) return { name: 'tidak-ditemukan', path: clean };
  if (head === 'lihat') {
    const docId = rest[0] ? decodeURIComponent(rest[0]) : '';
    return docId ? { name: 'lihat', docId } : { name: 'arsip' };
  }
  return { name: head as Exclude<Route, { name: 'lihat' } | { name: 'tidak-ditemukan' }>['name'] };
}

/**
 * Path-style link for the current route (`/arsip`, `/lihat/<id>`).
 * Used by the web manifest so PWA shortcuts open the right page.
 */
export function routeToPath(route: Route): string {
  const hash = routeToHash(route);
  return `/${hash.replace(/^#\/?/, '')}`;
}

export function routeToHash(route: Route): string {
  switch (route.name) {
    case 'beranda':
      return '#/';
    case 'lihat':
      return `#/lihat/${encodeURIComponent(route.docId)}`;
    case 'tidak-ditemukan':
      return `#/${route.path}`;
    default:
      return `#/${route.name}`;
  }
}

export function useRouter() {
  const [route, setRoute] = useState<Route>(() =>
    parseRoute(typeof window === 'undefined' ? '' : window.location.hash),
  );

  useEffect(() => {
    const onChange = () => setRoute(parseRoute(window.location.hash));
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);

  const navigate = useCallback((next: Route | string, opts: { replace?: boolean; keepScroll?: boolean } = {}) => {
    const hash = typeof next === 'string' ? (next.startsWith('#') ? next : `#/${next.replace(/^\/+/, '')}`) : routeToHash(next);
    if (window.location.hash === hash) {
      setRoute(parseRoute(hash));
      return;
    }
    if (opts.replace) {
      const url = `${window.location.pathname}${window.location.search}${hash}`;
      window.history.replaceState(null, '', url);
      setRoute(parseRoute(hash));
    } else {
      window.location.hash = hash;
    }
    if (!opts.keepScroll) {
      window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    }
  }, []);

  return useMemo(() => ({ route, navigate }), [route, navigate]);
}

/**
 * Full URL for a route (used by QR codes and share buttons).
 *
 * Routing is hash based, so the canonical path is always the app root
 * (`/`, or the deploy sub-path in `import.meta.env.BASE_URL`). This keeps QR
 * codes clean and stable no matter which page the user shares from.
 */
export function absoluteUrl(hash: string, base?: string): string {
  if (typeof window === 'undefined') return hash;
  const origin = base?.trim() ? base.trim().replace(/\/+$/, '') : window.location.origin;
  const appPath = import.meta.env.BASE_URL || '/';
  const path = appPath.endsWith('/') ? appPath : `${appPath}/`;
  return `${origin}${path}${hash.startsWith('#') ? hash : `#${hash}`}`;
}
