/**
 * Arsip online bawaan: perangkat tanpa setelan apa pun (HP pengawas, jendela
 * samaran) harus langsung membaca arsip sekolah, dan setiap perubahan harus
 * terkirim otomatis — tanpa OAuth, tanpa ID berkas, tanpa isi formulir.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { App } from '../src/App';
import { StoreProvider } from '../src/state/store';
import { ToastProvider } from '../src/components/ui/Toast';
import { defaultState, sampleDocs } from '../src/state/seed';
import { archiveFromQuery, withArchive } from '../src/state/identity';
import { archiveShareHint } from '../src/lib/cloud';
import { builtinActive, probeBuiltin, resetBuiltin } from '../src/lib/builtinArchive';
import { resetCloudSync } from '../src/state/useCloudSync';

const SCHOOL_DOC = {
  ...sampleDocs()[0],
  id: 'doc-online-1',
  title: 'Laporan PPKKS daring',
  source: 'manual' as const,
};

const REMOTE_STATE = {
  ...defaultState(),
  onboarded: true,
  profile: { ...defaultState().profile, schoolName: 'SD Negeri Klumprit 04' },
  docs: [SCHOOL_DOC],
};

/** Server arsip online tiruan yang menyimpan isi PUT. */
function fakeOnlineStore(initialState: unknown | null, mode: 'blob' | 'sementara' = 'blob') {
  let stored: unknown = initialState;
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    const target = String(url);
    if (!target.includes('/api/arsip')) return new Response('{}', { status: 404 });
    const method = init?.method ?? 'GET';
    if (method === 'GET') {
      if (target.includes('status=1')) {
        return new Response(JSON.stringify({ ok: true, sudahAda: Boolean(stored), mode }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (!stored) return new Response('{}', { status: 404, headers: { 'Content-Type': 'application/json' } });
      return new Response(JSON.stringify({ savedAt: '2026-12-09T00:00:00.000Z', state: stored }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    stored = JSON.parse(String(init?.body)).state;
    return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  });
  return { fetchMock, stored: () => stored };
}

function renderApp(hash = '#/arsip') {
  window.location.hash = hash;
  return render(
    <StoreProvider initial={{ ...defaultState(), onboarded: true }}>
      <ToastProvider>
        <App />
      </ToastProvider>
    </StoreProvider>,
  );
}

beforeEach(() => {
  localStorage.clear();
  resetCloudSync();
  resetBuiltin();
});

afterEach(() => {
  vi.unstubAllGlobals();
  resetBuiltin();
  window.history.replaceState(null, '', '/');
});

describe('Tautan membawa alamat arsip', () => {
  it('memakai ?arsip=bawaan saat admin belum menyiapkan penyimpanan', () => {
    expect(archiveShareHint({ provider: 'none', location: '' })).toEqual({ provider: 'bawaan', location: 'builtin' });
    expect(withArchive('#/', { provider: 'bawaan', location: 'builtin' })).toBe('#/?arsip=bawaan');
    expect(archiveFromQuery({ arsip: 'bawaan' })).toEqual({ provider: 'bawaan', location: 'builtin', key: undefined });
    const driveHint = archiveShareHint({ provider: 'drive', location: 'drive-file-1', key: 'AIzaPublic' });
    expect(withArchive('#/', driveHint)).toContain('arsip_kunci=AIzaPublic');
    expect(archiveFromQuery({ arsip: 'drive', arsip_id: 'drive-file-1', arsip_kunci: 'AIzaPublic' })).toEqual({
      provider: 'drive', location: 'drive-file-1', key: 'AIzaPublic',
    });
  });
});

describe('Arsip online bawaan', () => {
  it('mendeteksi penyimpanan online di alamat situs', async () => {
    const store = fakeOnlineStore(REMOTE_STATE);
    vi.stubGlobal('fetch', store.fetchMock);
    const status = await probeBuiltin(true);
    expect(status).toMatchObject({ ready: true, exists: true, mode: 'blob' });
    expect(builtinActive()).toBe(true);
  });

  it('memberi tahu admin jika endpoint sementara kosong, bukan menganggap arsip sudah dibagikan', async () => {
    const store = fakeOnlineStore(null, 'sementara');
    vi.stubGlobal('fetch', store.fetchMock);

    renderApp('#/?kelola=1');

    expect(await screen.findByText(/Arsip belum tersimpan untuk perangkat lain/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Atur penyimpanan/i })).toBeInTheDocument();
  });

  it('perangkat baru langsung menampilkan arsip sekolah tanpa setting', async () => {
    const store = fakeOnlineStore(REMOTE_STATE);
    vi.stubGlobal('fetch', store.fetchMock);

    renderApp('#/arsip');

    expect(await screen.findByText('Laporan PPKKS daring')).toBeInTheDocument();
    // Tampilan perangkat pengawas hanya baca, tanpa menu konfigurasi atau kartu setup.
    expect(screen.getByRole('link', { name: 'Beranda' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Arsip' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Drive' })).not.toBeInTheDocument();
    expect(screen.queryByText(/Agar perangkat lain melihat arsip yang sama/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Tambah dokumen/i })).not.toBeInTheDocument();
    // Tidak perlu mengisi apa pun: konfigurasi tetap kosong.
    expect(localStorage.getItem('adm-pkks:sync.settings')).toBeNull();
  });

  it('menyimpan perubahan ke arsip online secara otomatis', async () => {
    const store = fakeOnlineStore(null);
    vi.stubGlobal('fetch', store.fetchMock);

    renderApp('#/arsip?kelola=1');
    await screen.findByText('Laporan PPKKS daring').catch(() => undefined);

    // Autosync menunggu 4 detik setelah perubahan supaya tidak menembak tiap ketikan.
    const put = await waitFor(
      () => {
        const call = store.fetchMock.mock.calls.find((c) => c[1]?.method === 'PUT');
        expect(call).toBeTruthy();
        return call!;
      },
      { timeout: 8000 },
    );
    expect(String(put[0])).toContain('/api/arsip');
    expect(JSON.parse(String(put[1]?.body)).state.docs.length).toBeGreaterThan(0);
  });
});
