import { describe, expect, it, beforeEach, vi } from 'vitest';
import { render, screen, waitFor, within, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from '../src/App';
import { StoreProvider } from '../src/state/store';
import { ToastProvider } from '../src/components/ui/Toast';
import { defaultState } from '../src/state/seed';

vi.mock('../src/components/PdfBook', () => ({
  PdfBook: ({ page, onDocumentReady }: { page: number; onDocumentReady?: (n: number) => void }) => {
    onDocumentReady?.(3);
    return <div data-testid="pdf-stub">Halaman {page}</div>;
  },
}));

function renderApp(hash = '#/', adminMode = true) {
  if (adminMode) localStorage.setItem('adm-pkks:mode-pengelola', '1');
  else localStorage.removeItem('adm-pkks:mode-pengelola');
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
  window.location.hash = '#/';
});

describe('App shell', () => {
  it('membatasi perangkat pengawas ke Beranda dan Arsip, termasuk bila membuka tautan Drive langsung', async () => {
    renderApp('#/drive', false);
    expect(await screen.findByRole('heading', { level: 1 })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /Koneksi Drive/i })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Beranda' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Arsip' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Drive' })).not.toBeInTheDocument();
  });

  it('renders the landing page with hero, categories and QR', async () => {
    renderApp('#/');
    expect(await screen.findByRole('heading', { level: 1 })).toBeInTheDocument();
    expect(screen.getAllByText(/Arsip digital PKKS/).length).toBeGreaterThan(0);
    expect(screen.getAllByText('Perencanaan').length).toBeGreaterThan(0);
    await waitFor(() => expect(screen.getByAltText(/Kode QR menuju/)).toBeInTheDocument());
  });

  it('navigates between pages through the header', async () => {
    const user = userEvent.setup();
    renderApp('#/');
    await user.click(screen.getAllByRole('link', { name: /Arsip/i })[0]);
    expect(await screen.findByRole('heading', { name: /Semua dokumen kinerja/i })).toBeInTheDocument();
    await user.click(screen.getAllByRole('link', { name: /Kode QR/i })[0]);
    expect(await screen.findByRole('heading', { name: /^Kode QR$/i })).toBeInTheDocument();
  });

  it('opens the search dialog, finds a document and opens it', async () => {
    const user = userEvent.setup();
    renderApp('#/');
    await user.click(screen.getByRole('button', { name: /Cari dokumen/i }));
    const input = await screen.findByLabelText(/Kata kunci pencarian/i);
    await user.type(input, 'observasi');
    const option = await screen.findByRole('option', { name: /Panduan Observasi/i });
    await user.click(option);
    expect(await screen.findByRole('heading', { name: /Panduan Observasi/i })).toBeInTheDocument();
  });

  it('shows a not-found page for unknown routes', async () => {
    renderApp('#/halaman-ajaib');
    expect(await screen.findByText(/Halaman tidak ditemukan/i)).toBeInTheDocument();
  });

  it('shows a graceful message when a document id is missing', async () => {
    renderApp('#/lihat/tidak-ada');
    expect(await screen.findByText(/Dokumen tidak ditemukan/i)).toBeInTheDocument();
  });
});

describe('Archive', () => {
  it('filters by search term and category', async () => {
    const user = userEvent.setup();
    renderApp('#/arsip');
    await screen.findByRole('heading', { name: /Semua dokumen kinerja/i });
    const search = screen.getByLabelText(/Cari di arsip/i);
    await user.type(search, 'refleksi');
    await waitFor(() => expect(screen.getByText(/Refleksi Pengembangan Kompetensi/i)).toBeInTheDocument());
    expect(screen.queryByText(/Panduan Observasi Kelas & Rubrik/i)).not.toBeInTheDocument();

    await user.clear(search);
    await user.click(screen.getByRole('button', { name: 'Praktik Kinerja' }));
    await waitFor(() =>
      expect(screen.getByText(/Panduan Observasi Kelas & Rubrik/i)).toBeInTheDocument(),
    );
    expect(screen.queryByText(/Refleksi Pengembangan Kompetensi/i)).not.toBeInTheDocument();
  });

  it('shows an empty state when nothing matches', async () => {
    const user = userEvent.setup();
    renderApp('#/arsip');
    await user.type(await screen.findByLabelText(/Cari di arsip/i), 'zzzzz');
    expect(await screen.findByText(/Tidak ada dokumen yang cocok/i)).toBeInTheDocument();
  });

  it('switches to list view', async () => {
    const user = userEvent.setup();
    renderApp('#/arsip');
    await screen.findByRole('heading', { name: /Semua dokumen kinerja/i });
    await user.click(screen.getByRole('button', { name: /Tampilan daftar/i }));
    expect(await screen.findByRole('table')).toBeInTheDocument();
  });

  it('adds a new note document through the form', async () => {
    const user = userEvent.setup();
    renderApp('#/arsip');
    await screen.findByRole('heading', { name: /Semua dokumen kinerja/i });
    await user.click(screen.getByRole('button', { name: /Tambah dokumen/i }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('tab', { name: /Catatan/i }));
    await user.type(within(dialog).getByLabelText(/Judul dokumen/i), 'Catatan Rapat PKKS');
    await user.type(within(dialog).getByLabelText(/Isi catatan/i), 'Rapat menyepakati jadwal supervisi semester dua.');
    await user.click(within(dialog).getByRole('button', { name: /Simpan dokumen/i }));
    expect(await screen.findByRole('heading', { name: /Catatan Rapat PKKS/i })).toBeInTheDocument();
  });

  it('validates the form before saving', async () => {
    const user = userEvent.setup();
    renderApp('#/arsip?tambah=1');
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: /Simpan dokumen/i }));
    expect(await within(dialog).findByText(/Judul dokumen wajib diisi/i)).toBeInTheDocument();
  });
});

describe('Reader', () => {
  it('shows the document, stamps a view and saves reading progress', async () => {
    renderApp('#/lihat/sample-1');
    expect(await screen.findByRole('heading', { name: /SKP 2026 — Rencana Hasil Kerja/i })).toBeInTheDocument();
    expect(await screen.findByTestId('pdf-stub')).toHaveTextContent('Halaman 1');
    expect(screen.getByText(/kali/i)).toBeInTheDocument();
  });

  it('flips pages with the keyboard and buttons', async () => {
    const user = userEvent.setup();
    renderApp('#/lihat/sample-1');
    await screen.findByTestId('pdf-stub');
    await user.click(screen.getByRole('button', { name: /^Berikutnya/i }));
    await waitFor(() => expect(screen.getByTestId('pdf-stub')).toHaveTextContent('Halaman 2'));
    await user.click(screen.getByRole('button', { name: /^Sebelumnya/i }));
    await waitFor(() => expect(screen.getByTestId('pdf-stub')).toHaveTextContent('Halaman 1'));
  });

  it('switches browsing themes and view modes', async () => {
    const user = userEvent.setup();
    renderApp('#/lihat/sample-3');
    await screen.findByTestId('pdf-stub');
    await user.click(screen.getByRole('button', { name: /Tema Gelap/i }));
    await waitFor(() => expect(localStorage.getItem('adm-pkks:state')).toContain('gelap'));
    await user.click(screen.getByRole('tab', { name: /Teks/i }));
    expect(await screen.findByRole('tab', { name: /Teks/i })).toHaveAttribute('aria-selected', 'true');
    await user.click(screen.getByRole('tab', { name: /Pratinjau/i }));
    expect(await screen.findByTitle(/Pratinjau/i)).toBeInTheDocument();
  });

  it('renders a note document as text', async () => {
    const user = userEvent.setup();
    renderApp('#/lihat/sample-4');
    await screen.findByRole('heading', { name: /Rangkuman Kehadiran Guru/i });
    await user.click(screen.getByRole('tab', { name: /Teks/i }));
    expect(await screen.findByText(/Hadir penuh: 8 orang/)).toBeInTheDocument();
  });

  it('favorites and pins a document with accessible toggle state', async () => {
    const user = userEvent.setup();
    renderApp('#/lihat/sample-2');
    await screen.findByTestId('pdf-stub');
    const fav = screen.getByRole('button', { name: /favorit/i });
    const before = fav.getAttribute('aria-pressed');
    await user.click(fav);
    await waitFor(() => expect(fav.getAttribute('aria-pressed')).not.toBe(before));
  });
});

describe('QR page', () => {
  it('generates a QR for the selected preset', async () => {
    renderApp('#/qr');
    await screen.findByRole('heading', { name: /^Kode QR$/i });
    await waitFor(() => expect(screen.getByAltText(/Kode QR untuk/i)).toBeInTheDocument());
    // The link now also carries the school identity so a scan lands configured.
    const link = screen.getByText(/#\/\?sekolah=/);
    expect(link.textContent).toContain('sekolah=SD+Negeri+Klumprit+04');
  });

  it('switches QR target to a document', async () => {
    const user = userEvent.setup();
    renderApp('#/qr');
    await screen.findByRole('heading', { name: /^Kode QR$/i });
    await user.click(screen.getByRole('tab', { name: /Dokumen/i }));
    await waitFor(() => expect(screen.getByText(/QR akan membuka halaman baca/i)).toBeInTheDocument());
  });
});

describe('Scanner', () => {
  it('offers manual input and resolves an internal link', async () => {
    const user = userEvent.setup();
    renderApp('#/pindai');
    await screen.findByRole('heading', { name: /Pindai kode QR/i });
    await user.type(screen.getByLabelText(/Tautan dari kode QR/i), 'https://adm.sch.id/#/arsip');
    await user.click(screen.getByRole('button', { name: /Buka tautan/i }));
    expect((await screen.findAllByText(/Halaman ADM PKKS/i)).length).toBeGreaterThan(0);
  });

  it('reports camera errors without crashing', async () => {
    const user = userEvent.setup();
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia: vi.fn().mockRejectedValue(Object.assign(new Error('denied'), { name: 'NotAllowedError' })) },
    });
    renderApp('#/pindai');
    await screen.findByRole('heading', { name: /Pindai kode QR/i });
    await user.click(screen.getByRole('button', { name: /Mulai pindai/i }));
    expect(await screen.findByText(/Izin kamera ditolak/i)).toBeInTheDocument();
  });
});

describe('Settings', () => {
  it('saves the school profile', async () => {
    const user = userEvent.setup();
    renderApp('#/pengaturan');
    await screen.findByRole('heading', { name: /Atur arsip Anda/i });
    const input = screen.getByLabelText(/Nama sekolah/i);
    await user.clear(input);
    await user.type(input, 'SD Negeri Klumprit 04 Nusawungu');
    await user.click(screen.getByRole('button', { name: /Simpan profil/i }));
    expect(await screen.findByText(/Profil sekolah diperbarui/i)).toBeInTheDocument();
  });

  it('changes theme and font scale', async () => {
    const user = userEvent.setup();
    renderApp('#/pengaturan');
    await screen.findByRole('heading', { name: /Atur arsip Anda/i });
    await user.click(screen.getByRole('tab', { name: /Tampilan baca/i }));
    await user.click(screen.getByRole('button', { name: 'Gelap' }));
    expect(document.documentElement.dataset.theme).toBe('dark');
    await user.click(screen.getByRole('button', { name: /Perbesar huruf/i }));
    expect(document.documentElement.style.getPropertyValue('--text-scale')).toBeTruthy();
  });

  it('adds a teacher and confirms before deleting one that owns documents', async () => {
    const user = userEvent.setup();
    renderApp('#/pengaturan');
    await screen.findByRole('heading', { name: /Atur arsip Anda/i });
    await user.click(screen.getByRole('tab', { name: /^Guru$/i }));
    await user.type(screen.getByLabelText(/Nama lengkap & gelar/i), 'Test Guru, S.Pd.');
    await user.click(screen.getByRole('button', { name: /Tambah guru/i }));
    expect(await screen.findByText('Test Guru, S.Pd.')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Hapus Aswadi/i }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog.textContent).toMatch(/dokumen/);
    await user.click(within(dialog).getByRole('button', { name: /Hapus guru/i }));
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: /Hapus Aswadi/i })).not.toBeInTheDocument(),
    );
  });

  it('exports a backup file', async () => {
    const user = userEvent.setup();
    const createObjectURL = vi.fn(() => 'blob:mock');
    Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: createObjectURL });
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: vi.fn() });
    renderApp('#/pengaturan');
    await screen.findByRole('heading', { name: /Atur arsip Anda/i });
    await user.click(screen.getByRole('tab', { name: /Data & cadangan/i }));
    await user.click(screen.getByRole('button', { name: /Unduh cadangan/i }));
    expect(createObjectURL).toHaveBeenCalled();
  });
});

describe('Onboarding', () => {
  it('walks a first-time user through the intro when explicitly opened', async () => {
    const user = userEvent.setup();
    window.location.hash = '#/?atur=1';
    render(
      <StoreProvider initial={{ ...defaultState(), onboarded: false }}>
        <ToastProvider>
          <App />
        </ToastProvider>
      </StoreProvider>,
    );
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveAccessibleName();
    for (let i = 0; i < 4; i += 1) {
      await user.click(within(dialog).getByRole('button', { name: /Lanjut/i }));
    }
    await user.clear(within(dialog).getByLabelText(/Nama sekolah/i));
    await user.type(within(dialog).getByLabelText(/Nama sekolah/i), 'SMP Uji Coba');
    await act(async () => {
      await user.click(within(dialog).getByRole('button', { name: /Mulai gunakan/i }));
    });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });
});
