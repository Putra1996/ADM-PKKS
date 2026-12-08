import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, act, within, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from '../src/App';
import { StoreProvider } from '../src/state/store';
import { ToastProvider } from '../src/components/ui/Toast';
import { defaultState } from '../src/state/seed';
import { saveCloudConfig, saveSyncToken } from '../src/lib/cloud';
import { resetCloudSync } from '../src/state/useCloudSync';

vi.mock('../src/components/PdfBook', () => ({ PdfBook: () => <div data-testid="pdf-stub" /> }));

const SCHOOL_STATE = {
  ...defaultState(),
  profile: { ...defaultState().profile, schoolName: 'SMP Negeri 2 Cilacap', tahunAjaran: '2025/2026' },
  docs: defaultState().docs.map((d, i) =>
    i === 0 ? { ...d, id: 'skp-sekolah', title: 'SKP Kepala Sekolah 2026' } : d,
  ),
  onboarded: true,
};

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
  window.location.hash = '#/';
});

afterEach(() => {
  vi.unstubAllGlobals();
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
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ state: SCHOOL_STATE }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    localStorage.setItem('adm-pkks:state', JSON.stringify({ ...defaultState(), onboarded: true }));
    saveCloudConfig({ provider: 'generic', location: 'https://arsip.sekolah.sch.id/api' });

    renderApp('#/arsip');
    await act(async () => {
      await new Promise((r) => setTimeout(r, 300));
    });
    expect(fetchMock).not.toHaveBeenCalled();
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
    expect(within(panel).getByRole('status').textContent).toMatch(/Google|Database|perangkat ini/);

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
    expect(within(panel).getByRole('status').textContent).toMatch(/data hanya tersimpan di perangkat ini/i);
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
