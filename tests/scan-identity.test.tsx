import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, act, within, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from '../src/App';
import { StoreProvider } from '../src/state/store';
import { ToastProvider } from '../src/components/ui/Toast';
import { defaultState, loadState } from '../src/state/seed';
import { identityOf, withIdentity, identityFromQuery, applyIdentity } from '../src/state/identity';
import { resolveScannedCode } from '../src/lib/qr';

vi.mock('../src/components/PdfBook', () => ({
  PdfBook: ({ page }: { page: number }) => <div data-testid="pdf-stub">Halaman {page}</div>,
}));

const SCHOOL = 'SD Negeri Klumprit 04';
const KEPSEK = 'Aswadi';
const TAHUN = '2026/2027';

function blank() {
  // A brand-new device: default profile with no school name at all.
  const base = defaultState();
  return {
    ...base,
    profile: { ...base.profile, schoolName: '', kepalaSekolah: '', tahunAjaran: '', kota: '', npsn: '', pengawas: '' },
    onboarded: false,
  };
}

function mount(hash: string, initial = defaultState()) {
  localStorage.setItem('adm-pkks:mode-pengelola', '1');
  window.location.hash = hash;
  return render(
    <StoreProvider initial={initial}>
      <ToastProvider>
        <App />
      </ToastProvider>
    </StoreProvider>,
  );
}

async function settle(ms = 420) {
  await act(async () => {
    await new Promise((r) => setTimeout(r, ms));
  });
}

beforeEach(() => {
  localStorage.clear();
  window.location.hash = '';
});

afterEach(() => {
  window.location.hash = '';
});

describe('Identitas lewat kode QR', () => {
  it('menempelkan identitas sekolah ke tautan yang dipakai QR', () => {
    const identity = identityOf(defaultState().profile);
    const link = withIdentity('#/arsip', identity);
    expect(link).toContain('#/arsip?sekolah=');
    expect(new URLSearchParams(link.split('?')[1]).get('sekolah')).toBe(SCHOOL);
    // Existing query params survive and are not duplicated.
    expect(withIdentity(link, identity)).toBe(link);
    expect(withIdentity('#/arsip?kategori=Praktik%20Kinerja', identity)).toContain('kategori=Praktik');
  });

  it('membaca identitas dari tautan hasil pindai', () => {
    const parsed = identityFromQuery({ sekolah: SCHOOL, kepsek: KEPSEK, tahun: TAHUN });
    expect(parsed).toEqual({ schoolName: SCHOOL, kepalaSekolah: KEPSEK, tahunAjaran: TAHUN });
    const next = applyIdentity(blank(), parsed);
    expect(next.profile.schoolName).toBe(SCHOOL);
    expect(next.onboarded).toBe(true);
  });

  it('kode QR dokumen membawa identitas dan tetap dikenali sebagai tautan internal', () => {
    const identity = identityOf(defaultState().profile);
    const link = withIdentity('#/lihat/sample-1', identity);
    const resolved = resolveScannedCode(link);
    expect(resolved.type).toBe('internal');
    if (resolved.type === 'internal') {
      expect(resolved.hash).toContain('/lihat/sample-1');
      expect(resolved.hash).toContain('sekolah=');
    }
  });

  it('membuka tautan QR di perangkat baru langsung menuju arsip, bukan formulir nama sekolah', async () => {
    const identity = identityOf(defaultState().profile);
    mount(withIdentity('#/arsip', identity), blank());

    expect(await screen.findByRole('heading', { name: /Semua dokumen kinerja/i })).toBeInTheDocument();
    // No blocking "atur nama sekolah" dialog.
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    // The identity reached the store, not just the URL.
    await waitFor(() =>
      expect(
        JSON.parse(localStorage.getItem('adm-pkks:state') ?? '{}').profile?.schoolName,
      ).toBe(SCHOOL),
    );
    await settle();
    const saved = JSON.parse(localStorage.getItem('adm-pkks:state') ?? '{}');
    expect(saved.profile.schoolName).toBe(SCHOOL);
    expect(saved.onboarded).toBe(true);
  });

  it('pengaturan awal tidak lagi menghadang kunjungan pertama', async () => {
    mount('#/', blank());
    expect(await screen.findByRole('heading', { name: /Semua dokumen/i })).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    // Only a dismissible nudge is shown.
    const card = await screen.findByRole('region', { name: /Penyiapan cepat/i });
    expect(within(card).getByRole('button', { name: /Nanti saja/i })).toBeInTheDocument();
    await userEvent.click(within(card).getByRole('button', { name: /Nanti saja/i }));
    await waitFor(() => expect(screen.queryByRole('region', { name: /Penyiapan cepat/i })).not.toBeInTheDocument());
  });

  it('halaman pengaturan bisa dibuka langsung dari tautan identitas', async () => {
    const identity = identityOf(defaultState().profile);
    mount(withIdentity('#/pengaturan?tab=profil', identity), blank());
    expect(await screen.findByRole('heading', { name: /Atur arsip Anda/i })).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

describe('loadState', () => {
  it('memakai identitas yang dititipkan tautan pada perangkat kosong', () => {
    const state = loadState({ schoolName: 'SMA Uji', tahunAjaran: '2026/2027' });
    expect(state.profile.schoolName).toBe('SMA Uji');
    expect(state.profile.tahunAjaran).toBe('2026/2027');
    expect(state.onboarded).toBe(true);
    // Everything else keeps working (sample archive is still there).
    expect(state.docs.length).toBeGreaterThan(0);
  });
});

describe('Pindai → Buka sekarang', () => {
  it('menerapkan identitas dari kode lalu membuka halaman tujuannya', async () => {
    const user = userEvent.setup();
    const identity = identityOf(defaultState().profile);
    mount('#/pindai', blank());

    const input = await screen.findByLabelText(/Tautan dari kode QR/i);
    await user.type(input, withIdentity('#/arsip', identity));
    await user.click(screen.getByRole('button', { name: /Buka tautan/i }));

    const card = (await screen.findAllByRole('status')).find((el) => el.classList.contains('scan-result'))!;
    expect(card).toBeTruthy();
    expect(within(card).getByText(/Identitas sekolah pada kode ini ikut diterapkan/i)).toBeInTheDocument();

    await user.click(within(card).getByRole('button', { name: /Buka sekarang/i }));
    expect(await screen.findByRole('heading', { name: /Semua dokumen kinerja/i })).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await waitFor(() =>
      expect(JSON.parse(localStorage.getItem('adm-pkks:state') ?? '{}').profile?.schoolName).toBe(SCHOOL),
    );
  });
});
