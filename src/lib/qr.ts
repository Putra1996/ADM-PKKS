/**
 * QR rendering helpers.
 * `qrcode` (~50 kB gzip) is imported lazily so the landing page paints
 * without waiting for it — the QR simply appears a moment later.
 */

type QrModule = typeof import('qrcode');
type QrApi = QrModule & { default?: QrModule };
let qrModule: Promise<QrModule> | null = null;

async function lib(): Promise<QrModule> {
  if (!qrModule) qrModule = import('qrcode');
  return qrModule;
}

export interface QrOptions {
  size?: number;
  margin?: number;
  dark?: string;
  light?: string;
  level?: 'L' | 'M' | 'Q' | 'H';
}

const DEFAULTS: Required<QrOptions> = {
  size: 320,
  margin: 2,
  dark: '#0b3d38',
  light: '#ffffff',
  level: 'M',
};

/** Data URL for <img src>, with SVG for crispness and PNG fallback. */
export async function qrDataUrl(text: string, opts: QrOptions = {}): Promise<string> {
  const o = { ...DEFAULTS, ...opts };
  const mod = (await lib()) as QrApi;
  const QRCode = mod.default ?? mod;
  try {
    return await QRCode.toDataURL(text, {
      errorCorrectionLevel: o.level,
      margin: o.margin,
      width: o.size,
      color: { dark: o.dark, light: o.light },
      type: 'image/png',
    });
  } catch {
    // Extremely long payloads can exceed capacity: retry with the lightest level.
    return QRCode.toDataURL(text, {
      errorCorrectionLevel: 'L',
      margin: o.margin,
      width: o.size,
      color: { dark: o.dark, light: o.light },
      type: 'image/png',
    });
  }
}

export async function qrSvg(text: string, opts: QrOptions = {}): Promise<string> {
  const o = { ...DEFAULTS, ...opts };
  const mod = (await lib()) as QrApi;
  const QRCode = mod.default ?? mod;
  return QRCode.toString(text, {
    errorCorrectionLevel: o.level,
    margin: o.margin,
    width: o.size,
    color: { dark: o.dark, light: o.light },
    type: 'svg',
  });
}

/** Trigger a PNG download of the QR (used by the QR page). */
export async function downloadQr(text: string, filename = 'qr-adm-pkks.png', opts: QrOptions = {}) {
  const href = await qrDataUrl(text, { ...opts, size: 900, margin: 3 });
  const a = document.createElement('a');
  a.href = href;
  a.download = filename.endsWith('.png') ? filename : `${filename}.png`;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

export function isDriveUrl(text: string): boolean {
  return /^https:\/\/(drive|docs)\.google\.com\//.test(text.trim());
}

/**
 * Validate a scanned QR payload.
 * Returns the internal route when the QR points inside this app, otherwise a
 * `null` route so the UI can offer to open it externally.
 */
export function resolveScannedCode(raw: string): { type: 'internal'; hash: string } | { type: 'external'; url: string } | { type: 'invalid' } {
  const text = (raw || '').trim();
  if (!text) return { type: 'invalid' };
  if (text.startsWith('#')) return { type: 'internal', hash: text };
  try {
    const url = new URL(text);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return { type: 'invalid' };
    const hash = url.hash || '';
    // A link back into this app (printed QR codes, share sheets) must stay
    // internal *including* its query, so identity hints survive the scan.
    if (hash.startsWith('#/')) return { type: 'internal', hash };
    return { type: 'external', url: text };
  } catch {
    // Bare app paths such as `/arsip`, `lihat/<id>`, or `pindai`.
    if (/^\/?(lihat|arsip|drive|qr|pindai|pengaturan|bantuan|tentang)(\/|$|\?)/.test(text)) {
      return { type: 'internal', hash: text.startsWith('/') ? `#${text}` : `#/${text}` };
    }
    return { type: 'invalid' };
  }
}

export function describePayload(text: string): { label: string; detail: string } {
  if (isDriveUrl(text)) return { label: 'Tautan Google Drive', detail: 'Dokumen tersimpan di Google Drive' };
  const resolved = resolveScannedCode(text);
  if (resolved.type === 'internal') {
    const hash = resolved.hash;
    if (hash.includes('/lihat/')) return { label: 'Dokumen ADM PKKS', detail: 'Membuka halaman baca dokumen' };
    return { label: 'Halaman ADM PKKS', detail: `Menuju ${hash.replace('#/', '/')}` };
  }
  if (resolved.type === 'external') return { label: 'Tautan web', detail: 'Akan dibuka di tab baru' };
  return { label: 'Tidak dikenali', detail: 'Isi kode bukan tautan yang valid' };
}
