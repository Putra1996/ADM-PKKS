/**
 * Tautan Drive yang ditempel di "Tambah dokumen":
 * - berkas PDF/DOCX/gambar harus tetap bisa dibaca di Mode Buku,
 * - folder dan berkas tak dikenal (ZIP, RAR) hanya menjadi tautan.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StoreProvider } from '../src/state/store';
import { ToastProvider } from '../src/components/ui/Toast';
import { App } from '../src/App';
import { defaultState } from '../src/state/seed';
import type { DocumentItem } from '../src/lib/types';

function mount(hash: string) {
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

const stored = () => JSON.parse(localStorage.getItem('adm-pkks:state') ?? '{}') as { docs: DocumentItem[] };

async function addDriveDoc(user: ReturnType<typeof userEvent.setup>, title: string, link: string) {
  mount('#/arsip');
  await user.click(await screen.findByRole('button', { name: /Tambah dokumen/i }));
  const dialog = await screen.findByRole('dialog');
  await user.type(within(dialog).getByLabelText(/Judul dokumen/i), title);
  await user.type(within(dialog).getByLabelText(/Tautan Google Drive/i), link);
  await user.click(within(dialog).getByRole('button', { name: /Simpan dokumen/i }));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  // Penyimpanan ke localStorage terjadi setelah debounce store.
  await waitFor(() => expect(stored().docs.some((d) => d.title === title)).toBe(true));
  return stored().docs.find((d) => d.title === title);
}

afterEach(() => {
  window.history.replaceState(null, '', '/');
});

describe('Tambah dokumen dari tautan Drive', () => {
  it('menyimpan PDF Drive sebagai dokumen yang bisa dibuka di Mode Buku', async () => {
    const user = userEvent.setup();
    const doc = await addDriveDoc(user, 'SKP Kepala Sekolah', 'https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz/view');
    expect(doc?.kind).toBe('pdf');
    expect(doc?.url).toBe('https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz/preview');

    mount(`#/lihat/${doc!.id}`);
    const book = await screen.findByRole('tab', { name: /Mode Buku/i });
    expect(book).toBeEnabled();
  });

  it('menyimpan DOCX/Word Drive tetap terbaca (bukan tautan mati)', async () => {
    const user = userEvent.setup();
    const doc = await addDriveDoc(user, 'Laporan Kurikulum', 'https://drive.google.com/file/d/1WoRdDoCxYz0123456789/view');
    expect(doc?.kind).toBe('pdf');
  });

  it('folder Drive disimpan sebagai tautan, bukan buku kosong', async () => {
    const user = userEvent.setup();
    const doc = await addDriveDoc(user, 'Folder Arsip 2026', 'https://drive.google.com/drive/folders/1FoLdErAbCdEfGhIjKlMnOpQrStUv');
    expect(doc?.kind).toBe('link');
    expect(doc?.sizeLabel).toBe('Folder Google Drive');

    mount(`#/lihat/${doc!.id}`);
    const book = await screen.findByRole('tab', { name: /Mode Buku/i });
    expect(book).toBeDisabled();
  });
});
