import { describe, expect, it, beforeEach, vi } from 'vitest';
import { defaultState } from '../src/state/seed';
import { loadState } from '../src/state/seed';
import {
  cacheSnapshot,
  cachedSnapshot,
  CloudError,
  EMPTY_CLOUD,
  fetchCloudArchive,
  loadCloudConfig,
  loadSyncToken,
  pushCloudArchive,
  saveCloudConfig,
  saveSyncToken,
  setSyncOrigin,
  getSyncOrigin,
} from '../src/lib/cloud';

const DRIVE_FILE = '1AbCdEfGhIjKlMnOpQrStUv';

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

const SCHOOL_STATE = {
  ...defaultState(),
  profile: { ...defaultState().profile, schoolName: 'SD Negeri Klumprit 04' },
  docs: defaultState().docs.map((d, i) => (i === 0 ? { ...d, title: 'SKP Sekolah Contoh' } : d)),
};

beforeEach(() => {
  localStorage.clear();
});

describe('Pengaturan penyimpanan bersama', () => {
  it('menyimpan dan membaca konfigurasi', () => {
    expect(loadCloudConfig()).toEqual(EMPTY_CLOUD);
    saveCloudConfig({ provider: 'generic', location: 'https://arsip.sekolah.sch.id/api', key: 'smpn2', autoSync: true });
    expect(loadCloudConfig()).toEqual({
      provider: 'generic',
      location: 'https://arsip.sekolah.sch.id/api',
      key: 'smpn2',
      autoSync: true,
    });
    saveCloudConfig({ provider: 'none', location: '' });
    expect(loadCloudConfig().provider).toBe('none');
  });

  it('token disimpan terpisah dan bisa dihapus', () => {
    saveSyncToken('  ya29.token  ');
    expect(loadSyncToken()).toBe('ya29.token');
    saveSyncToken('');
    expect(loadSyncToken()).toBe('');
  });
});

describe('fetchCloudArchive', () => {
  it('mengambil arsip sekolah dari database (payload terbungkus)', async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse({ app: 'ADM PKKS', version: 3, savedAt: '2026-12-01T00:00:00.000Z', state: SCHOOL_STATE }),
    );
    const snap = await fetchCloudArchive(
      { provider: 'generic', location: 'https://contoh.sch.id/arsip' },
      { fetchImpl: fetchImpl as unknown as typeof fetch },
    );
    expect(fetchImpl).toHaveBeenCalledWith('https://contoh.sch.id/arsip', expect.objectContaining({}));
    expect(snap.state.profile.schoolName).toBe('SD Negeri Klumprit 04');
    expect(snap.state.docs[0].title).toBe('SKP Sekolah Contoh');
    expect(snap.savedAt).toBe('2026-12-01T00:00:00.000Z');
  });

  it('menerima AppState polos (cadangan lama) dan menormalkannya', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ ...SCHOOL_STATE, docs: [] }));
    const snap = await fetchCloudArchive(
      { provider: 'generic', location: 'https://contoh.sch.id/arsip' },
      { fetchImpl: fetchImpl as unknown as typeof fetch },
    );
    expect(snap.state.docs).toEqual([]);
    expect(snap.state.teachers.length).toBeGreaterThan(0);
  });

  it('memakai endpoint Drive alt=media untuk berkas arsip', async () => {
    const fetchImpl = vi.fn(async (_url: string, _init?: RequestInit) => jsonResponse({ state: SCHOOL_STATE }));
    await fetchCloudArchive(
      { provider: 'drive', location: DRIVE_FILE },
      { fetchImpl: fetchImpl as unknown as typeof fetch },
    );
    const url = String(fetchImpl.mock.calls[0][0]);
    expect(url).toContain(`https://www.googleapis.com/drive/v3/files/${DRIVE_FILE}`);
    expect(url).toContain('alt=media');
  });

  it('menambahkan kunci arsip pada permintaan database bersama', async () => {
    const fetchImpl = vi.fn(async (_url: string, _init?: RequestInit) => jsonResponse({ state: SCHOOL_STATE }));
    await fetchCloudArchive(
      { provider: 'generic', location: 'https://contoh.sch.id/api', key: 'smpn2' },
      { fetchImpl: fetchImpl as unknown as typeof fetch },
    );
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toContain('kelas=smpn2');
    expect((init?.headers as Record<string, string>)['X-Archive-Key']).toBe('smpn2');
  });

  it('memberi pesan jelas untuk akses ditolak, kosong, dan isi rusak', async () => {
    const denied = vi.fn(async () => new Response('nope', { status: 403 }));
    await expect(
      fetchCloudArchive({ provider: 'drive', location: DRIVE_FILE }, { fetchImpl: denied as unknown as typeof fetch }),
    ).rejects.toMatchObject({ kind: 'permission' });

    const empty = vi.fn(async () => new Response('', { status: 200 }));
    await expect(
      fetchCloudArchive(
        { provider: 'generic', location: 'https://contoh.sch.id/api' },
        { fetchImpl: empty as unknown as typeof fetch },
      ),
    ).rejects.toMatchObject({ kind: 'not-found' });

    const broken = vi.fn(async () => new Response('{ bukan json', { status: 200 }));
    await expect(
      fetchCloudArchive(
        { provider: 'generic', location: 'https://contoh.sch.id/api' },
        { fetchImpl: broken as unknown as typeof fetch },
      ),
    ).rejects.toBeInstanceOf(CloudError);

    const wrong = vi.fn(async () => jsonResponse({ halo: 'dunia' }));
    await expect(
      fetchCloudArchive(
        { provider: 'generic', location: 'https://contoh.sch.id/api' },
        { fetchImpl: wrong as unknown as typeof fetch },
      ),
    ).rejects.toMatchObject({ kind: 'invalid' });
  });

  it('mengirim API key Drive saat pembaca tamu mengambil arsip publik', async () => {
    const fetchImpl = vi.fn(async (_url: string, _init?: RequestInit) => jsonResponse({ state: SCHOOL_STATE }));
    await fetchCloudArchive({ provider: 'drive', location: DRIVE_FILE, key: 'AIzaPublicKey' }, {
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    expect(String(fetchImpl.mock.calls[0][0])).toContain('alt=media');
    expect(String(fetchImpl.mock.calls[0][0])).toContain('key=AIzaPublicKey');
  });

  it('menolak konfigurasi kosong dan kegagalan jaringan', async () => {
    await expect(fetchCloudArchive(EMPTY_CLOUD)).rejects.toMatchObject({ kind: 'no-config' });
    const offline = vi.fn(async () => {
      throw new TypeError('Failed to fetch');
    });
    await expect(
      fetchCloudArchive(
        { provider: 'generic', location: 'https://contoh.sch.id/api' },
        { fetchImpl: offline as unknown as typeof fetch },
      ),
    ).rejects.toMatchObject({ kind: 'network' });
  });
});

describe('pushCloudArchive', () => {
  it('mengunggah arsip dengan PATCH ke Drive dan butuh token', async () => {
    await expect(
      pushCloudArchive({ provider: 'drive', location: DRIVE_FILE }, SCHOOL_STATE),
    ).rejects.toMatchObject({ kind: 'write-denied' });

    const fetchImpl = vi.fn(async (_url: string, _init?: RequestInit) => jsonResponse({ id: DRIVE_FILE }));
    const snap = await pushCloudArchive(
      { provider: 'drive', location: DRIVE_FILE },
      SCHOOL_STATE,
      'ya29.token',
      { fetchImpl: fetchImpl as unknown as typeof fetch },
    );
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toContain('/upload/drive/v3/files/');
    expect(init?.method).toBe('PATCH');
    expect((init?.headers as Record<string, string>).Authorization).toBe('Bearer ya29.token');
    expect(JSON.parse(String(init?.body)).state.profile.schoolName).toBe('SD Negeri Klumprit 04');
    expect(snap.savedAt).toMatch(/^\d{4}-/);
  });

  it('memakai PUT untuk database sendiri', async () => {
    const fetchImpl = vi.fn(async (_url: string, _init?: RequestInit) => new Response('{}', { status: 200 }));
    await pushCloudArchive(
      { provider: 'generic', location: 'https://contoh.sch.id/api', key: 'smpn2' },
      SCHOOL_STATE,
      undefined,
      { fetchImpl: fetchImpl as unknown as typeof fetch },
    );
    expect(fetchImpl.mock.calls[0][1]?.method).toBe('PUT');
  });
});

describe('Snapshots & boot state', () => {
  it('menyimpan salinan arsip bersama dan memakainya saat aplikasi dibuka', () => {
    expect(cachedSnapshot()).toBeNull();
    cacheSnapshot({ state: SCHOOL_STATE, savedAt: '2026-12-01T00:00:00.000Z' });
    expect(cachedSnapshot()?.state.profile.schoolName).toBe('SD Negeri Klumprit 04');
    // A fresh load (e.g. a supervisor opening the link) uses the shared copy.
    expect(loadState().profile.schoolName).toBe('SD Negeri Klumprit 04');
    expect(loadState().docs[0].title).toBe('SKP Sekolah Contoh');
  });

  it('mencatat asal arsip yang sedang tampil', () => {
    expect(getSyncOrigin()).toBeNull();
    setSyncOrigin({ kind: 'cloud', at: '2026-12-02T00:00:00.000Z' });
    expect(getSyncOrigin()).toEqual({ kind: 'cloud', at: '2026-12-02T00:00:00.000Z' });
  });
});

describe('ensureDriveArchive', () => {
  it('memakai berkas arsip yang sudah ada', async () => {
    const { ensureDriveArchive } = await import('../src/lib/cloud');
    const fetchImpl = vi.fn(async (_url: string, _init?: RequestInit) =>
      jsonResponse({ files: [{ id: 'existing-file' }] }),
    );
    const { id, fellBack } = await ensureDriveArchive('ya29.token', undefined, {
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    expect(id).toBe('existing-file');
    expect(fellBack).toBe(false);
    expect(String(fetchImpl.mock.calls[0][0])).toContain('adm-pkks-arsip.json');
    expect((fetchImpl.mock.calls[0][1]?.headers as Record<string, string>).Authorization).toBe('Bearer ya29.token');
  });

  it('membuat berkas baru di folder tujuan bila belum ada', async () => {
    const { ensureDriveArchive } = await import('../src/lib/cloud');
    const calls: Array<[string, RequestInit | undefined]> = [];
    const fetchImpl = vi.fn(async (url: string, init?: RequestInit) => {
      calls.push([url, init]);
      if (init?.method === 'POST') return jsonResponse({ id: 'new-file' });
      return jsonResponse({ files: [] });
    });
    const { id, fellBack } = await ensureDriveArchive('ya29.token', 'FOLDERID1234', {
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    expect(id).toBe('new-file');
    expect(fellBack).toBe(false);
    const post = calls.find((c) => c[1]?.method === 'POST')!;
    expect(post[0]).toContain('drive/v3/files');
    expect(JSON.parse(String(post[1]?.body))).toMatchObject({
      name: 'adm-pkks-arsip.json',
      parents: ['FOLDERID1234'],
    });
  });

  it('folder tujuan 404: berkas dibuat di folder utama Drive (tanpa parents)', async () => {
    const { ensureDriveArchive } = await import('../src/lib/cloud');
    const posts: Array<Record<string, unknown>> = [];
    const fetchImpl = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.includes('/permissions?')) return jsonResponse({ permissions: [{ type: 'anyone', role: 'reader' }] });
      if (init?.method === 'POST') {
        const body = JSON.parse(String(init.body)) as Record<string, unknown>;
        posts.push(body);
        // Folder asing/tidak ada → Drive menjawab 404 ServiceException.
        if (body.parents) return new Response('{"error":{"code":404}}', { status: 404 });
        return jsonResponse({ id: 'fallback-file' });
      }
      return jsonResponse({ files: [] });
    });

    const result = await ensureDriveArchive('ya29.token', 'FOLDER_ASING', {
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    expect(result).toEqual({ id: 'fallback-file', fellBack: true });
    expect(posts).toHaveLength(2);
    expect(posts[1].parents).toBeUndefined();
  });

  it('menolak tanpa token dan menerjemahkan 403', async () => {
    const { ensureDriveArchive } = await import('../src/lib/cloud');
    await expect(ensureDriveArchive('')).rejects.toMatchObject({ kind: 'write-denied' });
    const denied = vi.fn(async () => new Response('no', { status: 403 }));
    await expect(
      ensureDriveArchive('ya29.token', undefined, { fetchImpl: denied as unknown as typeof fetch }),
    ).rejects.toMatchObject({ kind: 'write-denied' });
  });
});

describe('Dua penyimpanan sekaligus', () => {
  const DRIVE = { provider: 'drive' as const, location: 'drive-file-1' };
  const DB = { provider: 'generic' as const, location: 'https://arsip.sekolah.sch.id/api', key: 'smpn2' };

  it('storesOf() mendaftar penyimpanan utama dan kedua tanpa duplikat', async () => {
    const { storesOf, asConfig } = await import('../src/lib/cloud');
    expect(storesOf(EMPTY_CLOUD)).toEqual([]);
    expect(storesOf({ ...EMPTY_CLOUD, ...DRIVE, mirror: DB })).toHaveLength(2);
    // Same location twice is not written twice.
    expect(storesOf({ ...EMPTY_CLOUD, ...DB, mirror: { ...DB } })).toHaveLength(1);
    expect(asConfig(DB).provider).toBe('generic');
    // Konfigurasi dibaca ulang lengkap dengan mirror.
    saveCloudConfig({ ...EMPTY_CLOUD, ...DRIVE, mirror: DB, autoSync: true });
    expect(loadCloudConfig().mirror).toEqual({
      provider: 'generic',
      location: 'https://arsip.sekolah.sch.id/api',
      key: 'smpn2',
      folderId: undefined,
    });
  });

  it('pushToAllStores menulis ke keduanya', async () => {
    const { pushToAllStores } = await import('../src/lib/cloud');
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    const fetchImpl = vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({ url, init });
      return new Response('{}', { status: 200 });
    });
    const result = await pushToAllStores(
      { ...EMPTY_CLOUD, ...DRIVE, mirror: DB },
      SCHOOL_STATE,
      'ya29.token',
      { fetchImpl: fetchImpl as unknown as typeof fetch },
    );
    expect(result.ok).toHaveLength(2);
    expect(result.failed).toHaveLength(0);
    expect(calls.some((c) => c.init?.method === 'PATCH' && c.url.includes('upload/drive/v3/files/drive-file-1'))).toBe(
      true,
    );
    expect(calls.some((c) => c.init?.method === 'PUT' && c.url.includes('arsip.sekolah.sch.id'))).toBe(true);
  });

  it('melaporkan kegagalan sebagian tetapi tetap menganggap tersimpan', async () => {
    const { pushToAllStores } = await import('../src/lib/cloud');
    const fetchImpl = vi.fn(async (url: string) =>
      url.includes('drive/v3') ? new Response('{}', { status: 200 }) : new Response('down', { status: 500 }),
    );
    const result = await pushToAllStores(
      { ...EMPTY_CLOUD, ...DRIVE, mirror: DB },
      SCHOOL_STATE,
      'ya29.token',
      { fetchImpl: fetchImpl as unknown as typeof fetch },
    );
    expect(result.ok.map((s) => s.provider)).toEqual(['drive']);
    expect(result.failed.map((f) => f.store.provider)).toEqual(['generic']);
    expect(result.failed[0].error).toBeInstanceOf(CloudError);
  });

  it('gagal total bila semua penyimpanan menolak', async () => {
    const { pushToAllStores } = await import('../src/lib/cloud');
    await expect(
      pushToAllStores({ ...EMPTY_CLOUD, ...DRIVE, mirror: DB }, SCHOOL_STATE, 'ya29.token', {
        fetchImpl: (async () => new Response('no', { status: 403 })) as unknown as typeof fetch,
      }),
    ).rejects.toBeInstanceOf(CloudError);
  });

  it('fetchFromAnyStore memakai penyimpanan kedua bila yang pertama gagal', async () => {
    const { fetchFromAnyStore } = await import('../src/lib/cloud');
    const fetchImpl = vi.fn(async (url: string) => {
      if (url.includes('drive/v3')) return new Response('no', { status: 403 });
      return jsonResponse({ state: SCHOOL_STATE, savedAt: '2026-12-03T00:00:00.000Z' });
    });
    const snap = await fetchFromAnyStore(
      { ...EMPTY_CLOUD, ...DRIVE, mirror: DB },
      { fetchImpl: fetchImpl as unknown as typeof fetch },
    );
    expect(snap.from.provider).toBe('generic');
    expect(snap.state.profile.schoolName).toBe('SD Negeri Klumprit 04');
  });

  it('fetchFromAnyStore melempar kesalahan pertama bila semuanya gagal', async () => {
    const { fetchFromAnyStore } = await import('../src/lib/cloud');
    const fetchImpl = vi.fn(async () => new Response('nope', { status: 403 }));
    await expect(
      fetchFromAnyStore({ ...EMPTY_CLOUD, ...DRIVE, mirror: DB }, { fetchImpl: fetchImpl as unknown as typeof fetch }),
    ).rejects.toMatchObject({ kind: 'permission' });
  });
});
