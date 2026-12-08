/**
 * Google Identity Services (GIS) token client.
 *
 * The Client ID is supplied by the school in Settings and stored in the
 * browser only. We request the narrow `drive.readonly` scope so the app can
 * list a folder the user can already access. If no Client ID is configured the
 * app falls back to an API key + "anyone with the link" folder, which needs no
 * sign-in at all.
 */

export const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.readonly';
/**
 * Least-privilege scope that can create and update the archive file the app
 * itself made — no access to the rest of the school's Drive.
 */
export const DRIVE_WRITE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
/** Used when the archive lives in a file the user picked outside the app. */
export const DRIVE_FULL_SCOPE = 'https://www.googleapis.com/auth/drive';
const GIS_SRC = 'https://accounts.google.com/gsi/client';

interface TokenResponse {
  access_token?: string;
  expires_in?: number | string;
  error?: string;
  error_description?: string;
}

interface TokenClient {
  requestAccessToken: (overrides?: { prompt?: string }) => void;
}

interface GoogleOAuth2 {
  initTokenClient: (config: {
    client_id: string;
    scope: string;
    callback: (res: TokenResponse) => void;
    error_callback?: (err: { type?: string; message?: string }) => void;
  }) => TokenClient;
  revoke: (token: string, done?: () => void) => void;
}

declare global {
  interface Window {
    google?: { accounts?: { oauth2?: GoogleOAuth2 } };
  }
}

let scriptPromise: Promise<void> | null = null;

export function loadGis(): Promise<void> {
  if (typeof window === 'undefined') return Promise.reject(new Error('Tidak tersedia di server.'));
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  if (scriptPromise) return scriptPromise;
  scriptPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${GIS_SRC}"]`);
    if (existing) {
      existing.addEventListener('load', () => resolve());
      existing.addEventListener('error', () => reject(new Error('Gagal memuat Google Identity Services.')));
      return;
    }
    const script = document.createElement('script');
    script.src = GIS_SRC;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => {
      scriptPromise = null;
      reject(new Error('Gagal memuat Google Identity Services. Periksa koneksi internet.'));
    };
    document.head.appendChild(script);
  });
  return scriptPromise;
}

export interface TokenResult {
  accessToken: string;
  expiresAt: number;
}

/** Opens the Google consent popup and resolves with a short-lived access token. */
export async function requestDriveToken(clientId: string, scope: string = DRIVE_SCOPE): Promise<TokenResult> {
  if (!clientId.trim()) throw new Error('Client ID Google belum diisi di Pengaturan.');
  await loadGis();
  const oauth2 = window.google?.accounts?.oauth2;
  if (!oauth2) throw new Error('Google Identity Services tidak tersedia.');

  return new Promise<TokenResult>((resolve, reject) => {
    let settled = false;
    const client = oauth2.initTokenClient({
      client_id: clientId.trim(),
      scope,
      callback: (res) => {
        settled = true;
        if (res.error || !res.access_token) {
          reject(new Error(res.error_description || res.error || 'Izin Drive ditolak.'));
          return;
        }
        const ttl = Number(res.expires_in) || 3300;
        resolve({ accessToken: res.access_token, expiresAt: Date.now() + ttl * 1000 });
      },
      error_callback: (err) => {
        if (settled) return;
        settled = true;
        reject(
          new Error(
            err?.type === 'popup_closed'
              ? 'Jendela izin ditutup sebelum selesai.'
              : err?.message || 'Gagal menghubungkan akun Google.',
          ),
        );
      },
    });
    client.requestAccessToken({ prompt: '' });
  });
}

export function revokeToken(token: string): void {
  try {
    window.google?.accounts?.oauth2?.revoke(token, () => undefined);
  } catch {
    /* ignore */
  }
}
