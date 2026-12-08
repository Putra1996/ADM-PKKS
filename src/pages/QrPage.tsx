import { useEffect, useMemo, useState } from 'react';
import { Icon } from '../components/ui/Icon';
import { useToast } from '../components/ui/Toast';
import { useStore } from '../state/store';
import { downloadQr, qrDataUrl, qrSvg } from '../lib/qr';
import { absoluteUrl } from '../lib/router';
import { identityOf, withIdentity } from '../state/identity';
import { useCopy, usePageMeta } from '../lib/hooks';
import type { Route } from '../lib/router';

const PRESETS: Array<{ label: string; hash: string; icon: string; note: string }> = [
  { label: 'Beranda', hash: '#/', icon: 'home', note: 'Halaman utama arsip PKKS' },
  { label: 'Arsip dokumen', hash: '#/arsip', icon: 'archive', note: 'Semua dokumen kinerja' },
  { label: 'Impor Drive', hash: '#/drive', icon: 'drive', note: 'Hubungkan folder Drive' },
  { label: 'Pindai QR', hash: '#/pindai', icon: 'scan', note: 'Kamera pemindai' },
  { label: 'Panduan', hash: '#/bantuan', icon: 'help', note: 'Cara memakai website' },
];

export function QrPage({ navigate }: { navigate: (path: string) => void }) {
  const { state } = useStore();
  const toast = useToast();
  const { copy } = useCopy();
  usePageMeta('Kode QR — ADM PKKS', 'Buat kode QR untuk beranda, arsip, atau dokumen tertentu agar bisa dibuka cukup dengan pindai.');

  const [target, setTarget] = useState<string>('#/');
  const [customDoc, setCustomDoc] = useState<string>(state.docs[0]?.id ?? '');
  const [label, setLabel] = useState('ADM PKKS');
  const [mode, setMode] = useState<'preset' | 'dokumen' | 'kustom'>('preset');
  const [customUrl, setCustomUrl] = useState('');
  const [size, setSize] = useState(320);
  const [png, setPng] = useState('');
  const [copiedLink, setCopiedLink] = useState(false);

  const base = state.settings.publicBaseUrl?.trim() || undefined;
  const identity = identityOf(state.profile);
  // The identity travels inside the link so a scan on another phone opens the
  // archive with the school already configured (no "atur nama sekolah").
  const hash =
    mode === 'dokumen'
      ? withIdentity(`#/lihat/${encodeURIComponent(customDoc)}`, identity)
      : mode === 'kustom'
        ? ''
        : withIdentity(target, identity);
  const finalUrl = mode === 'kustom' ? customUrl.trim() : absoluteUrl(hash, base);
  const docTitle = state.docs.find((d) => d.id === customDoc)?.title ?? '';

  useEffect(() => {
    let alive = true;
    if (!finalUrl) {
      setPng('');
      return;
    }
    qrDataUrl(finalUrl, { size: 512, margin: 2, level: 'M' }).then((url) => {
      if (alive) setPng(url);
    });
    return () => {
      alive = false;
    };
  }, [finalUrl]);

  const printable = useMemo(
    () =>
      state.docs
        .filter((d) => d.pinned || d.favorite)
        .slice(0, 6),
    [state.docs],
  );

  return (
    <div className="page qr-page">
      <div className="spread" style={{ alignItems: 'flex-start' }}>
        <div>
          <span className="eyebrow">Akses cepat</span>
          <h1 className="h1" style={{ marginTop: 6 }}>
            Kode QR
          </h1>
          <p className="lede" style={{ marginTop: 6, maxWidth: 620 }}>
            Buat kode QR untuk beranda, arsip, atau dokumen tertentu. Cetak dan tempel di papan pengumuman, lalu pindai
            dengan kamera ponsel untuk membuka halaman tanpa mengetik alamat.
          </p>
        </div>
        <button type="button" className="btn btn-sm" onClick={() => navigate('#/pindai')}>
          <Icon name="scan" size={15} /> Buka pemindai
        </button>
      </div>

      <div className="qr-layout">
        <section className="panel qr-generator">
          <div className="segmented" role="tablist" aria-label="Jenis kode QR">
            {(
              [
                ['preset', 'grid', 'Halaman'],
                ['dokumen', 'file', 'Dokumen'],
                ['kustom', 'link', 'Tautan sendiri'],
              ] as const
            ).map(([value, icon, text]) => (
              <button
                key={value}
                type="button"
                role="tab"
                aria-selected={mode === value}
                className={mode === value ? 'is-active' : ''}
                onClick={() => setMode(value)}
              >
                <Icon name={icon} size={14} /> {text}
              </button>
            ))}
          </div>

          {mode === 'preset' && (
            <div className="preset-grid">
              {PRESETS.map((p) => (
                <button
                  key={p.hash}
                  type="button"
                  className={`preset-card${target === p.hash ? ' is-active' : ''}`}
                  onClick={() => {
                    setTarget(p.hash);
                    setLabel(p.label);
                  }}
                >
                  <Icon name={p.icon} size={18} />
                  <strong>{p.label}</strong>
                  <small>{p.note}</small>
                </button>
              ))}
            </div>
          )}

          {mode === 'dokumen' && (
            <label className="field">
              <span className="label">Pilih dokumen</span>
              <select
                className="select"
                value={customDoc}
                onChange={(e) => {
                  setCustomDoc(e.target.value);
                  setLabel(state.docs.find((d) => d.id === e.target.value)?.title ?? 'Dokumen');
                }}
              >
                {state.docs.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.title}
                  </option>
                ))}
              </select>
              {docTitle && <span className="hint">QR akan membuka halaman baca “{docTitle}”.</span>}
            </label>
          )}

          {mode === 'kustom' && (
            <label className="field">
              <span className="label">Alamat tujuan</span>
              <input
                className="input"
                value={customUrl}
                onChange={(e) => setCustomUrl(e.target.value)}
                placeholder="https://drive.google.com/drive/folders/…"
                inputMode="url"
              />
              <span className="hint">Bisa berupa tautan Drive, formulir, atau halaman lain.</span>
            </label>
          )}

          <div className="form-grid" style={{ marginTop: 14 }}>
            <label className="field">
              <span className="label">Label cetak</span>
              <input className="input" value={label} onChange={(e) => setLabel(e.target.value)} maxLength={40} />
            </label>
            <label className="field">
              <span className="label">Ukuran gambar</span>
              <select className="select" value={size} onChange={(e) => setSize(Number(e.target.value))}>
                <option value={240}>Kecil (240 px)</option>
                <option value={320}>Sedang (320 px)</option>
                <option value={512}>Besar (512 px)</option>
                <option value={900}>Cetak (900 px)</option>
              </select>
            </label>
          </div>

          <div className="url-preview">
            <span className="tiny">Tautan</span>
            <code>{finalUrl || '—'}</code>
            <button
              type="button"
              className="icon-btn btn-sm"
              aria-label="Salin tautan"
              onClick={async () => {
                if (!finalUrl) return;
                const ok = await copy(finalUrl);
                setCopiedLink(ok);
                toast[ok ? 'success' : 'error'](ok ? 'Tautan disalin.' : 'Gagal menyalin.');
                window.setTimeout(() => setCopiedLink(false), 1800);
              }}
            >
              <Icon name={copiedLink ? 'check' : 'copy'} size={14} />
            </button>
          </div>

          {!base && (
            <p className="tiny" style={{ marginTop: 8 }}>
              <Icon name="info" size={12} /> Kode QR menggunakan alamat situs saat ini. Jika akan dicetak untuk publik,
              isi “Alamat publik website” di Pengaturan agar QR mengarah ke domain yang benar.
            </p>
          )}
        </section>

        <aside className="panel qr-preview-panel">
          <div className="qr-print-card" id="qr-print-card">
            <div className="qr-print-head">
              <span className="qr-print-mark">
                <Icon name="book" size={16} />
              </span>
              <div>
                <strong>ADM PKKS</strong>
                <small>{state.profile.schoolName}</small>
              </div>
            </div>
            <div className="qr-print-image">
              {png ? (
                <img src={png} alt={`Kode QR untuk ${label}`} width={size} height={size} style={{ width: '100%', height: 'auto' }} />
              ) : (
                <div className="skeleton" style={{ width: '100%', aspectRatio: '1', borderRadius: 12 }} />
              )}
            </div>
            <p className="qr-print-label">{label || 'ADM PKKS'}</p>
            <p className="qr-print-hint">Pindai dengan kamera ponsel untuk membuka</p>
          </div>

          <div className="row" style={{ marginTop: 14 }}>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={!png}
              onClick={() => {
                if (!finalUrl) {
                  toast.error('Tautan tujuan belum diisi.');
                  return;
                }
                downloadQr(finalUrl, `qr-${(label || 'adm-pkks').toLowerCase().replace(/\s+/g, '-')}`, { size: 900 })
                  .then(() => toast.success('Kode QR diunduh sebagai PNG.'))
                  .catch(() => toast.error('Gagal mengunduh kode QR.'));
              }}
            >
              <Icon name="download" size={14} /> Unduh PNG
            </button>
            <button
              type="button"
              className="btn btn-sm"
              disabled={!finalUrl}
              onClick={async () => {
                try {
                  const svg = await qrSvg(finalUrl, { size: 900, margin: 2 });
                  const blob = new Blob([svg], { type: 'image/svg+xml' });
                  const a = document.createElement('a');
                  a.href = URL.createObjectURL(blob);
                  a.download = `qr-${(label || 'adm-pkks').toLowerCase().replace(/\s+/g, '-')}.svg`;
                  a.click();
                  URL.revokeObjectURL(a.href);
                  toast.success('Kode QR diunduh sebagai SVG (vektor, tajam saat dicetak).');
                } catch {
                  toast.error('Gagal membuat SVG.');
                }
              }}
            >
              <Icon name="download" size={14} /> SVG
            </button>
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => window.print()}>
              <Icon name="printer" size={14} /> Cetak
            </button>
          </div>
        </aside>
      </div>

      {printable.length > 0 && (
        <section style={{ marginTop: 34 }}>
          <div className="section-head">
            <div>
              <span className="eyebrow">Siap cetak</span>
              <h2 className="h2" style={{ marginTop: 6 }}>
                QR dokumen penting
              </h2>
            </div>
          </div>
          <div className="qr-sheet">
            {printable.map((d) => (
              <div key={d.id} className="qr-sheet-item">
                <MiniQr url={absoluteUrl(`#/lihat/${encodeURIComponent(d.id)}`, base)} />
                <strong>{d.title}</strong>
                <small>{d.category}</small>
              </div>
            ))}
          </div>
          <button type="button" className="btn btn-sm" style={{ marginTop: 14 }} onClick={() => window.print()}>
            <Icon name="printer" size={14} /> Cetak lembar QR
          </button>
        </section>
      )}

      <div className="panel" style={{ marginTop: 34 }}>
        <h2 className="h3">Tips pemakaian kode QR</h2>
        <div className="tip-grid">
          <div>
            <Icon name="printer" size={18} />
            <strong>Cetak minimal 3 × 3 cm</strong>
            <p className="tiny">Pastikan ada area putih (quiet zone) di sekeliling kode agar mudah dipindai.</p>
          </div>
          <div>
            <Icon name="shield" size={18} />
            <strong>Gunakan alamat publik</strong>
            <p className="tiny">Isi alamat domain tetap di Pengaturan, jangan pakai alamat sementara dari laptop.</p>
          </div>
          <div>
            <Icon name="wifi" size={18} />
            <strong>Tetap bisa dibuka offline</strong>
            <p className="tiny">Setelah pernah dibuka, aplikasi tersimpan di peramban dan tetap tampil saat sinyal lemah.</p>
          </div>
        </div>
      </div>
    </div>
  );
}

function MiniQr({ url }: { url: string }) {
  const [src, setSrc] = useState('');
  useEffect(() => {
    let alive = true;
    qrDataUrl(url, { size: 200, margin: 1 }).then((r) => {
      if (alive) setSrc(r);
    });
    return () => {
      alive = false;
    };
  }, [url]);
  return src ? <img src={src} alt="" width={96} height={96} loading="lazy" /> : <div className="skeleton" style={{ width: 96, height: 96 }} />;
}

export function routeForDoc(id: string): Route {
  return { name: 'lihat', docId: id };
}
