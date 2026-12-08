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
  profile: { ...defaultState().profile, schoolName: 'SMP Negeri 2 Cilacap' },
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
    expect(snap.state.profile.schoolName).toBe('SMP Negeri 2 Cilacap');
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
    expect(JSON.parse(String(init?.body)).state.profile.schoolName).toBe('SMP Negeri 2 Cilacap');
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
    expect(cachedSnapshot()?.state.profile.schoolName).toBe('SMP Negeri 2 Cilacap');
    // A fresh load (e.g. a supervisor opening the link) uses the shared copy.
    expect(loadState().profile.schoolName).toBe('SMP Negeri 2 Cilacap');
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
    const id = await ensureDriveArchive('ya29.token', undefined, {
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    expect(id).toBe('existing-file');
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
    const id = await ensureDriveArchive('ya29.token', 'FOLDERID1234', {
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    expect(id).toBe('new-file');
    const post = calls.find((c) => c[1]?.method === 'POST')!;
    expect(post[0]).toContain('drive/v3/files');
    expect(JSON.parse(String(post[1]?.body))).toMatchObject({
      name: 'adm-pkks-arsip.json',
      parents: ['FOLDERID1234'],
    });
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
