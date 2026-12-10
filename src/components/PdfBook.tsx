import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PDFDocumentLoadingTask, PDFDocumentProxy } from 'pdfjs-dist';
import { Icon } from './ui/Icon';

/**
 * Lazily loaded PDF.js renderer with a small page cache.
 *
 * The pdf.js bundle (~400 kB) and its worker are only fetched when a document
 * is actually opened in book mode, keeping the first page load light.
 */

let pdfjsPromise: Promise<typeof import('pdfjs-dist')> | null = null;

async function loadPdfjs() {
  if (!pdfjsPromise) {
    pdfjsPromise = (async () => {
      const pdfjs = await import('pdfjs-dist');
      // Respect a worker configured by an embedding environment (e.g. tests).
      if (!pdfjs.GlobalWorkerOptions.workerSrc) {
        const workerUrl = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
        pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
      }
      return pdfjs;
    })();
  }
  return pdfjsPromise;
}

export interface PdfBookProps {
  /** URL to fetch the PDF from (same-origin sample, Drive direct link, or blob URL). */
  src: string;
  page: number;
  onPageChange: (page: number, total: number) => void;
  onDocumentReady?: (total: number) => void;
  onError?: (message: string) => void;
  zoom?: number;
  /** Two pages side by side on wide screens. */
  spread?: boolean;
  /** Sepia/paper tint applied over the page canvas. */
  tint?: string;
  className?: string;
}

interface CacheEntry {
  canvas: HTMLCanvasElement;
  width: number;
  height: number;
}

const MAX_CACHE = 4;

export function PdfBook({
  src,
  page,
  onPageChange,
  onDocumentReady,
  onError,
  zoom = 1,
  spread = false,
  tint,
  className,
}: PdfBookProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const docRef = useRef<PDFDocumentProxy | null>(null);
  const taskRef = useRef<PDFDocumentLoadingTask | null>(null);
  const cacheRef = useRef<Map<number, CacheEntry>>(new Map());
  const renderTaskRef = useRef<{ cancel: () => void } | null>(null);
  const [total, setTotal] = useState(0);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [errorMsg, setErrorMsg] = useState('');
  const [hostWidth, setHostWidth] = useState(640);
  const [rendering, setRendering] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const previousPage = useRef(page);
  const [turnDirection, setTurnDirection] = useState<'next' | 'previous'>('next');

  const visiblePages = useMemo(() => (spread ? [page, page + 1] : [page]), [page, spread]);

  // Track container width for responsive scaling.
  useEffect(() => {
    const node = hostRef.current;
    if (!node || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width ?? 640;
      setHostWidth((previous) => (Math.abs(previous - w) > 12 ? w : previous));
    });
    ro.observe(node);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (page !== previousPage.current) {
      setTurnDirection(page > previousPage.current ? 'next' : 'previous');
      previousPage.current = page;
    }
  }, [page]);

  // Load the document.
  useEffect(() => {
    let cancelled = false;
    cacheRef.current.clear();
    taskRef.current?.destroy().catch(() => undefined);
    taskRef.current = null;
    docRef.current = null;
    setStatus('loading');
    setErrorMsg('');
    setTotal(0);
    hostRef.current?.querySelectorAll('[data-slot]').forEach((slot) => {
      slot.innerHTML = '<div class="pdf-page-loading"><div class="skeleton" style="height:460px;width:100%"></div></div>';
    });

    (async () => {
      try {
        const pdfjs = await loadPdfjs();
        if (cancelled) return;
        const task = pdfjs.getDocument({
          url: src,
          // Bundled so documents that use the 14 standard PDF fonts
          // (Helvetica, Times, Courier) render with correct glyphs.
          standardFontDataUrl: `${import.meta.env.BASE_URL}pdfjs/standard_fonts/`,
        });
        taskRef.current = task;
        const doc = await task.promise;
        if (cancelled) {
          task.destroy().catch(() => undefined);
          return;
        }
        docRef.current = doc;
        setTotal(doc.numPages);
        setStatus('ready');
        onDocumentReady?.(doc.numPages);
      } catch (err) {
        if (cancelled) return;
        const message =
          err instanceof Error && /password/i.test(err.message)
            ? 'Dokumen ini terkunci kata sandi dan tidak dapat dibuka.'
            : 'Dokumen tidak dapat dimuat. Periksa koneksi atau izin akses berkas.';
        setErrorMsg(message);
        setStatus('error');
        onError?.(message);
      }
    })();

    return () => {
      cancelled = true;
      renderTaskRef.current?.cancel();
      taskRef.current?.destroy().catch(() => undefined);
      taskRef.current = null;
      docRef.current = null;
      cacheRef.current.clear();
    };
  }, [src, reloadKey]);

  const renderPage = useCallback(
    async (pageNum: number, width: number): Promise<CacheEntry | null> => {
      const doc = docRef.current;
      if (!doc) return null;
      const cached = cacheRef.current.get(pageNum);
      if (cached && Math.abs(cached.width - width) < 12) return cached;

      const pdfPage = await doc.getPage(pageNum);
      const base = pdfPage.getViewport({ scale: 1 });
      const mobile = window.matchMedia?.('(max-width: 700px)').matches ?? false;
      const dpr = Math.min(window.devicePixelRatio || 1, mobile ? 1.35 : 1.75);
      const scale = width / base.width;
      const viewport = pdfPage.getViewport({ scale: scale * dpr });

      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.floor(viewport.width));
      canvas.height = Math.max(1, Math.floor(viewport.height));
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas 2D tidak tersedia.');

      // pdfjs-dist 4.x takes `canvasContext`; 5.x+ also accepts `canvas`.
      const task = pdfPage.render({ canvasContext: ctx, viewport });
      renderTaskRef.current = { cancel: () => task.cancel() };
      await task.promise;
      renderTaskRef.current = null;

      const entry: CacheEntry = { canvas, width, height: viewport.height / dpr };
      // LRU-ish FIFO: refresh current page's position and cap retained canvases.
      cacheRef.current.delete(pageNum);
      cacheRef.current.set(pageNum, entry);
      while (cacheRef.current.size > MAX_CACHE) {
        const oldest = cacheRef.current.keys().next().value as number | undefined;
        if (oldest === undefined) break;
        cacheRef.current.delete(oldest);
      }
      return entry;
    },
    [],
  );

  // Render visible pages into the DOM.
  useEffect(() => {
    if (status !== 'ready' || !docRef.current) return;
    const host = hostRef.current;
    if (!host) return;
    let cancelled = false;

    const run = async () => {
      setRendering(true);
      try {
        const width = spread ? Math.max(240, (hostWidth - 24) / 2) : Math.min(hostWidth, 980);
        for (const p of visiblePages) {
          if (p < 1 || p > total) continue;
          const entry = await renderPage(p, width);
          if (cancelled || !entry) continue;
          const slot = host.querySelector<HTMLElement>(`[data-slot="${p}"]`);
          if (!slot) continue;
          // Already painted at this size: nothing to do (avoids flicker on zoom).
          const painted = slot.querySelector('canvas');
          if (painted && painted.dataset.width === String(Math.round(entry.width))) break;
          const clone = entry.canvas.cloneNode(true) as HTMLCanvasElement;
          clone.dataset.width = String(Math.round(entry.width));
          clone.style.width = '100%';
          clone.style.height = 'auto';
          clone.setAttribute('role', 'img');
          clone.setAttribute('aria-label', `Halaman ${p} dari ${total}`);
          slot.replaceChildren(clone);
        }
      } catch (err) {
        if (import.meta.env.DEV) console.warn('[PdfBook] render failed:', err);
        if (!cancelled && !(err instanceof Error && /cancel/i.test(err.name + err.message))) {
          setErrorMsg('Halaman gagal dirender. Coba muat ulang.');
          setStatus('error');
        }
      } finally {
        if (!cancelled) setRendering(false);
      }
    };

    run();
    return () => {
      cancelled = true;
    };
  }, [status, visiblePages, hostWidth, spread, total, zoom, renderPage]);

  const progress = total > 0 ? Math.min(1, page / total) : 0;

  if (status === 'loading') {
    return (
      <div className={`pdf-stage ${className ?? ''}`} ref={hostRef}>
        <div className="pdf-skeleton" aria-busy="true" aria-label="Memuat dokumen">
          <div className="pdf-skeleton-page">
            <div className="skeleton" style={{ height: 18, width: '62%' }} />
            <div className="skeleton" style={{ height: 10, width: '90%' }} />
            <div className="skeleton" style={{ height: 10, width: '84%' }} />
            <div className="skeleton" style={{ height: 10, width: '88%' }} />
            <div className="skeleton" style={{ height: 120, width: '100%', marginTop: 12 }} />
            <div className="skeleton" style={{ height: 10, width: '76%' }} />
            <div className="skeleton" style={{ height: 10, width: '92%' }} />
          </div>
        </div>
      </div>
    );
  }

  if (status === 'error') {
    return (
      <div className={`pdf-stage ${className ?? ''}`} ref={hostRef}>
        <div className="pdf-error" role="alert">
          <span className="empty-icon">
            <Icon name="alert" size={22} />
          </span>
          <strong>Dokumen tidak bisa ditampilkan</strong>
          <p className="tiny">{errorMsg}</p>
          <div className="row" style={{ justifyContent: 'center' }}>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                cacheRef.current.clear();
                setReloadKey((k) => k + 1);
              }}
            >
              <Icon name="refresh" size={14} /> Coba lagi
            </button>
            <a className="btn btn-sm btn-soft" href={src} target="_blank" rel="noreferrer noopener">
              <Icon name="external" size={14} /> Buka berkas
            </a>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={`pdf-stage ${className ?? ''}`} ref={hostRef} aria-busy={rendering}>
      <div className={`pdf-pages${spread ? ' is-spread' : ''}`} style={{ maxWidth: spread ? '100%' : 980 }}>
        {visiblePages.map((p) =>
          p <= total ? (
            <div
              key={p}
              className={`pdf-page page-enter-${turnDirection}`}
              data-slot={p}
              style={{
                transform: `scale(${zoom})`,
                transformOrigin: 'top center',
                background: tint ?? undefined,
              }}
            >
              <div className="pdf-page-loading">
                <div className="skeleton" style={{ height: 460, width: '100%' }} />
              </div>
            </div>
          ) : null,
        )}
      </div>
      <div className="pdf-progress" aria-hidden="true">
        <span style={{ width: `${Math.round(progress * 100)}%` }} />
      </div>
      <div className="pdf-nav-floating">
        <button
          type="button"
          className="icon-btn"
          aria-label="Halaman sebelumnya"
          disabled={page <= 1}
          onClick={() => onPageChange(Math.max(1, page - (spread ? 2 : 1)), total)}
        >
          <Icon name="chevronLeft" size={18} />
        </button>
        <span className="pdf-counter">
          {spread && page + 1 <= total ? `${page}–${page + 1}` : page} / {total}
        </span>
        <button
          type="button"
          className="icon-btn"
          aria-label="Halaman berikutnya"
          disabled={page >= total}
          onClick={() => onPageChange(Math.min(total, page + (spread ? 2 : 1)), total)}
        >
          <Icon name="chevronRight" size={18} />
        </button>
      </div>
    </div>
  );
}
