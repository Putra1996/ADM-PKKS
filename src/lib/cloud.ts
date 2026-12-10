/**
 * Optional shared archive ("database") for a school.
 *
 * The site is a static bundle: by itself every browser owns a private copy of
 * the archive, so a supervisor opening the URL on their own phone would only
 * see sample data. This module talks to a small, pluggable HTTP store so the
 * archive of a school can be loaded by anyone who opens that school's link.
 *
 * Two profiles are supported:
 *  - `drive`   — the archive JSON lives in a Google Drive file. Reads use the
 *                public `alt=media` endpoint (folder/file shared "anyone with
 *                the link"); writes use the upload endpoint with the OAuth
 *                token the school admin obtained in Drive settings.
 *  - `generic` — any tiny REST endpoint that accepts `GET url` (return JSON) and
 *                `PUT url` (store the body). Works with a Cloudflare Worker,
 *                Supabase edge function, or a school-hosted PHP script.
 *
 * Nothing here is required for the app to run: when no store is configured the
 * archive stays local and the UI says so.
 */

import type { AppState } from './types';
import { readJson, STORAGE_KEYS, writeJson, removeKey } from './storage';
import { isAppState, migrate } from '../state/seed';

export type CloudProvider = 'none' | 'drive' | 'generic';

export interface CloudConfig {
  provider: CloudProvider;
  /** Drive: file id of the archive JSON. Generic: full HTTPS URL. */
  location: string;
  /** Drive file id of the archive (same as location for `drive`). */
  /** Optional scope key so many schools can share one endpoint. */
  key?: string;
  /** Drive only: folder that receives the archive file when it is created. */
  folderId?: string;
  /** Mirror every change to the store automatically. */
  autoSync?: boolean;
  /** Optional second store written together with the primary one. */
  mirror?: StoreConfig;
}

export const EMPTY_CLOUD: CloudConfig = { provider: 'none', location: '' };

/** A second (or first) store so Drive and a database can run together. */
export interface StoreConfig {
  provider: CloudProvider;
  location: string;
  key?: string;
  folderId?: string;
}

/**
 * All stores that should receive the archive.
 *
 * Both can be active at once: the primary is the one shown in the UI, the
 * mirror is written in the same save so the school always has two copies.
 */
export function storesOf(config: CloudConfig): StoreConfig[] {
  const list: StoreConfig[] = [];
  if (config.provider !== 'none' && config.location.trim()) {
    list.push({ provider: config.provider, location: config.location, key: config.key, folderId: config.folderId });
  }
  const mirror = config.mirror;
  if (mirror && mirror.provider !== 'none' && mirror.location.trim() && !list.some((s) => s.location === mirror.location)) {
    list.push({ provider: mirror.provider, location: mirror.location, key: mirror.key, folderId: mirror.folderId });
  }
  return list;
}

export function asConfig(store: StoreConfig, base: CloudConfig = EMPTY_CLOUD): CloudConfig {
  return { ...base, provider: store.provider, location: store.location, key: store.key, folderId: store.folderId };
}

const DRIVE_API = 'https://www.googleapis.com/drive/v3/files';
const DRIVE_UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files';

export function loadCloudConfig(): CloudConfig {
  const raw = readJson<Partial<CloudConfig> | null>(STORAGE_KEYS.sync, null);
  if (!raw || typeof raw !== 'object') return EMPTY_CLOUD;
  const provider = raw.provider === 'drive' || raw.provider === 'generic' ? raw.provider : 'none';
  return {
    provider,
    location: typeof raw.location === 'string' ? raw.location : '',
    key: raw.key || undefined,
    folderId: raw.folderId || undefined,
    autoSync: Boolean(raw.autoSync),
    mirror:
      raw.mirror && typeof raw.mirror === 'object' && typeof raw.mirror.location === 'string'
        ? {
            provider: raw.mirror.provider === 'drive' || raw.mirror.provider === 'generic' ? raw.mirror.provider : 'none',
            location: raw.mirror.location,
            key: raw.mirror.key || undefined,
            folderId: raw.mirror.folderId || undefined,
          }
        : undefined,
  };
}

export function saveCloudConfig(config: CloudConfig): void {
  if (config.provider === 'none' || !config.location.trim()) {
    removeKey(STORAGE_KEYS.sync);
    return;
  }
  writeJson(STORAGE_KEYS.sync, config);
}

export function loadSyncToken(): string {
  const raw = readJson<string | null>(STORAGE_KEYS.syncToken, null);
  return typeof raw === 'string' ? raw : '';
}

export function saveSyncToken(token: string): void {
  if (token.trim()) writeJson(STORAGE_KEYS.syncToken, token.trim());
  else removeKey(STORAGE_KEYS.syncToken);
}

export const ARCHIVE_FILE_NAME = 'adm-pkks-arsip.json';

/**
 * Create the archive file in Drive (or reuse one this app already made) and
 * return its id. Uses the narrow `drive.file` scope, so the file is visible to
 * whoever holds the same Google account and to the app itself.
 */
async function ensureDriveArchivePublic(token: string, fileId: string, doFetch: typeof fetch): Promise<void> {
  const auth = { Authorization: `Bearer ${token}` };
  const list = await doFetch(`${DRIVE_API}/${encodeURIComponent(fileId)}/permissions?fields=permissions(type,role)`, { headers: auth });
  if (!list.ok) {
    throw new CloudError('Tidak dapat memeriksa izin arsip Drive. Pastikan izin Drive API untuk aplikasi sudah aktif.', 'permission');
  }
  const data = (await list.json().catch(() => ({}))) as { permissions?: Array<{ type?: string; role?: string }> };
  if (data.permissions?.some((p) => p.type === 'anyone' && p.role === 'reader')) return;
  const created = await doFetch(`${DRIVE_API}/${encodeURIComponent(fileId)}/permissions?fields=id`, {
    method: 'POST',
    headers: { ...auth, 'Content-Type': 'application/json' },
    body: JSON.stringify({ type: 'anyone', role: 'reader' }),
  });
  if (!created.ok) {
    throw new CloudError(
      'Berkas arsip belum dapat dibuka pengunjung. Periksa izin berbagi di Google Drive: “Siapa saja yang memiliki link — Pelihat”.',
      'permission',
    );
  }
}

export async function ensureDriveArchive(
  token: string,
  folderId?: string,
  opts: FetchOptions = {},
): Promise<{ id: string; fellBack: boolean }> {
  if (!token) throw new CloudError('Hubungkan akun Google dulu.', 'write-denied');
  const doFetch = opts.fetchImpl ?? fetch;

  // Reuse a previous archive file so repeated clicks do not litter the Drive.
  const parents = folderId ? `'${folderId.replace(/'/g, "\\'")}' in parents` : '';
  const q = [`name = '${ARCHIVE_FILE_NAME}'`, 'trashed = false', parents].filter(Boolean).join(' and ');

  const createFile = async (withParents: boolean) =>
    doFetch(`${DRIVE_API}?fields=id,webViewLink`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: ARCHIVE_FILE_NAME,
        mimeType: 'application/json',
        ...(withParents && folderId ? { parents: [folderId] } : {}),
      }),
      signal: opts.signal,
    });

  /**
   * Folder tujuan sering salah tempel (ID berkas, ID dokumen, atau folder milik
   * akun lain) dan Drive menjawab 404 — bukan galat izin. Arsip tetap harus
   * bisa dibuat, jadi Folder tadi dilepas lalu berkas dibuat di folder utama.
   */
  const createAnywhere = async (): Promise<{ id: string; fellBack: boolean }> => {
    const res = await createFile(Boolean(folderId));
    if (res.status === 404 && folderId) {
      const retry = await createFile(false);
      if (retry.status === 401 || retry.status === 403) {
        throw new CloudError('Akun Google tidak berizin membuat berkas arsip.', 'write-denied');
      }
      if (!retry.ok) throw new CloudError(`Gagal membuat berkas arsip di Drive (${retry.status}).`, 'network');
      const data = (await retry.json().catch(() => ({}))) as { id?: string };
      if (!data.id) throw new CloudError('Drive tidak mengembalikan ID berkas arsip.', 'network');
      return { id: data.id, fellBack: true };
    }
    if (res.status === 401 || res.status === 403) {
      throw new CloudError('Akun Google tidak berizin membuat berkas arsip.', 'write-denied');
    }
    if (!res.ok) throw new CloudError(`Gagal membuat berkas arsip di Drive (${res.status}).`, 'network');
    const data = (await res.json().catch(() => ({}))) as { id?: string };
    if (!data.id) throw new CloudError('Drive tidak mengembalikan ID berkas arsip.', 'network');
    return { id: data.id, fellBack: false };
  };

  const found = await doFetch(
    `${DRIVE_API}?q=${encodeURIComponent(q)}&fields=${encodeURIComponent('files(id,name)')}&pageSize=1`,
    { headers: { Authorization: `Bearer ${token}` }, signal: opts.signal },
  );
  if (found.ok) {
    const data = (await found.json().catch(() => ({}))) as { files?: Array<{ id: string }> };
    if (data.files?.[0]?.id) {
      await ensureDriveArchivePublic(token, data.files[0].id, doFetch);
      return { id: data.files[0].id, fellBack: false };
    }
  }

  const created = await createAnywhere();
  await ensureDriveArchivePublic(token, created.id, doFetch);
  return created;
}

/** Public link to the archive file (text/plain preview) so it can be shared. */
export function driveArchiveLink(fileId: string): string {
  return `https://drive.google.com/file/d/${encodeURIComponent(fileId)}/view`;
}

export interface Snapshot {
  state: AppState;
  savedAt: string;
}

/** Shape written to the store. Kept tiny and versioned. */
interface CloudPayload {
  app: 'ADM PKKS';
  version: number;
  savedAt: string;
  state: AppState;
}

export class CloudError extends Error {
  readonly kind: 'no-config' | 'network' | 'permission' | 'not-found' | 'invalid' | 'write-denied';

  constructor(message: string, kind: CloudError['kind']) {
    super(message);
    this.name = 'CloudError';
    this.kind = kind;
  }
}

function readUrl(config: CloudConfig): string {
  if (config.provider === 'drive') {
    // API key is public by design (restrict it to Drive API + the school domain).
    // The read-only file permission makes this work in a guest browser without OAuth.
    const url = new URL(`${DRIVE_API}/${encodeURIComponent(config.location.trim())}`);
    url.searchParams.set('alt', 'media');
    if (config.key) url.searchParams.set('key', config.key);
    return url.toString();
  }
  const url = config.location.trim();
  if (!config.key) return url;
  const u = new URL(url);
  u.searchParams.set('kelas', config.key);
  return u.toString();
}

function writeUrl(config: CloudConfig): string {
  if (config.provider === 'drive') {
    return `${DRIVE_UPLOAD}/${encodeURIComponent(config.location.trim())}?uploadType=media`;
  }
  return config.location.trim();
}

function headers(config: CloudConfig, accessToken?: string): Record<string, string> {
  const h: Record<string, string> = { 'Content-Type': 'application/json' };
  if (accessToken) h.Authorization = `Bearer ${accessToken}`;
  if (config.key && config.provider === 'generic') h['X-Archive-Key'] = config.key;
  return h;
}

function parsePayload(raw: unknown): Snapshot {
  if (!raw || typeof raw !== 'object') throw new CloudError('Isi penyimpanan bukan arsip yang valid.', 'invalid');
  const obj = raw as Partial<CloudPayload> & Partial<AppState>;
  // Accept both the wrapped payload and a bare AppState (older backups).
  const state = (obj.state ?? obj) as unknown;
  if (!isAppState(state)) throw new CloudError('Isi penyimpanan bukan arsip ADM PKKS yang valid.', 'invalid');
  return { state: migrate(state), savedAt: typeof obj.savedAt === 'string' ? obj.savedAt : '' };
}

export interface FetchOptions {
  signal?: AbortSignal;
  fetchImpl?: typeof fetch;
}

/** Download the shared archive. Throws CloudError with a human message. */
export async function fetchCloudArchive(config: CloudConfig, opts: FetchOptions = {}): Promise<Snapshot> {
  if (config.provider === 'none' || !config.location.trim()) {
    throw new CloudError('Penyimpanan bersama belum diatur.', 'no-config');
  }
  let res: Response;
  try {
    res = await (opts.fetchImpl ?? fetch)(readUrl(config), { signal: opts.signal, headers: headers(config) });
  } catch (err) {
    if (err && typeof err === 'object' && 'name' in err && (err as { name?: string }).name === 'AbortError') throw err;
    throw new CloudError('Tidak dapat menghubungi penyimpanan bersama. Periksa koneksi internet.', 'network');
  }
  if (res.status === 401 || res.status === 403) {
    throw new CloudError('Penyimpanan bersama menolak akses. Pastikan berkas dibagikan untuk publik.', 'permission');
  }
  if (res.status === 404) {
    throw new CloudError('Berkas arsip tidak ditemukan di penyimpanan bersama.', 'not-found');
  }
  if (!res.ok) {
    throw new CloudError(`Penyimpanan bersama mengembalikan kesalahan (${res.status}).`, 'network');
  }
  const text = await res.text();
  if (!text.trim()) throw new CloudError('Penyimpanan bersama masih kosong — belum ada arsip tersimpan.', 'not-found');
  try {
    return parsePayload(JSON.parse(text));
  } catch (err) {
    if (err instanceof CloudError) throw err;
    throw new CloudError('Isi penyimpanan tidak dapat dibaca sebagai JSON.', 'invalid');
  }
}

/** Upload the archive. Needs an OAuth token for Drive. */
export async function pushCloudArchive(
  config: CloudConfig,
  state: AppState,
  token?: string,
  opts: FetchOptions = {},
): Promise<Snapshot> {
  if (config.provider === 'none' || !config.location.trim()) {
    throw new CloudError('Penyimpanan bersama belum diatur.', 'no-config');
  }
  if (config.provider === 'drive' && !token) {
    throw new CloudError('Hubungkan akun Google dulu untuk menulis arsip ke Drive.', 'write-denied');
  }
  const savedAt = new Date().toISOString();
  const payload: CloudPayload = { app: 'ADM PKKS', version: state.version, savedAt, state };
  let res: Response;
  try {
    res = await (opts.fetchImpl ?? fetch)(writeUrl(config), {
      method: config.provider === 'generic' ? 'PUT' : 'PATCH',
      headers: headers(config, token),
      body: JSON.stringify(payload),
      signal: opts.signal,
    });
  } catch (err) {
    if (err && typeof err === 'object' && 'name' in err && (err as { name?: string }).name === 'AbortError') throw err;
    throw new CloudError('Tidak dapat mengunggah arsip. Periksa koneksi internet.', 'network');
  }
  if (res.status === 401 || res.status === 403) {
    throw new CloudError('Tidak berhak menulis arsip. Hubungkan akun Google yang memiliki berkas ini.', 'write-denied');
  }
  if (!res.ok) {
    throw new CloudError(`Penyimpanan bersama menolak penyimpanan (${res.status}).`, 'network');
  }
  return { state, savedAt };
}

/**
 * Read the archive from the first store that answers.
 *
 * With two stores configured (Drive + database) one may fail — permission
 * changed, Worker down, offline — so the next one is tried before giving up.
 * Returns which store answered so the UI can say where the data came from.
 */
export async function fetchFromAnyStore(
  config: CloudConfig,
  opts: FetchOptions = {},
): Promise<Snapshot & { from: StoreConfig }> {
  const stores = storesOf(config);
  if (stores.length === 0) throw new CloudError('Penyimpanan bersama belum diatur.', 'no-config');
  let firstError: unknown = null;
  for (const store of stores) {
    try {
      const snap = await fetchCloudArchive(asConfig(store, config), opts);
      return { ...snap, from: store };
    } catch (err) {
      if (!firstError) firstError = err;
    }
  }
  throw firstError instanceof CloudError
    ? firstError
    : new CloudError('Tidak ada penyimpanan bersama yang dapat dibaca.', 'network');
}

export interface PushAllResult {
  ok: StoreConfig[];
  failed: Array<{ store: StoreConfig; error: CloudError }>;
  savedAt: string;
}

/** Write the archive to every configured store (primary + mirror). */
export async function pushToAllStores(
  config: CloudConfig,
  state: AppState,
  token?: string,
  opts: FetchOptions = {},
): Promise<PushAllResult> {
  const stores = storesOf(config);
  if (stores.length === 0) throw new CloudError('Penyimpanan bersama belum diatur.', 'no-config');
  const ok: StoreConfig[] = [];
  const failed: PushAllResult['failed'] = [];
  let savedAt = '';
  for (const store of stores) {
    try {
      const snap = await pushCloudArchive(asConfig(store, config), state, token, opts);
      ok.push(store);
      savedAt = snap.savedAt;
    } catch (err) {
      failed.push({
        store,
        error:
          err instanceof CloudError ? err : new CloudError('Gagal menyimpan ke salah satu penyimpanan.', 'network'),
      });
    }
  }
  if (ok.length === 0) throw failed[0].error;
  return { ok, failed, savedAt };
}

/** Cache the last downloaded archive so the next visit works offline. */
export function cacheSnapshot(snapshot: Snapshot): void {
  writeJson(STORAGE_KEYS.snapshot, snapshot);
}

export function cachedSnapshot(): Snapshot | null {
  const raw = readJson<Snapshot | null>(STORAGE_KEYS.snapshot, null);
  if (!raw || typeof raw !== 'object' || !isAppState(raw.state)) return null;
  return { state: migrate(raw.state), savedAt: typeof raw.savedAt === 'string' ? raw.savedAt : '' };
}

export interface SyncOrigin {
  kind: 'local' | 'cloud' | 'cached' | 'shared';
  at: string;
  detail?: string;
}

export function setSyncOrigin(origin: SyncOrigin): void {
  writeJson(STORAGE_KEYS.origin, origin);
}

export function getSyncOrigin(): SyncOrigin | null {
  return readJson<SyncOrigin | null>(STORAGE_KEYS.origin, null);
}

/**
 * Penyimpanan bersama sebagai data yang bisa ikut di tautan/QR sekolah.
 *
 * Tanpa ini, pengawas yang membuka tautan di HP baru hanya melihat arsip
 * kosong/percobaan karena konfigurasi penyimpanan hanya ada di peramban admin.
 */
export interface ArchiveShareHint {
  provider: 'drive' | 'generic' | 'bawaan';
  location: string;
  key?: string;
}

/**
 * Alamat arsip yang harus ikut di tautan/QR.
 *
 * Bila admin belum menyiapkan toko sendiri, tautan menunjuk arsip online bawaan
 * (`?arsip=bawaan`) sehingga HP pengawas tidak perlu mengatur apa pun.
 */
export function archiveShareHint(config: CloudConfig): ArchiveShareHint | null {
  if (config.provider === 'none' || !config.location.trim()) {
    return { provider: 'bawaan', location: 'builtin' };
  }
  return {
    provider: config.provider,
    location: config.location.trim(),
    key: config.key,
  };
}
