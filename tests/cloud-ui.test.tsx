import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, act, within, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from '../src/App';
import { StoreProvider } from '../src/state/store';
import { ToastProvider } from '../src/components/ui/Toast';
import { defaultState } from '../src/state/seed';
import { saveCloudConfig, saveSyncToken } from '../src/lib/cloud';
import { resetCloudSync } from '../src/state/useCloudSync';
import { resetBuiltin } from '../src/lib/builtinArchive';

vi.mock('../src/components/PdfBook', () => ({ PdfBook: () => <div data-testid="pdf-stub" /> }));

const SCHOOL_STATE = {
  ...defaultState(),
  profile: { ...defaultState().profile, schoolName: 'SD Negeri Klumprit 04', tahunAjaran: '2026/2027' },
  docs: defaultState().docs.map((d, i) =>
    i === 0 ? { ...d, id: 'skp-sekolah', title: 'SKP Kepala Sekolah 2026' } : d,
  ),
  onboarded: true,
};

function renderApp(hash = '#/arsip') {
  localStorage.setItem('adm-pkks:mode-pengelola', '1');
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
  localStorage.setItem('adm-pkks:mode-pengelola', '1');
  resetCloudSync();
  resetBuiltin();
  // Bawaannya: alamat ini tidak punya arsip online (situlah gunanya Drive /
  // database di panel ini). Tes khusus arsip online menimpanya sendiri.
  vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 404 })));
  window.location.hash = '#/';
});

afterEach(() => {
  vi.unstubAllGlobals();
  resetBuiltin();
});

describe('Arsip bersama untuk pengawas', () => {
  it('memuat arsip sekolah dari database saat dibuka di perangkat lain', async () => {
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) =>
      new Response(JSON.stringify({ savedAt: '2026-12-01T00:00:00.000Z', state: SCHOOL_STATE }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    saveCloudConfig({ provider: 'generic', location: 'https://arsip.sekolah.sch.id/api' });
    renderApp('#/arsip');

    // The shared archive replaces the local sample data.
    expect(await screen.findByText('SKP Kepala Sekolah 2026')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalled();
    expect(screen.queryByText(/Tidak ada dokumen yang cocok/i)).not.toBeInTheDocument();
  });

  it('tetap menampilkan arsip lokal bila penyimpanan bersama gagal', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('nope', { status: 403 })),
    );
    saveCloudConfig({ provider: 'generic', location: 'https://arsip.sekolah.sch.id/api' });
    renderApp('#/arsip');

    expect(await screen.findByRole('heading', { name: /Semua dokumen kinerja/i })).toBeInTheDocument();
    // Sample archive is still readable; nothing is wiped by a failed sync.
    expect(screen.getAllByText(/SKP 2026/i).length).toBeGreaterThan(0);
  });

  it('tidak menimpa suntingan lokal yang belum dipublikasikan', async () => {
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) =>
      new Response(JSON.stringify({ state: SCHOOL_STATE }), { status: 200 }),
    );
    vi.stubGlobal('fetch', fetchMock);
    // Arsip contoh saja dianggap belum diisi; yang dilindungi adalah dokumen
    // yang benar-benar ditambahkan pengguna di perangkat ini.
    const edited = {
      ...defaultState(),
      onboarded: true,
      docs: [
        ...defaultState().docs,
        {
          ...defaultState().docs[0],
          id: 'doc-lokal',
          title: 'Dokumen lokal belum dikirim',
          source: 'manual' as const,
        },
      ],
    };
    localStorage.setItem('adm-pkks:state', JSON.stringify(edited));
    saveCloudConfig({ provider: 'generic', location: 'https://arsip.sekolah.sch.id/api' });

    renderApp('#/arsip');
    await act(async () => {
      await new Promise((r) => setTimeout(r, 300));
    });
    // Hanya pemeriksaan arsip online yang boleh jalan — arsip lokal tidak ditimpa.
    const shared = fetchMock.mock.calls.filter((c) => String(c[0]).includes('arsip.sekolah.sch.id'));
    expect(shared).toHaveLength(0);
    expect(screen.queryByText('SKP Kepala Sekolah 2026')).not.toBeInTheDocument();
  });

  it('menyimpan arsip ke penyimpanan bersama dari Pengaturan', async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => new Response('{}', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    saveCloudConfig({ provider: 'generic', location: 'https://arsip.sekolah.sch.id/api', autoSync: false });

    renderApp('#/pengaturan?tab=data');
    await screen.findByRole('heading', { name: /Atur arsip Anda/i });

    const panel = (await screen.findByRole('heading', { name: /Arsip bersama \(database\)/i })).closest('section')!;
    expect(
      within(panel).getAllByRole('status').map((el) => el.textContent).join(' '),
    ).toMatch(/Google|Database|perangkat ini/);

    await user.click(within(panel).getByRole('button', { name: /Simpan ke penyimpanan/i }));
    // The upload may follow the boot-time read, so look for the write itself.
    await waitFor(() => expect(fetchMock.mock.calls.some((c) => c[1]?.method === 'PUT')).toBe(true));
    const [url, init] = fetchMock.mock.calls.find((c) => c[1]?.method === 'PUT')!;
    expect(url).toBe('https://arsip.sekolah.sch.id/api');
    expect(init?.method).toBe('PUT');
    expect(JSON.parse(String(init?.body)).state.docs.length).toBeGreaterThan(0);
  });

  it('menjelaskan bahwa tanpa penyimpanan bersama data hanya ada di perangkat ini', async () => {
    renderApp('#/pengaturan?tab=data');
    const panel = (await screen.findByRole('heading', { name: /Arsip bersama \(database\)/i })).closest('section')!;
    expect(
      within(panel).getAllByRole('status').map((el) => el.textContent).join(' '),
    ).toMatch(/data hanya tersimpan di perangkat ini/i);
    expect(
      within(panel).getByRole('button', { name: /Muat dari penyimpanan/i }),
    ).toBeDisabled();
  });

  it('menyimpan konfigurasi Drive dari tautan berkas', async () => {
    const user = userEvent.setup();
    renderApp('#/pengaturan?tab=data');
    const panel = (await screen.findByRole('heading', { name: /Arsip bersama \(database\)/i })).closest('section')!;

    await user.selectOptions(within(panel).getByLabelText(/Jenis penyimpanan bersama/i), 'drive');
    await user.type(
      within(panel).getByLabelText(/Lokasi penyimpanan bersama/i),
      'https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUv/view',
    );
    await user.type(within(panel).getByLabelText(/Token Google Drive/i), 'ya29.token');
    await user.click(within(panel).getByRole('button', { name: /Simpan pengaturan/i }));

    const saved = JSON.parse(localStorage.getItem('adm-pkks:sync.settings') ?? '{}');
    expect(saved).toMatchObject({ provider: 'drive', location: '1AbCdEfGhIjKlMnOpQrStUv' });
    expect(JSON.parse(localStorage.getItem('adm-pkks:sync.token') ?? '""')).toBe('ya29.token');
    saveSyncToken('');
  });
});

describe('Sekali klik Google Drive', () => {
  it('menghubungkan akun, membuat berkas arsip, lalu menyimpan arsip', async () => {
    const user = userEvent.setup();
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        calls.push({ url, init });
        if (url.includes('/permissions')) return new Response('{}', { status: 200 });
        if (init?.method === 'POST') return new Response(JSON.stringify({ id: 'drive-arsip-1' }), { status: 200 });
        if (init?.method === 'PATCH') return new Response('{}', { status: 200 });
        if (url.includes('q=')) return new Response(JSON.stringify({ files: [] }), { status: 200 });
        return new Response('{}', { status: 404 });
      }),
    );
    // Google Identity Services stub returning a write token.
    (window as unknown as { google: unknown }).google = {
      accounts: {
        oauth2: {
          initTokenClient: (cfg: { callback: (r: unknown) => void }) => ({
            requestAccessToken: () => cfg.callback({ access_token: 'ya29.write', expires_in: 3600 }),
          }),
          revoke: () => undefined,
        },
      },
    };

    const withClient = {
      ...defaultState(),
      drive: { ...defaultState().drive, clientId: 'client-123.apps.googleusercontent.com', apiKey: 'AIzaTestKey' },
      onboarded: true,
    };
    window.location.hash = '#/pengaturan?tab=data';
    render(
      <StoreProvider initial={withClient}>
        <ToastProvider>
          <App />
        </ToastProvider>
      </StoreProvider>,
    );

    const panel = (await screen.findByRole('heading', { name: /Arsip bersama \(database\)/i })).closest('section')!;
    await user.selectOptions(within(panel).getByLabelText(/Jenis penyimpanan bersama/i), 'drive');
    await user.click(within(panel).getByRole('button', { name: /Hubungkan & buat berkas arsip/i }));

    await waitFor(() => expect(calls.some((c) => c.init?.method === 'PATCH'), JSON.stringify(calls.map((c) => [c.url, c.init?.method]))).toBe(true), { timeout: 4000 });
    const saved = JSON.parse(localStorage.getItem('adm-pkks:sync.settings') ?? '{}');
    expect(saved).toMatchObject({ provider: 'drive', location: 'drive-arsip-1' });
    expect(calls.some((c) => c.url.includes('upload/drive/v3/files/drive-arsip-1'))).toBe(true);
    delete (window as unknown as { google?: unknown }).google;
  });

  it('menampilkan contoh kode server untuk opsi database', async () => {
    const user = userEvent.setup();
    window.location.hash = '#/pengaturan?tab=data';
    render(
      <StoreProvider initial={{ ...defaultState(), onboarded: true }}>
        <ToastProvider>
          <App />
        </ToastProvider>
      </StoreProvider>,
    );
    const panel = (await screen.findByRole('heading', { name: /Arsip bersama \(database\)/i })).closest('section')!;
    await user.selectOptions(within(panel).getByLabelText(/Jenis penyimpanan bersama/i), 'generic');
    const code = within(panel).getByLabelText(/Contoh kode penyimpanan/i);
    expect(code.textContent).toContain('Cloudflare Worker');
    await user.click(within(panel).getByRole('tab', { name: /PHP hosting sekolah/i }));
    expect(code.textContent).toContain('<?php');
  });
});

describe('Dua penyimpanan aktif sekaligus', () => {
  it('menyimpan Drive + database dan menulis ke keduanya', async () => {
    const user = userEvent.setup();
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        calls.push({ url, init });
        if (init?.method === 'PATCH' || init?.method === 'PUT') return new Response('{}', { status: 200 });
        return new Response('{}', { status: 404 });
      }),
    );

    window.location.hash = '#/pengaturan?tab=data';
    render(
      <StoreProvider initial={{ ...defaultState(), onboarded: true }}>
        <ToastProvider>
          <App />
        </ToastProvider>
      </StoreProvider>,
    );

    const panel = (await screen.findByRole('heading', { name: /Arsip bersama \(database\)/i })).closest('section')!;

    // Primary: Drive file.
    await user.selectOptions(within(panel).getByLabelText(/Jenis penyimpanan bersama/i), 'drive');
    await user.type(within(panel).getByLabelText(/Lokasi penyimpanan bersama/i), 'drive-file-1');
    await user.type(within(panel).getByLabelText(/Token Google Drive/i), 'ya29.token');

    // Secondary: school database.
    await user.click(within(panel).getByLabelText(/Aktifkan penyimpanan kedua/i));
    await user.type(within(panel).getByLabelText(/Lokasi penyimpanan kedua/i), 'https://arsip.sekolah.sch.id/api');
    await user.type(within(panel).getByLabelText(/Kunci arsip kedua/i), 'smpn2');

    await user.click(within(panel).getByRole('button', { name: /Simpan pengaturan/i }));

    const saved = JSON.parse(localStorage.getItem('adm-pkks:sync.settings') ?? '{}');
    expect(saved).toMatchObject({
      provider: 'drive',
      location: 'drive-file-1',
      mirror: { provider: 'generic', location: 'https://arsip.sekolah.sch.id/api', key: 'smpn2' },
    });

    // The status line and the list both show the two stores.
    await waitFor(() =>
      expect(within(panel).getAllByRole('status').map((el) => el.textContent).join(' ')).toMatch(/2 salinan/i),
    );
    expect(within(panel).getByLabelText(/Penyimpanan aktif/i).textContent).toMatch(/Google Drive/);
    expect(within(panel).getByLabelText(/Penyimpanan aktif/i).textContent).toMatch(/Database/);

    await user.click(within(panel).getByRole('button', { name: /Simpan ke penyimpanan/i }));
    await waitFor(() => expect(calls.some((c) => c.init?.method === 'PUT')).toBe(true));
    expect(calls.some((c) => c.init?.method === 'PATCH'), JSON.stringify(calls.map((c) => [c.url, c.init?.method]))).toBe(true);
  });

  it('menolak penyimpanan kedua yang alamatnya tidak valid', async () => {
    const user = userEvent.setup();
    window.location.hash = '#/pengaturan?tab=data';
    render(
      <StoreProvider initial={{ ...defaultState(), onboarded: true }}>
        <ToastProvider>
          <App />
        </ToastProvider>
      </StoreProvider>,
    );
    const panel = (await screen.findByRole('heading', { name: /Arsip bersama \(database\)/i })).closest('section')!;
    await user.selectOptions(within(panel).getByLabelText(/Jenis penyimpanan bersama/i), 'drive');
    await user.type(within(panel).getByLabelText(/Lokasi penyimpanan bersama/i), 'drive-file-1');
    await user.click(within(panel).getByLabelText(/Aktifkan penyimpanan kedua/i));
    await user.type(within(panel).getByLabelText(/Lokasi penyimpanan kedua/i), 'bukan-url');
    await user.click(within(panel).getByRole('button', { name: /Simpan pengaturan/i }));

    expect(localStorage.getItem('adm-pkks:sync.settings')).toBeNull();
    expect(await screen.findByText(/Alamat penyimpanan kedua belum valid/i)).toBeInTheDocument();
  });
});

describe('ID berkas arsip untuk perangkat lain', () => {
  it('menampilkan tombol salin ID berkas setelah Drive tersambung', async () => {
    const user = userEvent.setup();
    saveCloudConfig({ provider: 'drive', location: 'ARCHIVE_FILE_ID_123' });
    const writeText = vi.fn(async () => {});
    // `useCopy` memakai jalur clipboard hanya pada secure context (jsdom: http).
    Object.defineProperty(window, 'isSecureContext', { configurable: true, value: true });
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });

    renderApp('#/pengaturan?tab=data');
    const copyBtn = await screen.findByRole('button', { name: /Salin ID berkas arsip/i });
    await user.click(copyBtn);
    expect(writeText).toHaveBeenCalledWith('ARCHIVE_FILE_ID_123');
    expect(await screen.findByText(/ID berkas arsip disalin/i)).toBeInTheDocument();
  });
});
