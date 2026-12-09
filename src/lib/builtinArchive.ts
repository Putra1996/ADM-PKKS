/**
 * Arsip online bawaan situs.
 *
 * Keluhan aslinya: "dibuka di HP pengawas ribet harus setting". Selama ini
 * penyimpanan bersama hanya aktif kalau admin menekan Hubungkan Drive (butuh
 * OAuth Client di Google Cloud) atau menyalakan database sendiri. Modul ini
 * memakai penyimpanan yang menempel pada deploy situs (`/api/arsip`), sehingga:
 *
 *  - admin tidak perlu mengatur apa pun: arsip langsung tersimpan online;
 *  - perangkat lain (HP pengawas) cukup membuka tautan sekolah dan membaca
 *    arsip yang sama, tanpa mengisi ID berkas atau token;
 *  - perubahan di satu perangkat terkirim otomatis dan perangkat lain
 *    menyegarkan arsipnya tiap beberapa detik (realtime ringan).
 *
 * Bila deployment tidak punya `/api/arsip` (mis. dibuka sebagai berkas statis),
 * modul ini gagal dengan tenang: aplikasi kembali ke mode "hanya perangkat ini".
 */

import {
  cacheSnapshot,
  type CloudConfig,
  fetchFromAnyStore,
  loadCloudConfig,
  loadSyncToken,
  type Snapshot,
  type StoreConfig,
  storesOf,
  setSyncOrigin,
  pushToAllStores,
} from './cloud';
import { readJson, writeJson, removeKey, STORAGE_KEYS } from './storage';
import { isAppState, migrate } from '../state/seed';
import type { AppState } from './types';

/** Path relatif agar tetap benar di domain mana pun (Vercel, preview, lokal). */
export const BUILTIN_PATH = '/api/arsip';

/** Identitas arsip bawaan: satu arsip per sekolah (default: `sekolah`). */
const ARSIP_ID = 'sekolah';

const DISMISS_KEY = 'sync.bawaan.off';

/** Status penyimpanan bawaan yang terakhir diperiksa. */
export interface BuiltinStatus {
  /** Penyimpanan bawaan tersedia di deployment ini. */
  ready: boolean;
  /** Sudah ada arsip tersimpan di sana. */
  exists: boolean;
  /** Cara penyimpanan (blob = permanen, sementara = bisa hilang saat redeploy). */
  mode: 'blob' | 'sementara' | '';
  sekolah?: string;
  savedAt?: string;
  dokumen?: number;
}

/** Stabil: getSnapshot harus mengembalikan objek yang sama saat tidak berubah. */
const OFFLINE: BuiltinStatus = { ready: false, exists: false, mode: '' };

let statusCache: BuiltinStatus | null = null;
let probing: Promise<BuiltinStatus> | null = null;
const listeners = new Set<() => void>();

function emit(): void {
  listeners.forEach((fn) => fn());
}

export function subscribeBuiltin(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function builtinStatus(): BuiltinStatus {
  return statusCache ?? OFFLINE;
}

export function resetBuiltin(): void {
  statusCache = null;
  probing = null;
  emit();
}

/** Alamat penyimpanan bawaan untuk konfigurasi toko biasa (`generic`). */
export function builtinConfig(): CloudConfig {
  const url = new URL(BUILTIN_PATH, window.location.origin);
  return { provider: 'generic', location: url.toString(), autoSync: true };
}

/** Apakah pengguna sudah memilih untuk tidak memakai arsip bawaan. */
function dismissed(): boolean {
  return readJson<boolean>(DISMISS_KEY, false) === true;
}

export function dismissBuiltin(): void {
  writeJson(DISMISS_KEY, true);
  emit();
}

export function restoreBuiltin(): void {
  removeKey(DISMISS_KEY);
  resetBuiltin();
  void probeBuiltin(true);
  emit();
}

/**
 * Periksa sekali apakah `/api/arsip` benar-benar menjawab.
 * Hasilnya disimpan supaya pemanggilan berikutnya gratis.
 */
export function probeBuiltin(force = false): Promise<BuiltinStatus> {
  if (!force && statusCache) return Promise.resolve(statusCache);
  if (probing) return probing;
  const opts = { status: '1', t: String(Date.now()) };
  const url = `${BUILTIN_PATH}?${new URLSearchParams(opts).toString()}`;
  probing = fetch(url, { cache: 'no-store' })
    .then(async (res) => {
      const contentType = res.headers.get('content-type') ?? '';
      // Deploy statis tanpa fungsi akan menjawab halaman HTML (rewrite SPA).
      if (!res.ok || !contentType.includes('json')) {
        return OFFLINE;
      }
      const data = (await res.json().catch(() => ({}))) as Partial<BuiltinStatus> & { sudahAda?: boolean };
      return {
        ready: true,
        exists: Boolean(data.sudahAda),
        mode: data.mode === 'blob' ? 'blob' : 'sementara',
        sekolah: typeof data.sekolah === 'string' ? data.sekolah : undefined,
        savedAt: typeof data.savedAt === 'string' ? data.savedAt : undefined,
        dokumen: typeof data.dokumen === 'number' ? data.dokumen : undefined,
      } as BuiltinStatus;
    })
    .catch(() => OFFLINE)
    .then((status) => {
      statusCache = status;
      probing = null;
      emit();
      return status;
    });
  return probing;
}

/** Baca arsip dari penyimpanan bawaan. `null` bila belum ada / tidak tersedia. */
export async function readBuiltin(): Promise<Snapshot | null> {
  if (!statusCache?.ready) return null;
  const url = new URL(BUILTIN_PATH, window.location.origin);
  url.searchParams.set('id', ARSIP_ID);
  url.searchParams.set('t', String(Date.now()));
  const res = await fetch(url.toString(), { cache: 'no-store' }).catch(() => null);
  if (!res || !res.ok) return null;
  const raw = (await res.json().catch(() => null)) as { state?: unknown; savedAt?: string } | null;
  const state = raw?.state ?? raw;
  if (!isAppState(state)) return null;
  return { state: migrate(state), savedAt: typeof raw?.savedAt === 'string' ? raw.savedAt : '' };
}

/** Tulis arsip ke penyimpanan bawaan (dipakai bila pengguna belum memilih toko lain). */
export async function writeBuiltin(state: AppState): Promise<boolean> {
  if (!statusCache?.ready) return false;
  const url = new URL(BUILTIN_PATH, window.location.origin);
  url.searchParams.set('id', ARSIP_ID);
  const key = loadSyncToken();
  const res = await fetch(url.toString(), {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', ...(key ? { 'X-Archive-Key': key } : {}) },
    body: JSON.stringify({ app: 'ADM PKKS', version: state.version, savedAt: new Date().toISOString(), state }),
  }).catch(() => null);
  if (res && res.ok) {
    statusCache = { ...statusCache, exists: true, savedAt: new Date().toISOString(), dokumen: state.docs.length };
    emit();
  }
  return Boolean(res && res.ok);
}

/**
 * Apakah arsip bawaan yang harus dipakai.
 *
 * Urutan prioritas: kalau admin sudah menyiapkan penyimpanan sendiri (Drive /
 * database), itulah yang dipakai. Bila belum, arsip online bawaan mengambil
 * alih — inilah yang membuat HP pengawas tidak perlu setting apa pun.
 */
export function builtinActive(): boolean {
  const config = loadCloudConfig();
  if (storesOf(config).length > 0) return false;
  if (dismissed()) return false;
  return builtinStatus().ready;
}

/**
 * Ambil arsip dari sumber yang benar.
 *
 * `preferBuiltin` dipakai saat tautan sekolah membawa ID arsip bawaan
 * (`?arsip=bawaan`): perangkat itu tidak perlu token/konfigurasi apa pun.
 */
export async function pullShared(preferBuiltin = false): Promise<Snapshot | null> {
  const config = loadCloudConfig();
  const stores = storesOf(config);
  if (preferBuiltin || (stores.length === 0 && builtinActive())) {
    const snap = await readBuiltin();
    if (snap) {
      cacheSnapshot(snap);
      setSyncOrigin({ kind: 'cloud', at: snap.savedAt || new Date().toISOString(), detail: 'arsip online' });
    }
    return snap;
  }
  if (stores.length === 0) return null;
  // Toko milik admin: dipakai lewat jalur yang sudah ada.
  const snap = await fetchFromAnyStore(config);
  cacheSnapshot(snap);
  setSyncOrigin({ kind: 'cloud', at: snap.savedAt || new Date().toISOString() });
  return snap;
}

/** Simpan arsip: ke toko admin bila ada, kalau tidak ke arsip online bawaan. */
export async function pushShared(state: AppState): Promise<boolean> {
  const config = loadCloudConfig();
  const stores = storesOf(config);
  if (stores.length > 0) {
    const result = await pushToAllStores(config, state, loadSyncToken());
    cacheSnapshot({ state, savedAt: result.savedAt });
    setSyncOrigin({ kind: 'cloud', at: result.savedAt });
    return true;
  }
  const ok = await writeBuiltin(state);
  if (ok) {
    cacheSnapshot({ state, savedAt: new Date().toISOString() });
    setSyncOrigin({ kind: 'cloud', at: new Date().toISOString(), detail: 'arsip online' });
  }
  return ok;
}

/**
 * Cermin tambahan: bila admin memakai Drive/database sendiri, arsip tetap
 * ditulis ke arsip online bawaan (best-effort). Tujuannya agar HP pengawas —
 * yang tidak punya token Drive — tetap membaca data terbaru dari situs.
 */
export async function mirrorBuiltin(state: AppState): Promise<boolean> {
  if (dismissed()) return false;
  if (!statusCache) await probeBuiltin();
  if (!statusCache?.ready) return false;
  return writeBuiltin(state);
}

export const BUILTIN_STORAGE_KEYS: StoreConfig = { provider: 'generic', location: BUILTIN_PATH };

export const builtinStorageKey = STORAGE_KEYS.sync;
