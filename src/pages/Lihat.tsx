import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '../components/ui/Icon';
import { PdfBook } from '../components/PdfBook';
import { useToast } from '../components/ui/Toast';
import { useStore } from '../state/store';
import { CATEGORY_META, type DocumentItem } from '../lib/types';
import { formatDateLong, formatNumber, percent } from '../lib/format';
import { drivePreviewUrl, driveApiContentUrl } from '../lib/drive';
import { objectUrlFor } from '../lib/blobStore';
import { qrDataUrl } from '../lib/qr';
import { absoluteUrl } from '../lib/router';
import { identityOf, withArchive, withIdentity } from '../state/identity';
import { useCloudSync } from '../state/useCloudSync';
import { archiveShareHint } from '../lib/cloud';
import { useCopy, usePageMeta, useScrollLock } from '../lib/hooks';
import { ownerOf, teacherNameMap } from '../lib/owner';

type ReaderTheme = 'kertas' | 'terang' | 'gelap' | 'senja';

function supportsPdfBook(doc: DocumentItem): boolean {
  if (doc.kind !== 'pdf') return false;
  if (!doc.driveFileId) return !doc.mimeType || doc.mimeType === 'application/pdf';
  return doc.mimeType === 'application/pdf' || Boolean(doc.mimeType?.startsWith('application/vnd.google-apps.'));
}

const THEMES: Record<ReaderTheme, { label: string; bg: string; paper: string; ink: string; tint?: string; icon: string }> = {
  kertas: { label: 'Kertas', bg: '#efe7d8', paper: '#fffaf0', ink: '#2d2418', tint: 'rgba(255, 244, 222, 0.22)', icon: 'book' },
  terang: { label: 'Terang', bg: '#eef3f1', paper: '#ffffff', ink: '#10201d', tint: undefined, icon: 'sun' },
  gelap: { label: 'Gelap', bg: '#0a1412', paper: '#13211e', ink: '#e9f3ef', tint: 'rgba(0, 0, 0, 0.55)', icon: 'moon' },
  senja: { label: 'Senja', bg: '#241a24', paper: '#2f2231', ink: '#f4e6ee', tint: 'rgba(60, 24, 40, 0.42)', icon: 'heart' },
};

interface Props {
  docId: string;
  navigate: (path: string) => void;
  onOpenDoc: (id: string) => void;
  adminMode?: boolean;
}

export function Lihat({ docId, navigate, onOpenDoc, adminMode = false }: Props) {
  const { state, actions } = useStore();
  const toast = useToast();
  const doc = state.docs.find((d) => d.id === docId) ?? null;
  const names = useMemo(() => teacherNameMap(state.teachers), [state.teachers]);
  const ownerName = doc ? ownerOf(doc, names) : '';

  const [mode, setMode] = useState<'buku' | 'teks' | 'pratinjau'>('buku');
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState<number>(doc?.pages ?? 0);
  const [zoom, setZoom] = useState(1);
  const [readerTheme, setReaderTheme] = useState<ReaderTheme>(state.settings.readerTheme);
  const [spread, setSpread] = useState(state.settings.pageMode === 'spread');
  const [fullscreen, setFullscreen] = useState(false);
  const [chromeHidden, setChromeHidden] = useState(false);
  const [qr, setQr] = useState('');
  const [localUrl, setLocalUrl] = useState<string | null>(null);
  const [loadingLocal, setLoadingLocal] = useState(false);
  const [relatedOpen, setRelatedOpen] = useState(true);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const { copied, copy } = useCopy();

  useScrollLock(fullscreen);
  usePageMeta(doc ? `${doc.title} — ADM PKKS` : 'Dokumen tidak ditemukan — ADM PKKS');

  const cloud = useCloudSync();
  const shareUrl = useMemo(
    () =>
      absoluteUrl(
        withArchive(
          withIdentity(`#/lihat/${encodeURIComponent(docId)}`, identityOf(state.profile)),
          archiveShareHint(cloud.config),
        ),
        state.settings.publicBaseUrl || undefined,
      ),
    [docId, state.settings.publicBaseUrl, state.profile, cloud.config],
  );

  // Register the view once per document open.
  useEffect(() => {
    if (doc) actions.registerView(doc.id);
  }, [docId]);

  // Restore saved reading position.
  useEffect(() => {
    if (!doc) return;
    const saved = doc.readerPage;
    setPage(saved && saved > 0 ? saved : 1);
    setMode(doc.kind === 'note' ? 'teks' : doc.kind === 'image' || supportsPdfBook(doc) ? 'buku' : 'pratinjau');
    setReaderTheme(state.settings.readerTheme);
    setSpread(state.settings.pageMode === 'spread');
  }, [docId]);

  // Resolve locally uploaded files to an object URL.
  useEffect(() => {
    let alive = true;
    setLocalUrl(null);
    if (doc?.blobKey) {
      setLoadingLocal(true);
      objectUrlFor(doc.blobKey)
        .then((url) => {
          if (alive) setLocalUrl(url);
        })
        .finally(() => {
          if (alive) setLoadingLocal(false);
        });
    }
    return () => {
      alive = false;
    };
  }, [doc?.blobKey]);

  // QR for the current document.
  useEffect(() => {
    let alive = true;
    qrDataUrl(shareUrl, { size: 220, margin: 1 }).then((url) => {
      if (alive) setQr(url);
    });
    return () => {
      alive = false;
    };
  }, [shareUrl]);

  const driveApiKey = cloud.config.key || state.drive.apiKey;
  const googleNative = Boolean(doc?.mimeType?.startsWith('application/vnd.google-apps.'));
  const pdfSrc = doc?.driveFileId
    ? driveApiContentUrl(doc.driveFileId, driveApiKey, googleNative)
    : doc?.blobKey
      ? localUrl ?? ''
      : doc?.url ?? '';

  const handlePageChange = useCallback(
    (next: number, totalPages?: number) => {
      const max = totalPages ?? total ?? 1;
      const clamped = Math.max(1, Math.min(max, next));
      setPage(clamped);
      if (doc) {
        actions.updateDoc(doc.id, {
          readerPage: clamped,
          progress: max > 1 ? Math.min(1, clamped / max) : 1,
        });
      }
    },
    [actions, doc, total],
  );

  const flip = useCallback(
    (dir: 1 | -1) => {
      handlePageChange(page + dir * (spread ? 2 : 1), total);
    },
    [handlePageChange, page, spread, total],
  );

  // Keyboard navigation for the book mode.
  useEffect(() => {
    if (!doc) return;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;
      if (fullscreen && e.key === 'Escape') {
        setFullscreen(false);
        return;
      }
      if (e.key === 'ArrowRight' || e.key === 'PageDown') {
        e.preventDefault();
        flip(1);
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault();
        flip(-1);
      } else if (e.key === 'Home') {
        handlePageChange(1, total);
      } else if (e.key === 'End') {
        handlePageChange(total, total);
      } else if (e.key === '+' || e.key === '=') {
        setZoom((z) => Math.min(2.4, +(z + 0.1).toFixed(2)));
      } else if (e.key === '-') {
        setZoom((z) => Math.max(0.6, +(z - 0.1).toFixed(2)));
      } else if (e.key.toLowerCase() === 'f') {
        setFullscreen((v) => !v);
      } else if (e.key.toLowerCase() === 't') {
        setReaderTheme((t) => {
          const order: ReaderTheme[] = ['kertas', 'terang', 'gelap', 'senja'];
          return order[(order.indexOf(t) + 1) % order.length];
        });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [doc, flip, fullscreen, handlePageChange, total]);

  // Touch swipe to flip pages.
  const onTouchStart = (e: React.TouchEvent) => {
    const t = e.touches[0];
    touchStart.current = { x: t.clientX, y: t.clientY };
  };
  const onTouchEnd = (e: React.TouchEvent) => {
    const start = touchStart.current;
    touchStart.current = null;
    if (!start) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    if (Math.abs(dx) < 55 || Math.abs(dx) < Math.abs(dy) * 1.4) return;
    flip(dx < 0 ? 1 : -1);
  };

  if (!doc) {
    return (
      <div className="page">
        <div className="empty" style={{ marginTop: 40 }}>
          <span className="empty-icon">
            <Icon name="alert" size={22} />
          </span>
          <h1 className="h2">Dokumen tidak ditemukan</h1>
          <p className="tiny" style={{ maxWidth: 400 }}>
            Dokumen mungkin sudah dihapus atau tautan tidak lengkap. Kembali ke arsip untuk melihat dokumen lain.
          </p>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => navigate('#/arsip')}>
            <Icon name="archive" size={15} /> Kembali ke arsip
          </button>
        </div>
      </div>
    );
  }

  const meta = CATEGORY_META[doc.category] ?? CATEGORY_META.Lainnya;
  const theme = THEMES[readerTheme];
  const related = state.docs
    .filter((d) => d.id !== doc.id && (d.category === doc.category || d.teacherId === doc.teacherId))
    .slice(0, 4);

  const canBook = supportsPdfBook(doc) || Boolean(doc.blobKey && (doc.mimeType ?? '').includes('pdf'));
  const canImage = doc.kind === 'image';
  const isNote = doc.kind === 'note';
  const embeddable = Boolean(doc.url && /^https:\/\/(drive|docs)\.google\.com\//.test(doc.url));

  const handleCopy = async () => {
    const ok = await copy(shareUrl);
    toast[ok ? 'success' : 'error'](ok ? 'Tautan dokumen disalin.' : 'Gagal menyalin tautan.');
  };

  const handleShare = async () => {
    if (navigator.share) {
      try {
        await navigator.share({ title: doc.title, text: doc.description, url: shareUrl });
        return;
      } catch {
        /* user cancelled — fall through to copy */
      }
    }
    handleCopy();
  };

  return (
    <div className={`page detail-page${fullscreen ? ' reader-fullscreen' : ''}`}>
      <div className="detail-top">
        <button type="button" className="btn btn-sm btn-ghost" onClick={() => navigate('#/arsip')}>
          <Icon name="arrowLeft" size={15} /> Arsip
        </button>
        <div className="row-tight" style={{ marginLeft: 'auto' }}>
          {adminMode && <>
          <button
            type="button"
            className="icon-btn"
            aria-pressed={doc.favorite}
            aria-label={doc.favorite ? 'Hapus dari favorit' : 'Tandai favorit'}
            onClick={() => actions.toggleFavorite(doc.id)}
          >
            <Icon name="star" size={17} filled={doc.favorite} />
          </button>
          <button
            type="button"
            className="icon-btn"
            aria-pressed={doc.pinned}
            aria-label={doc.pinned ? 'Lepas sematan' : 'Sematkan dokumen'}
            onClick={() => actions.togglePinned(doc.id)}
          >
            <Icon name="pin" size={17} />
          </button>
          <button type="button" className="icon-btn" aria-label="Salin tautan" onClick={handleCopy}>
            <Icon name={copied ? 'check' : 'copy'} size={17} />
          </button>
          </>}
          <button type="button" className="icon-btn" aria-label="Bagikan dokumen" onClick={handleShare}>
            <Icon name="share" size={17} />
          </button>
          {doc.url && (
            <a className="icon-btn" href={doc.url} target="_blank" rel="noreferrer noopener" aria-label="Buka berkas asli">
              <Icon name="external" size={17} />
            </a>
          )}
        </div>
      </div>

      <div className="reader-layout">
        <div
          className={`reader-chrome${chromeHidden ? ' is-hidden' : ''}`}
          style={{ ['--reader-bg' as string]: theme.bg, ['--reader-ink' as string]: theme.ink }}
        >
          <div className="reader-head">
            <div className="reader-head-text">
              <span className="badge" style={{ background: meta.tint, color: meta.color }}>
                <Icon name={meta.icon} size={12} /> {doc.category}
              </span>
              <h1 className="reader-title">{doc.title}</h1>
              <p className="reader-sub">
                {ownerName} · {doc.periode}
                {doc.kind === 'pdf' && total > 0 && <> · {total} halaman</>}
              </p>
            </div>

            {adminMode && !fullscreen && (
              <button
                type="button"
                className="qr-mini"
                data-html2canvas-ignore
                onClick={() => navigate('#/qr')}
                title="Buat kode QR dokumen ini"
              >
                {qr ? <img src={qr} alt="Kode QR dokumen ini" width={72} height={72} /> : <span className="skeleton" style={{ width: 72, height: 72 }} />}
                <span className="tiny">Scan untuk buka</span>
              </button>
            )}
          </div>

          <div className="reader-toolbar" role="toolbar" aria-label="Kontrol baca">
            <div className="segmented segmented-sm" role="tablist" aria-label="Mode tampilan">
              {(
                [
                  ['buku', 'book', 'Mode Buku'],
                  ['teks', 'type', 'Teks'],
                  ['pratinjau', 'eye', 'Pratinjau'],
                ] as const
              ).map(([value, icon, label]) => (
                <button
                  key={value}
                  type="button"
                  role="tab"
                  aria-selected={mode === value}
                  className={mode === value ? 'is-active' : ''}
                  onClick={() => setMode(value)}
                  disabled={(value === 'buku' && !canBook) || (value === 'teks' && !(isNote || canBook))}
                >
                  <Icon name={icon} size={14} />
                  {label}
                </button>
              ))}
            </div>

            <div className="reader-tools">
              <div className="theme-dots" role="group" aria-label="Tema baca">
                {(Object.keys(THEMES) as ReaderTheme[]).map((key) => (
                  <button
                    key={key}
                    type="button"
                    className={`theme-dot${readerTheme === key ? ' is-active' : ''}`}
                    style={{ background: THEMES[key].paper, borderColor: THEMES[key].ink + '44' }}
                    aria-pressed={readerTheme === key}
                    aria-label={`Tema ${THEMES[key].label}`}
                    title={`Tema ${THEMES[key].label}`}
                    onClick={() => {
                      setReaderTheme(key);
                      actions.updateSettings({ readerTheme: key });
                    }}
                  >
                    <Icon name={THEMES[key].icon} size={12} />
                  </button>
                ))}
              </div>

              <div className="zoom-group">
                <button
                  type="button"
                  className="icon-btn btn-sm"
                  aria-label="Perkecil"
                  onClick={() => setZoom((z) => Math.max(0.6, +(z - 0.1).toFixed(2)))}
                >
                  <Icon name="zoomOut" size={15} />
                </button>
                <button type="button" className="zoom-value" onClick={() => setZoom(1)} title="Kembalikan 100%">
                  {Math.round(zoom * 100)}%
                </button>
                <button
                  type="button"
                  className="icon-btn btn-sm"
                  aria-label="Perbesar"
                  onClick={() => setZoom((z) => Math.min(2.4, +(z + 0.1).toFixed(2)))}
                >
                  <Icon name="zoomIn" size={15} />
                </button>
              </div>

              <button
                type="button"
                className="icon-btn btn-sm"
                aria-pressed={spread}
                aria-label="Tampilan dua halaman"
                title="Dua halaman berdampingan"
                onClick={() => {
                  setSpread((v) => {
                    actions.updateSettings({ pageMode: !v ? 'spread' : 'single' });
                    return !v;
                  });
                }}
              >
                <Icon name="book" size={15} />
              </button>

              <button
                type="button"
                className="icon-btn btn-sm"
                aria-label={fullscreen ? 'Keluar layar penuh' : 'Layar penuh'}
                onClick={() => setFullscreen((v) => !v)}
              >
                <Icon name={fullscreen ? 'shrink' : 'expand'} size={15} />
              </button>
              {fullscreen && (
                <button
                  type="button"
                  className="icon-btn btn-sm"
                  aria-label="Sembunyikan kontrol"
                  onClick={() => setChromeHidden((v) => !v)}
                >
                  <Icon name={chromeHidden ? 'eye' : 'eye'} size={15} />
                </button>
              )}
            </div>
          </div>

          <div
            className="reader-stage"
            ref={stageRef}
            onTouchStart={onTouchStart}
            onTouchEnd={onTouchEnd}
            style={{ paddingBottom: mode === 'buku' ? 24 : 8 }}
          >
            {mode === 'buku' && canBook && (
              <div className="book-shell" style={{ background: theme.paper, color: theme.ink }}>
                <div className="book-spine" aria-hidden="true" />
                {loadingLocal && <div className="skeleton" style={{ height: 400, margin: 20, borderRadius: 12 }} />}
                {pdfSrc && !loadingLocal && (
                  <PdfBook
                    src={pdfSrc}
                    page={page}
                    zoom={zoom}
                    spread={spread}
                    tint={theme.tint}
                    onPageChange={(next, pages) => {
                      setTotal(pages);
                      handlePageChange(next, pages);
                    }}
                    onDocumentReady={(pages) => {
                      setTotal(pages);
                      if (!doc.pages) actions.updateDoc(doc.id, { pages });
                    }}
                    onError={(msg) => toast.error(msg)}
                  />
                )}
                {!pdfSrc && !loadingLocal && (
                  <div className="empty" style={{ margin: 20 }}>
                    <span className="empty-icon">
                      <Icon name="file" size={20} />
                    </span>
                    <strong>Berkas lokal tidak tersedia</strong>
                    <p className="tiny">Berkas mungkin dihapus dari penyimpanan peramban. Unggah ulang dokumen.</p>
                  </div>
                )}
                <div className="book-controls">
                  <button type="button" className="btn btn-sm" onClick={() => flip(-1)} disabled={page <= 1}>
                    <Icon name="chevronLeft" size={15} /> Sebelumnya
                  </button>
                  <div className="page-jump">
                    <label htmlFor="page-input" className="tiny">
                      Halaman
                    </label>
                    <input
                      id="page-input"
                      className="input input-sm"
                      type="number"
                      min={1}
                      max={total || 1}
                      value={page}
                      onChange={(e) => handlePageChange(Number(e.target.value) || 1, total)}
                    />
                    <span className="tiny">dari {total || '—'}</span>
                  </div>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => flip(1)}
                    disabled={total > 0 && page >= total}
                  >
                    Berikutnya <Icon name="chevronRight" size={15} />
                  </button>
                </div>
                <p className="swipe-hint tiny">
                  <Icon name="chevronLeft" size={12} /> Geser atau gunakan tombol panah untuk membalik halaman{' '}
                  <Icon name="chevronRight" size={12} />
                </p>
              </div>
            )}

            {mode === 'buku' && canImage && (
              <div className="book-shell image-shell" style={{ background: theme.paper }}>
                {doc.url ? (
                  <img
                    src={doc.driveFileId ? driveApiContentUrl(doc.driveFileId, driveApiKey) : localUrl ?? doc.url}
                    alt={doc.title}
                    className="reader-image"
                    style={{ transform: `scale(${zoom})` }}
                    loading="eager"
                    decoding="async"
                  />
                ) : (
                  <div className="empty">Gambar tidak tersedia.</div>
                )}
              </div>
            )}

            {mode === 'teks' && (
              <article className="book-text" style={{ background: theme.paper, color: theme.ink }}>
                {isNote ? (
                  doc.content?.split('\n').map((line, i) =>
                    line.trim() ? (
                      <p key={i}>{line}</p>
                    ) : (
                      <br key={i} />
                    ),
                  )
                ) : (
                  <div className="text-fallback">
                    <Icon name="type" size={22} />
                    <h3 className="h3">Mode teks membutuhkan dokumen PDF yang dapat dibaca</h3>
                    <p className="tiny">
                      Untuk dokumen Drive atau gambar, gunakan Mode Buku atau Pratinjau. Anda tetap dapat membuka
                      berkas asli lewat tombol di bawah.
                    </p>
                    {doc.kind === 'link' && (
                      <p className="tiny">
                        <Icon name="info" size={13} /> Dokumen ini tersimpan sebagai tautan (folder, ZIP, atau berkas
                        yang tidak dapat dipratinjau Google). Mode Buku hanya tersedia untuk berkas PDF, Word, Excel,
                        PowerPoint, atau gambar yang dibagikan “Siapa saja yang memiliki link”.
                      </p>
                    )}
                    {doc.url && (
                      <a className="btn btn-sm btn-primary" href={doc.url} target="_blank" rel="noreferrer noopener">
                        <Icon name="external" size={14} /> Buka berkas asli
                      </a>
                    )}
                  </div>
                )}
              </article>
            )}

            {mode === 'pratinjau' && (
              <div className="preview-shell">
                {embeddable && doc.driveFileId ? (
                  <iframe
                    title={`Pratinjau ${doc.title}`}
                    src={drivePreviewUrl(doc.driveFileId)}
                    className="drive-frame"
                    allow="autoplay; fullscreen"
                    loading="lazy"
                    referrerPolicy="no-referrer-when-downgrade"
                  />
                ) : doc.url ? (
                  <iframe
                    title={`Pratinjau ${doc.title}`}
                    src={doc.url}
                    className="drive-frame"
                    loading="lazy"
                    referrerPolicy="no-referrer-when-downgrade"
                  />
                ) : (
                  <div className="empty" style={{ margin: 16 }}>
                    <span className="empty-icon">
                      <Icon name="eye" size={20} />
                    </span>
                    <strong>Pratinjau tidak tersedia</strong>
                    <p className="tiny">Dokumen ini tidak memiliki berkas yang dapat ditampilkan langsung.</p>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="reader-foot">
            <span className="tiny">
              <Icon name="clock" size={12} /> Diperbarui {formatDateLong(doc.updatedAt)} · {formatNumber(doc.views)} kali
              dibuka
            </span>
            <span className="tiny">
              {typeof doc.progress === 'number' && doc.progress > 0 ? (
                <>
                  <Icon name="book" size={12} /> Progres baca {percent(doc.progress)}
                </>
              ) : (
                <>Baru dibuka</>
              )}
            </span>
          </div>
        </div>

        {/* ------------------------------------------------------- sidebar */}
        <aside className="detail-aside">
          <div className="panel">
            <h2 className="h3" style={{ marginBottom: 10 }}>
              Ringkasan dokumen
            </h2>
            <p className="lede" style={{ fontSize: 13.5 }}>
              {doc.description || 'Belum ada deskripsi untuk dokumen ini.'}
            </p>
            <dl className="meta-list">
              <div>
                <dt>Kategori</dt>
                <dd>{doc.category}</dd>
              </div>
              <div>
                <dt>Pemilik</dt>
                <dd>{ownerName}</dd>
              </div>
              <div>
                <dt>Periode</dt>
                <dd>{doc.periode}</dd>
              </div>
              <div>
                <dt>Sumber</dt>
                <dd>
                  {doc.source === 'drive' ? (
                    <span className="badge badge-accent">
                      <Icon name="drive" size={11} /> Google Drive
                    </span>
                  ) : doc.source === 'local' ? (
                    'Unggahan lokal'
                  ) : doc.source === 'sample' ? (
                    'Contoh bawaan'
                  ) : doc.source === 'note' ? (
                    'Catatan'
                  ) : (
                    'Tautan'
                  )}
                </dd>
              </div>
              {doc.fileName && (
                <div>
                  <dt>Berkas</dt>
                  <dd className="mono" style={{ fontSize: 12, wordBreak: 'break-all' }}>
                    {doc.fileName}
                  </dd>
                </div>
              )}
              {doc.sizeLabel && (
                <div>
                  <dt>Ukuran</dt>
                  <dd>{doc.sizeLabel}</dd>
                </div>
              )}
              <div>
                <dt>Ditambahkan</dt>
                <dd>{formatDateLong(doc.createdAt)}</dd>
              </div>
            </dl>
            {doc.tags.length > 0 && (
              <div className="chip-row" style={{ marginTop: 12 }}>
                {doc.tags.map((t) => (
                  <span key={t} className="badge badge-outline">
                    <Icon name="tag" size={10} /> {t}
                  </span>
                ))}
              </div>
            )}
          </div>

          <div className="panel qr-panel">
            <h2 className="h3" style={{ marginBottom: 6 }}>
              Kode QR dokumen
            </h2>
            <p className="tiny" style={{ marginBottom: 12 }}>
              Pindai untuk langsung membuka dokumen ini — cocok ditempel pada berkas fisik.
            </p>
            <div className="qr-inline">
              {qr ? <img src={qr} alt={`Kode QR untuk ${doc.title}`} width={132} height={132} /> : <div className="skeleton" style={{ width: 132, height: 132 }} />}
            </div>
            <div className="row-tight" style={{ marginTop: 12 }}>
              <button type="button" className="btn btn-sm btn-soft" onClick={() => navigate('#/qr')}>
                <Icon name="qr" size={14} /> Halaman QR
              </button>
              <button type="button" className="btn btn-sm" onClick={handleCopy}>
                <Icon name={copied ? 'check' : 'copy'} size={14} /> {copied ? 'Tersalin' : 'Salin tautan'}
              </button>
            </div>
          </div>

          {related.length > 0 && (
            <div className="panel">
              <div className="spread" style={{ marginBottom: 8 }}>
                <h2 className="h3">Dokumen terkait</h2>
                <button
                  type="button"
                  className="icon-btn btn-sm"
                  aria-expanded={relatedOpen}
                  aria-label={relatedOpen ? 'Sembunyikan dokumen terkait' : 'Tampilkan dokumen terkait'}
                  onClick={() => setRelatedOpen((v) => !v)}
                >
                  <Icon name={relatedOpen ? 'chevronUp' : 'chevronDown'} size={15} />
                </button>
              </div>
              {relatedOpen && (
                <ul className="related-list">
                  {related.map((r: DocumentItem) => (
                    <li key={r.id}>
                      <button type="button" onClick={() => onOpenDoc(r.id)}>
                        <span
                          className="related-dot"
                          style={{ background: CATEGORY_META[r.category]?.color }}
                          aria-hidden="true"
                        />
                        <span>
                          <strong>{r.title}</strong>
                          <small>{r.category}</small>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          <div className="panel actions-panel">
            <h2 className="h3" style={{ marginBottom: 10 }}>
              Kelola
            </h2>
            <div className="row-tight" style={{ flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => navigate(`#/arsip?edit=${encodeURIComponent(doc.id)}`)}
              >
                <Icon name="edit" size={14} /> Edit
              </button>
              <button
                type="button"
                className="btn btn-sm btn-soft"
                onClick={() => {
                  const sorted = [...state.docs].sort(
                    (a, b) => +new Date(b.updatedAt) - +new Date(a.updatedAt),
                  );
                  const i = sorted.findIndex((d) => d.id === doc.id);
                  const neighbor = sorted[i + 1] ?? sorted[i - 1];
                  if (neighbor) onOpenDoc(neighbor.id);
                  else navigate('#/arsip');
                }}
              >
                <Icon name="arrowRight" size={14} /> Dokumen lain
              </button>
              <button type="button" className="btn btn-sm" onClick={() => window.print()}>
                <Icon name="printer" size={14} /> Cetak info
              </button>
            </div>
            <p className="tiny" style={{ marginTop: 10 }}>
              Berkas: {doc.sizeLabel ?? (doc.source === 'drive' ? 'Di Google Drive' : 'Tersimpan lokal')}
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}
