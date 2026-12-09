/**
 * Shared identity for a deployment.
 *
 * This is a static, server-less site: everybody who opens the same URL gets the
 * same bundle, so the school identity (name, kepala sekolah, tahun ajaran) must
 * not live *only* in one browser. When the site is opened through a QR code on
 * another phone, a blank slate — "atur nama sekolah" again — is a bug.
 *
 * The identity is therefore stored twice:
 *  - per browser, so a first visit on any device already looks complete
 *    (see `loadState`/`mirrorIdentity`), and
 *  - inside every share link/QR code (`?sekolah=…`), so a scan of a printed QR
 *    carries the school identity with it.
 */

import type { AppState, Profile } from '../lib/types';
import { readJson, STORAGE_KEYS, writeJson } from '../lib/storage';

/** Fields copied into a share link. */
export interface Identity {
  schoolName: string;
  kepalaSekolah: string;
  tahunAjaran: string;
  npsn?: string;
  pengawas?: string;
  kota?: string;
}

/**
 * Where the shared archive lives, carried by the share link so a brand-new
 * device (HP pengawas) reads the school copy instead of an empty placeholder.
 *
 * Shape: `?arsip=drive|generic&arsip_id=<berkas/URL>&arsip_kunci=<kunci>`.
 */
export interface ArchiveHint {
  provider: 'drive' | 'generic' | 'bawaan';
  location: string;
  key?: string;
}

/** Tambahkan alamat penyimpanan bersama ke tautan/QR sekolah. */
export function withArchive(hash: string, hint?: ArchiveHint | null): string {
  if (!hint?.location?.trim()) return hash;
  const [path, rawQuery = ''] = hash.split('?');
  const params = new URLSearchParams(rawQuery);
  if (!params.has('arsip')) {
    params.set('arsip', hint.provider);
    if (hint.provider === 'bawaan') {
      // Arsip online bawaan: lokasinya situs ini sendiri, tidak perlu ID.
      if (hint.key) params.set('arsip_kunci', hint.key);
    } else {
      params.set('arsip_id', hint.location.trim());
      if (hint.provider === 'generic' && hint.key) params.set('arsip_kunci', hint.key);
    }
  }
  const query = params.toString();
  return query ? `${path}?${query}` : path;
}

/** Baca alamat penyimpanan bersama dari tautan hasil pindai. */
export function archiveFromQuery(query: Record<string, string>): ArchiveHint | undefined {
  // `?arsip=bawaan` = pakai arsip online milik situs ini (tanpa ID/ token).
  if (query.arsip === 'bawaan') {
    return { provider: 'bawaan', location: 'builtin', key: query.arsip_kunci?.trim() || undefined };
  }
  const provider = query.arsip === 'drive' ? 'drive' : query.arsip === 'generic' ? 'generic' : null;
  const location = (query.arsip_id ?? '').trim();
  if (!provider || !location) return undefined;
  if (provider === 'generic' && !/^https?:\/\//i.test(location)) return undefined;
  return { provider, location, key: provider === 'generic' ? query.arsip_kunci?.trim() || undefined : undefined };
}

const IDENTITY_PARAMS: Array<[keyof Identity, string]> = [
  ['schoolName', 'sekolah'],
  ['kepalaSekolah', 'kepsek'],
  ['tahunAjaran', 'tahun'],
  ['kota', 'kota'],
  ['npsn', 'npsn'],
  ['pengawas', 'pengawas'],
];

export function identityOf(profile: Profile): Identity {
  return {
    schoolName: profile.schoolName ?? '',
    kepalaSekolah: profile.kepalaSekolah ?? '',
    tahunAjaran: profile.tahunAjaran ?? '',
    npsn: profile.npsn || undefined,
    pengawas: profile.pengawas || undefined,
    kota: profile.kota || undefined,
  };
}

export function isIdentitySet(profile: Profile): boolean {
  return Boolean(profile.schoolName?.trim());
}

/** Merge a partial identity over a profile, ignoring empty values. */
export function mergeIdentity(profile: Profile, identity: Partial<Identity>): Profile {
  const next: Profile = { ...profile };
  for (const key of Object.keys(identity) as Array<keyof Identity>) {
    const value = identity[key];
    if (typeof value === 'string' && value.trim()) next[key] = value.trim();
  }
  return next;
}

/** Identity hints carried by a share link, e.g. `?sekolah=…&kepsek=…`. */
export function withIdentity(hash: string, identity?: Identity): string {
  if (!identity?.schoolName?.trim()) return hash;
  const [path, rawQuery = ''] = hash.split('?');
  const params = new URLSearchParams(rawQuery);
  for (const [key, param] of IDENTITY_PARAMS) {
    const value = identity[key];
    if (param && value && !params.has(param)) params.set(param, String(value));
  }
  const query = params.toString();
  return query ? `${path}?${query}` : path;
}

/** Read identity hints from a parsed hash query. */
export function identityFromQuery(query: Record<string, string>): Partial<Identity> {
  const out: Partial<Identity> = {};
  for (const [key, param] of IDENTITY_PARAMS) {
    const value = query[param];
    if (value && value.trim()) out[key] = value.trim();
  }
  return out;
}

/**
 * Adopt identity hints into the app state.
 * Returns the same object when nothing changed so callers can skip a render.
 */
export function applyIdentity(state: AppState, identity?: Partial<Identity>): AppState {
  if (!identity) return state;
  const profile = mergeIdentity(state.profile, identity);
  const changed = (Object.keys(profile) as Array<keyof Profile>).some((k) => profile[k] !== state.profile[k]);
  if (!changed) return state;
  // Identity arriving from a link also completes the first-run setup: the
  // visitor should land on the archive, not on the school-name form.
  return { ...state, profile, onboarded: state.onboarded || isIdentitySet(profile) };
}

/** Persist the identity so every later visit on this device starts complete. */
export function mirrorIdentity(state: AppState): void {
  if (isIdentitySet(state.profile)) writeJson(STORAGE_KEYS.identity, identityOf(state.profile));
}

/** Last identity this device saw. */
export function storedIdentity(): Partial<Identity> | null {
  return readJson<Partial<Identity> | null>(STORAGE_KEYS.identity, null);
}
