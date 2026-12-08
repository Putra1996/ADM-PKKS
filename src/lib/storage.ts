/**
 * Safe, tiny persistence layer built on localStorage.
 * Every read is validated so a corrupted or older payload can never crash the
 * app — we fall back to defaults and keep a backup of the broken value.
 */

const PREFIX = 'adm-pkks:';
const META_PREFIX = 'adm-pkks.meta:';

function store(): Storage | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const probe = '__adm_probe__';
    localStorage.setItem(probe, '1');
    localStorage.removeItem(probe);
    return localStorage;
  } catch {
    return null;
  }
}

export function readJson<T>(key: string, fallback: T, validate?: (value: unknown) => value is T): T {
  const s = store();
  if (!s) return fallback;
  try {
    const raw = s.getItem(PREFIX + key);
    if (!raw) return fallback;
    const parsed: unknown = JSON.parse(raw);
    if (validate && !validate(parsed)) {
      try {
        s.setItem(`${PREFIX}${key}.broken`, raw.slice(0, 200_000));
      } catch {
        /* ignore quota issues on the backup write */
      }
      return fallback;
    }
    return parsed as T;
  } catch {
    return fallback;
  }
}

export function writeJson(key: string, value: unknown): boolean {
  const s = store();
  if (!s) return false;
  try {
    s.setItem(PREFIX + key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function removeKey(key: string): void {
  try {
    localStorage.removeItem(PREFIX + key);
  } catch {
    /* ignore */
  }
}

export function readMeta(key: string): string | null {
  try {
    return localStorage.getItem(META_PREFIX + key);
  } catch {
    return null;
  }
}

export function writeMeta(key: string, value: string): void {
  try {
    localStorage.setItem(META_PREFIX + key, value);
  } catch {
    /* ignore */
  }
}

/** Rough size of everything this app stores, in bytes. */
export function usedBytes(): number {
  const s = store();
  if (!s) return 0;
  let total = 0;
  for (let i = 0; i < s.length; i += 1) {
    const k = s.key(i);
    if (!k) continue;
    if (k.startsWith(PREFIX) || k.startsWith(META_PREFIX)) {
      total += (s.getItem(k)?.length ?? 0) + k.length;
    }
  }
  return total * 2; // UTF-16 code units
}

export function clearAll(): void {
  const s = store();
  if (!s) return;
  const doomed: string[] = [];
  for (let i = 0; i < s.length; i += 1) {
    const k = s.key(i);
    if (k && (k.startsWith(PREFIX) || k.startsWith(META_PREFIX))) doomed.push(k);
  }
  doomed.forEach((k) => s.removeItem(k));
}

export const STORAGE_KEYS = {
  state: 'state',
  sessionToken: 'drive.token',
  selectedVoiceHint: 'ui.hint',
  /** School identity, mirrored here so a first visit is never a blank slate. */
  identity: 'identity',
  /** Archive snapshot cached from the shared database (offline-first). */
  snapshot: 'snapshot',
  /** Which archive was loaded/shown last, and whether it can be trusted. */
  origin: 'sync.origin',
  /** Remote sync settings (never contains a token). */
  sync: 'sync.settings',
  /** Secret needed to write to the shared database. */
  syncToken: 'sync.token',
} as const;
