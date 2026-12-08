import '@testing-library/jest-dom/vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach } from 'vitest';
import { cleanup } from '@testing-library/react';

/* ------------------------------------------------------------------ APIs */
if (!window.matchMedia) {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: (query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      addListener: () => undefined,
      removeListener: () => undefined,
      dispatchEvent: () => false,
    }),
  });
}

class MockResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}
Object.defineProperty(window, 'ResizeObserver', { writable: true, value: MockResizeObserver });

class MockIntersectionObserver {
  root = null;
  rootMargin = '';
  thresholds: number[] = [];
  observe() {}
  unobserve() {}
  disconnect() {}
  takeRecords() {
    return [];
  }
}
Object.defineProperty(window, 'IntersectionObserver', { writable: true, value: MockIntersectionObserver });

// jsdom implements scrollTo as a noisy "not implemented" stub.
Object.defineProperty(window, 'scrollTo', { writable: true, configurable: true, value: () => undefined });

// pdf.js 6 uses Promise.try (ES2025) which Node 22 / jsdom do not ship yet.
if (typeof (Promise as unknown as { try?: unknown }).try !== 'function') {
  Object.defineProperty(Promise, 'try', {
    writable: true,
    configurable: true,
    value: <T>(fn: (...args: unknown[]) => T | PromiseLike<T>, ...args: unknown[]) =>
      new Promise<T>((resolvePromise) => resolvePromise(fn(...args))),
  });
}

// jsdom ships a canvas element without any 2D rasteriser. Back it with
// @napi-rs/canvas so the real pdf.js renderer (and the QR reader) can run.
{
  const napi = await import('@napi-rs/canvas');
  const { createCanvas, Path2D: NapiPath2D, Image } = napi;
  if (typeof (globalThis as { Path2D?: unknown }).Path2D === 'undefined') {
    Object.defineProperty(globalThis, 'Path2D', { writable: true, value: NapiPath2D });
  } else {
    Object.defineProperty(globalThis, 'Path2D', { writable: true, value: NapiPath2D });
  }
  Object.defineProperty(globalThis, 'Image', { writable: true, value: Image });
  Object.defineProperty(globalThis, 'createImageBitmap', {
    writable: true,
    value: async () => ({ width: 1, height: 1, close() {} }),
  });
  Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
    writable: true,
    value: function getContext(this: HTMLCanvasElement, type: string) {
      if (type !== '2d') return null;
      const node = this as unknown as { __ctx?: unknown; width: number; height: number };
      if (!node.__ctx) {
        const canvas = createCanvas(Math.max(1, this.width), Math.max(1, this.height));
        node.__ctx = canvas.getContext('2d');
      }
      const ctx = node.__ctx as { canvas: unknown };
      // Keep the canvas dimensions in sync with the DOM element.
      const real = ctx.canvas as { width: number; height: number };
      if (real.width !== this.width || real.height !== this.height) {
        real.width = Math.max(1, this.width);
        real.height = Math.max(1, this.height);
      }
      return ctx;
    },
  });
}

// jsdom has no real fetch: serve bundled sample documents from disk, and let
// the default handling fail fast for anything else (offline test environment).
{
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const serveFile = (path: string, type: string) => {
      const buf = readFileSync(path);
      const bytes = new Uint8Array(buf.byteLength);
      bytes.set(buf);
      const BodyStream = (globalThis as { ReadableStream?: typeof ReadableStream }).ReadableStream;
      const body = BodyStream
        ? new BodyStream({
            start(controller) {
              controller.enqueue(bytes);
              controller.close();
            },
          })
        : null;
      return {
        ok: true,
        status: 200,
        statusText: 'OK',
        headers: new Headers({ 'Content-Type': type, 'Content-Length': String(bytes.byteLength) }),
        url,
        redirected: false,
        type: 'basic',
        body,
        bodyUsed: false,
        arrayBuffer: async () => bytes.buffer,
        blob: async () => new Blob([bytes], { type }),
        json: async () => ({}),
        text: async () => '',
      } as unknown as Response;
    };

    if (url.includes('/pdfjs/')) {
      try {
        return serveFile(resolve(process.cwd(), 'public', url.replace(/^https?:\/\/[^/]+/, '').replace(/^\//, '')), 'font/ttf');
      } catch {
        return { ok: false, status: 404, headers: new Headers() } as unknown as Response;
      }
    }

    if (url.includes('/sample/')) {
      try {
        const file = resolve(process.cwd(), 'public', url.replace(/^https?:\/\/[^/]+/, '').replace(/^\//, ''));
        return serveFile(file, 'application/pdf');
      } catch {
        return { ok: false, status: 404, headers: new Headers() } as unknown as Response;
      }
    }

    if (originalFetch) return originalFetch(input as RequestInfo, init);
    throw new TypeError('fetch failed (offline test environment)');
  }) as typeof fetch;
}

afterEach(() => {
  cleanup();
  localStorage.clear();
});
