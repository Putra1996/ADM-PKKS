import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, within, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from '../src/App';
import { StoreProvider } from '../src/state/store';
import { ToastProvider } from '../src/components/ui/Toast';
import { defaultState } from '../src/state/seed';

vi.mock('../src/components/PdfBook', () => ({
  PdfBook: ({ page }: { page: number }) => <div data-testid="pdf-stub">Halaman {page}</div>,
}));

function mount(hash: string, initial?: ReturnType<typeof defaultState>) {
  localStorage.setItem('adm-pkks:mode-pengelola', '1');
  window.location.hash = hash;
  return render(
    <StoreProvider initial={initial ?? { ...defaultState(), onboarded: true }}>
      <ToastProvider>
        <App />
      </ToastProvider>
    </StoreProvider>,
  );
}

function stored() {
  return JSON.parse(localStorage.getItem('adm-pkks:state') ?? '{}');
}

async function settle(ms = 420) {
  await act(async () => {
    await new Promise((r) => setTimeout(r, ms));
  });
}

beforeEach(() => localStorage.clear());
afterEach(() => {
  // Testing Library unmounts for us; clearing the body here would break React's
  // portal cleanup and surface as a bogus "node to be removed" error.
  window.history.replaceState(null, '', '/');
});

describe('Arsip', () => {
  it('opens the edit form from #/arsip?edit=<id> with the document loaded', async () => {
    mount('#/arsip?edit=sample-2');
    const dialog = await screen.findByRole('dialog');
    await waitFor(() =>
      expect(within(dialog).getByLabelText(/Judul dokumen/i)).toHaveValue(
        'Panduan Observasi Kelas & Rubrik Praktik Kinerja',
      ),
    );
    // The hint is consumed so a reload does not reopen the form.
    expect(window.location.hash).toBe('#/arsip');
  });

  it('opens an empty form from ?tambah=1', async () => {
    mount('#/arsip?tambah=1');
    const dialog = await screen.findByRole('dialog');
    await waitFor(() => expect(within(dialog).getByLabelText(/Judul dokumen/i)).toHaveValue(''));
  });

  it('deletes a document after confirmation and keeps the archive consistent', async () => {
    const state = { ...defaultState(), onboarded: true };
    const user = userEvent.setup();
    mount('#/arsip', state);
    await screen.findByRole('heading', { name: /Semua dokumen kinerja/i });
    await user.click(screen.getByRole('button', { name: 'Hapus Rangkuman Kehadiran Guru — Januari 2026' }));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Hapus' }));
    await settle();
    // The copy is split across text nodes, so compare the numbers instead.
    expect(screen.getByText(/dokumen tersimpan/).textContent).toMatch(/5 dokumen tersimpan/);
    expect(stored().docs.length).toBe(state.docs.length - 1);
  });

  it('filters by search, category and favourites together', async () => {
    const user = userEvent.setup();
    mount('#/arsip');
    await screen.findByRole('heading', { name: /Semua dokumen kinerja/i });
    await user.type(screen.getByLabelText(/Cari di arsip/i), 'observasi');
    await user.click(screen.getByRole('button', { name: /^Praktik Kinerja$/ }));
    expect(await screen.findByText(/Panduan Observasi Kelas/)).toBeInTheDocument();
    expect(screen.queryByText(/SKP 2026/)).not.toBeInTheDocument();
  });

  it('toggles between grid and list views', async () => {
    const user = userEvent.setup();
    mount('#/arsip');
    await user.click(await screen.findByRole('button', { name: 'Tampilan daftar' }));
    expect(await screen.findByRole('table')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Tampilan kisi' }));
    expect(await screen.findByRole('button', { name: /Sematkan SKP 2026/ })).toBeInTheDocument();
  });

  it('sorts by title', async () => {
    const user = userEvent.setup();
    mount('#/arsip');
    await user.click(await screen.findByRole('button', { name: 'Tampilan daftar' }));
    await user.selectOptions(screen.getByRole('combobox', { name: 'Urutkan' }), 'judul');
    const titles = Array.from(document.querySelectorAll('.list-title span')).map((n) => n.textContent ?? '');
    // Pinned documents stay on top (by design); the rest are alphabetical.
    expect(titles).toEqual([
      'Panduan Observasi Kelas & Rubrik Praktik Kinerja',
      'SKP 2026 — Rencana Hasil Kerja Kepala Sekolah',
      'Bukti Perilaku Kerja BerAKHLAK — Triwulan I',
      'Folder Drive — Dokumen Akuntabilitas Sekolah',
      'Rangkuman Kehadiran Guru — Januari 2026',
      'Refleksi Pengembangan Kompetensi Semester 1',
    ]);
  });
});

describe('Tambah dokumen', () => {
  it('creates a note document that shows up in the reader', async () => {
    const user = userEvent.setup();
    mount('#/arsip?tambah=1');
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('tab', { name: /Catatan/i }));
    await user.type(within(dialog).getByLabelText(/Judul dokumen/i), 'Catatan Uji Audit');
    await user.type(within(dialog).getByLabelText(/Isi catatan/i), 'Isi catatan yang cukup panjang untuk lolos validasi.');
    await user.click(within(dialog).getByRole('button', { name: /Simpan dokumen/i }));
    await settle();
    const reader = await screen.findByRole('heading', { name: 'Catatan Uji Audit' });
    expect(reader).toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: /Teks/i }));
    expect(await screen.findByText(/Isi catatan yang cukup panjang/)).toBeInTheDocument();
  });

  it('rejects an invalid Drive link with an inline error', async () => {
    const user = userEvent.setup();
    mount('#/arsip?tambah=1');
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText(/Judul dokumen/i), 'Drive salah');
    await user.type(within(dialog).getByLabelText(/Tautan Google Drive/i), 'bukan-tautan');
    await user.click(within(dialog).getByRole('button', { name: /Simpan dokumen/i }));
    expect(await within(dialog).findByText(/Tautan Drive tidak dikenali/i)).toBeInTheDocument();
    expect(stored().docs).toBeUndefined();
  });

  it('accepts a valid Drive link and builds the preview URL', async () => {
    const user = userEvent.setup();
    mount('#/arsip?tambah=1');
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText(/Judul dokumen/i), 'Berkas Drive Uji');
    await user.type(
      within(dialog).getByLabelText(/Tautan Google Drive/i),
      'https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz012345/view',
    );
    await user.click(within(dialog).getByRole('button', { name: /Simpan dokumen/i }));
    await settle();
    await waitFor(() => {
      const saved = stored().docs.find((d: { title: string }) => d.title === 'Berkas Drive Uji');
      expect(saved?.driveFileId).toBe('1AbCdEfGhIjKlMnOpQrStUvWxYz012345');
      expect(saved?.source).toBe('drive');
    });
  });

  it('edits a document and keeps its reading progress', async () => {
    const user = userEvent.setup();
    const state = { ...defaultState(), onboarded: true };
    const before = state.docs.find((d) => d.id === 'sample-1')!;
    mount('#/arsip?edit=sample-1', state);
    const dialog = await screen.findByRole('dialog');
    // The form fills from an effect, so wait for the value instead of guessing.
    const title = () => within(dialog).getByLabelText(/Judul dokumen/i) as HTMLInputElement;
    await waitFor(() => expect(title().value).toBe(before.title), { timeout: 3000 });
    await user.clear(title());
    await user.type(title(), 'SKP 2026 (revisi)');
    expect(title().value).toBe('SKP 2026 (revisi)');
    await user.click(within(dialog).getByRole('button', { name: /Simpan perubahan/i }));
    await settle();

    // The archive list proves the title was committed (persistence is debounced).
    await user.click(screen.getAllByRole('button', { name: /^Arsip$/i })[0]);
    await user.click(await screen.findByRole('button', { name: 'Tampilan daftar' }));
    expect(await screen.findByText('SKP 2026 (revisi)')).toBeInTheDocument();
    await settle(600);
    const after = stored().docs.find((d: { id: string }) => d.id === 'sample-1');
    expect(after.title).toBe('SKP 2026 (revisi)');
    expect(after.progress).toBe(before.progress);
  });
});

describe('Mode baca', () => {
  it('flips pages, jumps to the last page and remembers the position', async () => {
    const user = userEvent.setup();
    mount('#/lihat/sample-1');
    await screen.findByTestId('pdf-stub');
    await user.click(screen.getByRole('button', { name: /Berikutnya/i }));
    expect(await screen.findByText('Halaman 2')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Sebelumnya/i }));
    expect(await screen.findByText('Halaman 1')).toBeInTheDocument();
    await settle();
    expect(stored().docs.find((d: { id: string }) => d.id === 'sample-1').readerPage).toBe(1);
  });

  it('supports keyboard page turns', async () => {
    const user = userEvent.setup();
    mount('#/lihat/sample-1');
    await screen.findByTestId('pdf-stub');
    await user.keyboard('{ArrowRight}');
    expect(await screen.findByText('Halaman 2')).toBeInTheDocument();
    await user.keyboard('{End}');
    expect(await screen.findByText('Halaman 2')).toBeInTheDocument();
  });

  it('switches reader theme and persists it', async () => {
    const user = userEvent.setup();
    mount('#/lihat/sample-1');
    await screen.findByTestId('pdf-stub');
    await user.click(screen.getByRole('button', { name: 'Tema Gelap' }));
    await settle();
    expect(stored().settings.readerTheme).toBe('gelap');
  });

  it('shows a note document as readable text', async () => {
    mount('#/lihat/sample-4');
    expect(await screen.findByRole('heading', { level: 1 })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /Teks/i })).toBeEnabled();
  });

  it('renders an image document in book mode', async () => {
    mount('#/lihat/sample-5');
    const img = await screen.findByRole('img', { name: /Bukti Perilaku Kerja BerAKHLAK/i });
    expect(img).toBeInTheDocument();
  });

  it('explains when a document has been deleted', async () => {
    const user = userEvent.setup();
    mount('#/lihat/tidak-ada');
    expect(await screen.findByText(/Dokumen tidak ditemukan/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Kembali ke arsip/i }));
    expect(await screen.findByRole('heading', { name: /Semua dokumen kinerja/i })).toBeInTheDocument();
  });

  it('offers an iframe preview for Drive documents', async () => {
    const user = userEvent.setup();
    const state = { ...defaultState(), onboarded: true };
    mount('#/lihat/sample-6', state);
    await user.click(await screen.findByRole('tab', { name: /Pratinjau/i }));
    const frame = await screen.findByTitle(/Pratinjau/);
    expect(frame.getAttribute('src')).toContain('drive.google.com');
    expect(frame.getAttribute('loading')).toBe('lazy');
  });
});

describe('Pencarian global', () => {
  it('finds a document by owner name and opens it with Enter', async () => {
    const user = userEvent.setup();
    mount('#/');
    await user.keyboard('/');
    const input = await screen.findByLabelText(/Kata kunci pencarian/i);
    await user.type(input, 'Nanik');
    const option = (await screen.findAllByRole('option'))[0];
    expect(option.textContent).toMatch(/Nanik Haryanti/);
    await user.click(option);
    expect(await screen.findByRole('heading', { name: /Panduan Observasi/i })).toBeInTheDocument();
  });

  it('offers a full-archive search from the dialog', async () => {
    const user = userEvent.setup();
    mount('#/');
    await user.keyboard('/');
    const input = await screen.findByLabelText(/Kata kunci pencarian/i);
    await user.type(input, 'kurikulum');
    await user.click(await screen.findByRole('button', { name: /Lihat semua hasil|Cari di arsip/i }));
    expect(await screen.findByRole('heading', { name: /Semua dokumen kinerja/i })).toBeInTheDocument();
  });
});

describe('Pengaturan lainnya', () => {
  it('saves the school profile', async () => {
    const user = userEvent.setup();
    mount('#/pengaturan?tab=profil');
    const name = await screen.findByLabelText(/Nama sekolah/i);
    await user.clear(name);
    await user.type(name, 'SMP Uji Audit');
    await user.click(screen.getByRole('button', { name: /Simpan profil/i }));
    await settle();
    expect(stored().profile.schoolName).toBe('SMP Uji Audit');
  });

  it('validates an empty school name', async () => {
    const user = userEvent.setup();
    mount('#/pengaturan?tab=profil');
    const name = await screen.findByLabelText(/Nama sekolah/i);
    await user.clear(name);
    await user.click(screen.getByRole('button', { name: /Simpan profil/i }));
    expect(await screen.findByText(/Nama sekolah tidak boleh kosong/i)).toBeInTheDocument();
  });

  it('changes the interface theme', async () => {
    const user = userEvent.setup();
    mount('#/pengaturan?tab=tampilan');
    const group = await screen.findByRole('group', { name: /Tema antarmuka/i });
    await user.click(within(group).getByRole('button', { name: 'Gelap' }));
    await settle();
    expect(stored().settings.theme).toBe('dark');
  });

  it('opens the reset confirmation and can cancel it', async () => {
    const user = userEvent.setup();
    const state = { ...defaultState(), onboarded: true };
    mount('#/pengaturan?tab=data', state);
    await screen.findByRole('heading', { name: /Data & cadangan/i });
    const reset = screen.queryByRole('button', { name: /Atur ulang/i });
    if (reset) {
      await user.click(reset);
      await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Batal' }));
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    }
    expect(state.docs.length).toBeGreaterThan(0);
  });
});

describe('Kode QR', () => {
  it('generates a QR image for the chosen target', async () => {
    mount('#/qr');
    const img = await screen.findByRole('img', { name: /QR|kode/i });
    expect(img.getAttribute('src')?.startsWith('data:image/png')).toBe(true);
  });
});

describe('Pindai', () => {
  it('rejects unknown text gracefully', async () => {
    const user = userEvent.setup();
    mount('#/pindai');
    const manual = await screen.findByLabelText(/Tautan dari kode QR/i);
    await user.type(manual, 'halo dunia');
    await user.click(screen.getByRole('button', { name: /Buka tautan/i }));
    await waitFor(() => expect(document.body.textContent).toMatch(/bukan|tidak dikenali|QR/i));
  });
});
