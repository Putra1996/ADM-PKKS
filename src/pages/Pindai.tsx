import { useCallback, useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import { Icon } from '../components/ui/Icon';
import { useToast } from '../components/ui/Toast';
import { useStore } from '../state/store';
import { describePayload, resolveScannedCode } from '../lib/qr';
import { identityFromQuery } from '../state/identity';
import { usePageMeta } from '../lib/hooks';

type ScanState = 'idle' | 'starting' | 'scanning' | 'error' | 'found';

export function Pindai({ navigate }: { navigate: (path: string) => void }) {
  const toast = useToast();
  const { state, actions } = useStore();
  usePageMeta('Pindai Kode QR — ADM PKKS', 'Arahkan kamera ke kode QR untuk membuka halaman atau dokumen ADM PKKS.');

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const lastResultRef = useRef<{ text: string; at: number } | null>(null);

  const [scanState, setScanState] = useState<ScanState>('idle');
  const [error, setError] = useState('');
  const [result, setResult] = useState<string>('');
  const [history, setHistory] = useState<string[]>([]);
  const [manual, setManual] = useState('');

  const stopCamera = useCallback(() => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
  }, []);

  useEffect(() => () => stopCamera(), [stopCamera]);

  const handlePayload = useCallback(
    (text: string) => {
      const now = Date.now();
      const last = lastResultRef.current;
      if (last && last.text === text && now - last.at < 2500) return;
      lastResultRef.current = { text, at: now };

      setResult(text);
      setHistory((prev) => [text, ...prev.filter((t) => t !== text)].slice(0, 6));
      setScanState('found');
      stopCamera();
      actions.log({ kind: 'qr', message: 'Memindai kode QR: ' + describePayload(text).label });
      if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
        try {
          navigator.vibrate?.(60);
        } catch {
          /* ignore */
        }
      }
    },
    [actions, stopCamera],
  );

  const scanLoop = useCallback(() => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas) return;
    if (video.readyState === video.HAVE_ENOUGH_DATA) {
      const w = video.videoWidth;
      const h = video.videoHeight;
      if (w && h) {
        const scale = Math.min(1, 640 / Math.max(w, h));
        canvas.width = Math.round(w * scale);
        canvas.height = Math.round(h * scale);
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (ctx) {
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
          const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
          const code = jsQR(image.data, image.width, image.height, { inversionAttempts: 'dontInvert' });
          if (code?.data) {
            handlePayload(code.data);
            return;
          }
        }
      }
    }
    rafRef.current = requestAnimationFrame(scanLoop);
  }, [handlePayload]);

  const startCamera = async () => {
    setError('');
    setResult('');
    setScanState('starting');
    if (!navigator.mediaDevices?.getUserMedia) {
      setScanState('error');
      setError('Peramban ini tidak mendukung akses kamera. Unggah foto kode QR sebagai gantinya.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
      streamRef.current = stream;
      const video = videoRef.current;
      if (!video) return;
      video.srcObject = stream;
      await video.play();
      setScanState('scanning');
      rafRef.current = requestAnimationFrame(scanLoop);
    } catch (err) {
      setScanState('error');
      const name =
        err && typeof err === 'object' && 'name' in err ? String((err as { name?: string }).name) : '';
      setError(
        name === 'NotAllowedError'
          ? 'Izin kamera ditolak. Izinkan akses kamera di pengaturan peramban, lalu coba lagi.'
          : name === 'NotFoundError'
            ? 'Kamera tidak ditemukan pada perangkat ini. Gunakan unggah gambar.'
            : 'Kamera tidak dapat dibuka. Pastikan situs diakses lewat HTTPS dan tidak dipakai aplikasi lain.',
      );
    }
  };

  const scanImageFile = async (file: File) => {
    setError('');
    try {
      const bitmap = await createImageBitmap(file);
      const canvas = canvasRef.current ?? document.createElement('canvas');
      const scale = Math.min(1, 1400 / Math.max(bitmap.width, bitmap.height));
      canvas.width = Math.round(bitmap.width * scale);
      canvas.height = Math.round(bitmap.height * scale);
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) throw new Error('Canvas tidak tersedia');
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
      let code = jsQR(image.data, image.width, image.height, { inversionAttempts: 'attemptBoth' });
      if (!code) {
        code = jsQR(image.data, image.width, image.height, { inversionAttempts: 'invertFirst' });
      }
      bitmap.close?.();
      if (code?.data) {
        handlePayload(code.data);
      } else {
        setScanState('idle');
        setError('Kode QR tidak terbaca dari gambar. Coba foto yang lebih jelas dan tidak terpotong.');
      }
    } catch {
      setScanState('idle');
      setError('Gambar tidak dapat dibaca. Gunakan format JPG atau PNG.');
    }
  };

  const resolved = result ? resolveScannedCode(result) : null;
  const info = result ? describePayload(result) : null;

  const openResolved = () => {
    if (!resolved) return;
    if (resolved.type === 'internal') {
      // Keep the school identity that travelled with the code, then open it.
      const qi = resolved.hash.indexOf('?');
      if (qi !== -1) {
        const identity = identityFromQuery(Object.fromEntries(new URLSearchParams(resolved.hash.slice(qi + 1))));
        if (identity.schoolName) actions.adoptIdentity(identity);
      }
      navigate(resolved.hash);
    } else if (resolved.type === 'external') {
      window.open(resolved.url, '_blank', 'noopener,noreferrer');
    } else {
      toast.error('Kode tidak berisi tautan yang dikenali.');
    }
  };

  /** A code that belongs to this site and carries a school identity. */
  const carriesIdentity = (() => {
    if (resolved?.type !== 'internal') return false;
    const qi = resolved.hash.indexOf('?');
    if (qi === -1) return false;
    return Boolean(identityFromQuery(Object.fromEntries(new URLSearchParams(resolved.hash.slice(qi + 1)))).schoolName);
  })();

  const submitManual = () => {
    const value = manual.trim();
    if (!value) return;
    const candidate = /^https?:\/\//i.test(value) || value.startsWith('#') || value.startsWith('/') ? value : `https://${value}`;
    handlePayload(candidate);
    setManual('');
  };

  return (
    <div className="page scan-page">
      <div className="spread" style={{ alignItems: 'flex-start' }}>
        <div>
          <span className="eyebrow">Pindai cepat</span>
          <h1 className="h1" style={{ marginTop: 6 }}>
            Pindai kode QR
          </h1>
          <p className="lede" style={{ marginTop: 6, maxWidth: 600 }}>
            Arahkan kamera ke kode QR pada dokumen, papan pengumuman, atau kartu arsip. Halaman akan terbuka otomatis.
          </p>
        </div>
        <button type="button" className="btn btn-sm" onClick={() => navigate('#/qr')}>
          <Icon name="qr" size={15} /> Buat kode QR
        </button>
      </div>

      <div className="scan-layout">
        <section className="panel scan-panel">
          <div className={`scanner${scanState === 'scanning' ? ' is-live' : ''}`}>
            <video ref={videoRef} playsInline muted aria-label="Pratinjau kamera" />
            <canvas ref={canvasRef} hidden />
            <div className="scanner-frame" aria-hidden="true">
              <span className="corner tl" />
              <span className="corner tr" />
              <span className="corner bl" />
              <span className="corner br" />
              {scanState === 'scanning' && <span className="scanner-line" />}
            </div>

            {scanState !== 'scanning' && (
              <div className="scanner-placeholder">
                <span className="scan-icon-wrap">
                  <Icon name="scan" size={30} />
                </span>
                <strong>
                  {scanState === 'found'
                    ? 'Kode berhasil dipindai'
                    : scanState === 'starting'
                      ? 'Menyiapkan kamera…'
                      : scanState === 'error'
                        ? 'Kamera tidak aktif'
                        : 'Kamera siap dipakai'}
                </strong>
                <p className="tiny">
                  {scanState === 'error'
                    ? 'Anda tetap dapat memindai dari gambar yang diunggah.'
                    : 'Kamera hanya aktif saat Anda menekan tombol mulai. Tidak ada data yang dikirim ke server.'}
                </p>
              </div>
            )}
          </div>

          <div className="row" style={{ marginTop: 16 }}>
            {scanState === 'scanning' ? (
              <button type="button" className="btn btn-danger" onClick={() => { stopCamera(); setScanState('idle'); }}>
                <Icon name="pause" size={15} /> Hentikan kamera
              </button>
            ) : (
              <button type="button" className="btn btn-primary" onClick={startCamera}>
                <Icon name="scan" size={15} /> Mulai pindai
              </button>
            )}
            <button type="button" className="btn" onClick={() => fileRef.current?.click()}>
              <Icon name="image" size={15} /> Unggah gambar QR
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              aria-label="Unggah gambar kode QR"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void scanImageFile(f);
                e.target.value = '';
              }}
            />
          </div>

          {error && (
            <p className="error-text" style={{ marginTop: 12 }} role="alert">
              <Icon name="alert" size={14} /> {error}
            </p>
          )}

          {result && info && (
            <div className="scan-result" role="status">
              <div className="scan-result-head">
                <Icon name="check" size={16} />
                <div>
                  <strong>{info.label}</strong>
                  <p className="tiny">{info.detail}</p>
                </div>
              </div>
              <code className="scan-result-code">{result}</code>
              {carriesIdentity && (
                <p className="tiny" style={{ marginTop: 8 }}>
                  <Icon name="check" size={12} /> Identitas sekolah pada kode ini ikut diterapkan, jadi arsip langsung
                  terbuka tanpa mengatur nama sekolah lagi.
                </p>
              )}
              <div className="row-tight" style={{ marginTop: 10 }}>
                <button type="button" className="btn btn-sm btn-primary" onClick={openResolved}>
                  <Icon name="arrowRight" size={14} /> Buka sekarang
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => {
                    setResult('');
                    setScanState('idle');
                    void startCamera();
                  }}
                >
                  <Icon name="refresh" size={14} /> Pindai lagi
                </button>
              </div>
            </div>
          )}
        </section>

        <aside className="scan-side">
          <div className="panel">
            <h2 className="h3" style={{ marginBottom: 8 }}>
              Tanpa kamera?
            </h2>
            <p className="tiny" style={{ marginBottom: 10 }}>
              Tempel tautan yang tercetak di bawah kode QR.
            </p>
            <div className="field">
              <input
                className="input"
                value={manual}
                onChange={(e) => setManual(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') submitManual();
                }}
                placeholder="https://… atau #/lihat/…"
                aria-label="Tautan dari kode QR"
              />
              <button type="button" className="btn btn-sm" onClick={submitManual}>
                <Icon name="arrowRight" size={14} /> Buka tautan
              </button>
            </div>
          </div>

          {history.length > 0 && (
            <div className="panel">
              <div className="spread" style={{ marginBottom: 8 }}>
                <h2 className="h3">Riwayat pindai</h2>
                <button type="button" className="icon-btn btn-sm" aria-label="Bersihkan riwayat" onClick={() => setHistory([])}>
                  <Icon name="trash" size={14} />
                </button>
              </div>
              <ul className="scan-history">
                {history.map((h) => (
                  <li key={h}>
                    <button
                      type="button"
                      onClick={() => {
                        setResult(h);
                        setScanState('found');
                      }}
                    >
                      <Icon name="qr" size={14} />
                      <span>{describePayload(h).label}</span>
                      <small>{h.slice(0, 44)}{h.length > 44 ? '…' : ''}</small>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="panel">
            <h2 className="h3" style={{ marginBottom: 8 }}>
              Cara memindai
            </h2>
            <ol className="mini-steps">
              <li>Tekan “Mulai pindai” dan izinkan kamera.</li>
              <li>Posisikan kode di dalam bingkai, jarak 15–25 cm.</li>
              <li>Hindari pantulan cahaya pada kode.</li>
              <li>Atau tekan “Unggah gambar QR” jika kamera tidak tersedia.</li>
            </ol>
            <p className="tiny" style={{ marginTop: 10 }}>
              <Icon name="shield" size={12} /> Pemindaian diproses di perangkat Anda. Tidak ada foto yang diunggah.
            </p>
            {state.docs.length > 0 && (
              <>
                <hr className="divider" style={{ marginBlock: 12 }} />
                <h3 className="label" style={{ marginBottom: 6 }}>
                  Coba dokumen ini
                </h3>
                <div className="chip-row">
                  {state.docs.slice(0, 3).map((d) => (
                    <button
                      key={d.id}
                      type="button"
                      className="chip"
                      onClick={() => {
                        setResult(`#/lihat/${d.id}`);
                        setScanState('found');
                      }}
                    >
                      {d.title.slice(0, 24)}…
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
