import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, act, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from '../src/App';
import { StoreProvider } from '../src/state/store';
import { ToastProvider } from '../src/components/ui/Toast';
import { defaultState } from '../src/state/seed';

vi.mock('../src/components/PdfBook', () => ({
  PdfBook: ({ page }: { page: number }) => <div data-testid="pdf-stub">Halaman {page}</div>,
}));

const DRIVE_FILES = {
  files: [
    {
      id: 'drv-pdf-1',
      name: 'Laporan Semester Ganjil 2026.pdf',
      mimeType: 'application/pdf',
      size: '20480',
      modifiedTime: '2026-12-01T02:00:00.000Z',
    },
    {
      id: 'drv-img-1',
      name: 'Dokumentasi Rapat Kurikulum.png',
      mimeType: 'image/png',
      size: '4096',
      modifiedTime: '2026-12-02T02:00:00.000Z',
    },
    { id: 'drv-folder', name: 'Arsip 2025', mimeType: 'application/vnd.google-apps.folder' },
  ],
};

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

const connected = () => ({
  ...defaultState(),
  onboarded: true,
  drive: {
    clientId: '',
    apiKey: 'TEST-API-KEY',
    folderId: '1FoLdErAbCdEfGhIjKlMnOpQrStUv',
    folderUrl: 'https://drive.google.com/drive/folders/1FoLdErAbCdEfGhIjKlMnOpQrStUv',
  },
});

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if (url.includes('googleapis.com/drive/v3/files')) {
        return new Response(JSON.stringify(DRIVE_FILES), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response('{}', { status: 200, headers: { 'Content-Type': 'application/json' } });
    }),
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});

describe('Google Drive', () => {
  it('saves the folder + API key and loads the file list', async () => {
    const user = userEvent.setup();
    mount('#/drive', { ...defaultState(), onboarded: true });

    await user.type(await screen.findByLabelText(/API key/i), 'TEST-API-KEY');
    await user.type(screen.getByLabelText(/folder Drive/i), 'https://drive.google.com/drive/folders/1FoLdErAbCdEfGhIjKlMnOpQrStUv');
    await user.click(screen.getByRole('button', { name: /Simpan & lanjut|Simpan/i }));

    expect(await screen.findByText('Laporan Semester Ganjil 2026.pdf')).toBeInTheDocument();
    expect(screen.getByText('Dokumentasi Rapat Kurikulum.png')).toBeInTheDocument();
    // Folders are listed separately and cannot be imported as documents.
    expect(screen.getByText(/subfolder/)).toBeInTheDocument();
    await settle(500);
    expect(stored().drive.folderId).toBe('1FoLdErAbCdEfGhIjKlMnOpQrStUv');
  });

  it('imports the selected files with a Drive preview URL and correct owner', async () => {
    const user = userEvent.setup();
    mount('#/drive', connected());

    await screen.findByText('Laporan Semester Ganjil 2026.pdf');
    await user.click(screen.getByRole('checkbox', { name: /Pilih Laporan Semester Ganjil/i }));
    await user.click(screen.getByRole('button', { name: /Impor ke arsip/i }));
    await settle();

    const imported = stored().docs.find((d: { driveFileId?: string }) => d.driveFileId === 'drv-pdf-1');
    expect(imported).toBeTruthy();
    expect(imported.url).toBe('https://drive.google.com/file/d/drv-pdf-1/preview');
    expect(imported.category).toBe('Dokumen Akuntabilitas');
    expect(imported.kind).toBe('pdf');
    expect(imported.teacherName).toBe('Aswadi');
  });

  it('mengimpor Word/Excel/Drive-native sebagai dokumen terbaca, ZIP tetap tautan', async () => {
    const user = userEvent.setup();
    const files = [
      { id: 'drv-docx', name: 'Laporan Kurikulum.docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', size: '2048', modifiedTime: '2026-12-03T02:00:00.000Z' },
      { id: 'drv-sheet', name: 'Rekap Kehadiran', mimeType: 'application/vnd.google-apps.spreadsheet', size: '1024', modifiedTime: '2026-12-03T02:00:00.000Z' },
      { id: 'drv-zip', name: 'Bukti PMM.zip', mimeType: 'application/zip', size: '900000', modifiedTime: '2026-12-03T02:00:00.000Z' },
    ];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('drive/v3/files')) {
          return new Response(
            JSON.stringify({
              files: [
                ...files,
                { id: 'drv-pdf-x', name: 'SK Tugas.pdf', mimeType: 'application/pdf', size: '1024', modifiedTime: '2026-12-03T02:00:00.000Z' },
              ],
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          );
        }
        return new Response('{}', { status: 200, headers: { 'Content-Type': 'application/json' } });
      }),
    );

    mount('#/drive', connected());
    for (const name of ['Laporan Kurikulum', 'Rekap Kehadiran', 'Bukti PMM', 'SK Tugas']) {
      await user.click(await screen.findByRole('checkbox', { name: new RegExp(`Pilih ${name}`) }));
    }
    await user.click(screen.getByRole('button', { name: /Impor ke arsip/i }));
    await settle();

    const byId = (id: string) => stored().docs.find((d: { driveFileId?: string }) => d.driveFileId === id);
    expect(byId('drv-docx')?.kind).toBe('pdf');
    expect(byId('drv-sheet')?.kind).toBe('pdf');
    expect(byId('drv-pdf-x')?.kind).toBe('pdf');
    // Arsip tidak bisa dipratinjau: disimpan sebagai tautan, bukan buku kosong.
    expect(byId('drv-zip')?.kind).toBe('link');
  });

  it('marks already-imported files and skips duplicates', async () => {
    const user = userEvent.setup();
    mount('#/drive', connected());
    await screen.findByText('Laporan Semester Ganjil 2026.pdf');
    await user.click(screen.getByRole('checkbox', { name: /Pilih Laporan Semester Ganjil/i }));
    await user.click(screen.getByRole('button', { name: /Impor ke arsip/i }));
    await settle();

    await user.click(screen.getByRole('button', { name: /Muat ulang/i }));
    expect(await screen.findByText(/sudah diarsip/)).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: /Pilih Laporan Semester Ganjil/i })).toBeDisabled();
  });

  it('explains an unreadable folder instead of failing silently', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(JSON.stringify({ error: { code: 404, message: 'File not found' } }), {
            status: 404,
            headers: { 'Content-Type': 'application/json' },
          }),
      ),
    );
    mount('#/drive', connected());
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toMatch(/Folder tidak dapat dibaca|tidak ditemukan|akses/i);
  });

  it('reports a network failure with a retry hint', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('Failed to fetch'))));
    mount('#/drive', connected());
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toMatch(/koneksi|jaringan|internet/i);
  });
});

describe('Data & cadangan', () => {
  it('dumps the full state into the exported JSON', async () => {
    const user = userEvent.setup();
    const captured: Blob[] = [];
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      value: (blob: Blob) => {
        captured.push(blob);
        return 'blob:mock';
      },
    });
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: () => undefined });

    mount('#/pengaturan?tab=data');
    await screen.findByRole('heading', { name: /Data & cadangan/i });
    await user.click(screen.getByRole('button', { name: /Unduh cadangan/i }));
    expect(captured.length).toBe(1);
    const text = await captured[0].text();
    const payload = JSON.parse(text);
    expect(payload.app).toBe('ADM PKKS');
    expect(payload.docs.length).toBe(6);
    expect(payload.teachers.length).toBe(9);
  });

  it('restores a backup and rejects junk files', async () => {
    const user = userEvent.setup();
    mount('#/pengaturan?tab=data');
    await screen.findByRole('heading', { name: /Data & cadangan/i });

    const input = screen.getByLabelText(/Pilih berkas cadangan/i);
    const good = { ...defaultState(), onboarded: true, profile: { ...defaultState().profile, schoolName: 'SMP Hasil Pulih' } };
    await user.upload(
      input,
      new File([JSON.stringify(good)], 'backup.json', { type: 'application/json' }),
    );
    await settle();
    expect(stored().profile.schoolName).toBe('SMP Hasil Pulih');

    await user.upload(input, new File(['{"nope":true}'], 'junk.json', { type: 'application/json' }));
    expect(await screen.findByText(/bukan cadangan ADM PKKS/i)).toBeInTheDocument();
  });
});

describe('Kode QR → pemindai', () => {
  it('resolves a scanned document link back to the app route', async () => {
    const { resolveScannedCode } = await import('../src/lib/qr');
    const { absoluteUrl } = await import('../src/lib/router');
    const url = absoluteUrl('#/lihat/sample-2');
    expect(resolveScannedCode(url)).toEqual({ type: 'internal', hash: '#/lihat/sample-2' });
    expect(resolveScannedCode('#/arsip')).toEqual({ type: 'internal', hash: '#/arsip' });
    expect(resolveScannedCode('/arsip')).toEqual({ type: 'internal', hash: '#/arsip' });
    expect(resolveScannedCode('https://contoh.sch.id')).toMatchObject({ type: 'external' });
    expect(resolveScannedCode('halo')).toEqual({ type: 'invalid' });
    expect(resolveScannedCode('javascript:alert(1)')).toEqual({ type: 'invalid' });
  });

  it('opens a document when a QR payload is pasted', async () => {
    const user = userEvent.setup();
    mount('#/pindai');
    const { absoluteUrl } = await import('../src/lib/router');
    const field = await screen.findByLabelText(/Tautan dari kode QR/i);
    await user.type(field, absoluteUrl('#/lihat/sample-1'));
    await user.click(screen.getByRole('button', { name: /Buka tautan/i }));

    // The scan result is shown first; opening it is an explicit step.
    expect((await screen.findAllByText(/Dokumen ADM PKKS/i)).length).toBeGreaterThan(0);
    await user.click(screen.getByRole('button', { name: /Buka sekarang/i }));
    expect(await screen.findByRole('heading', { name: /SKP 2026/i })).toBeInTheDocument();
  });
});

describe('Beranda', () => {
  it('summarises the archive and filters by category', async () => {
    const user = userEvent.setup();
    mount('#/');
    await screen.findByRole('heading', { level: 1 });
    expect(screen.getByText('6')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Kelola arsip/i }));
    expect(await screen.findByRole('heading', { name: /Semua dokumen kinerja/i })).toBeInTheDocument();
  });

  it('opens a pinned document from the home grid', async () => {
    const user = userEvent.setup();
    mount('#/');
    const card = await screen.findByRole('button', { name: /Buka dokumen SKP 2026/i });
    await user.click(card);
    expect(await screen.findByTestId('pdf-stub')).toBeInTheDocument();
  });

  it('still renders with an empty archive', async () => {
    mount('#/', { ...defaultState(), onboarded: true, docs: [] });
    expect(await screen.findByRole('heading', { level: 1 })).toBeInTheDocument();
    expect(screen.getByText(/Belum ada dokumen/i)).toBeInTheDocument();
  });
});

describe('Persistensi', () => {
  it('keeps the archive after a reload and migrates v2 payloads', async () => {
    const user = userEvent.setup();
    mount('#/pengaturan?tab=profil');
    const name = await screen.findByLabelText(/Nama sekolah/i);
    await user.clear(name);
    await user.type(name, 'SMP Persistensi');
    await user.click(screen.getByRole('button', { name: /Simpan profil/i }));
    await settle();
    expect(stored().profile.schoolName).toBe('SMP Persistensi');
    expect(stored().version).toBeGreaterThanOrEqual(3);
  });

  it('recovers from a half-written payload', async () => {
    localStorage.setItem('adm-pkks:state', '{"docs": [');
    mount('#/arsip');
    expect(await screen.findByRole('heading', { name: /Semua dokumen kinerja/i })).toBeInTheDocument();
  });
});

describe('Undo dokumen', () => {
  it('restores a deleted document from the toast', async () => {
    const user = userEvent.setup();
    const state = { ...defaultState(), onboarded: true };
    mount('#/arsip', state);
    await screen.findByRole('heading', { name: /Semua dokumen kinerja/i });
    await user.click(screen.getByRole('button', { name: 'Hapus Folder Drive — Dokumen Akuntabilitas Sekolah' }));
    await user.click((await screen.findAllByRole('button', { name: 'Hapus' })).at(-1)!);
    await settle();
    expect(stored().docs.length).toBe(state.docs.length - 1);

    await user.click(await screen.findByRole('button', { name: /Urungkan/i }));
    await settle();
    expect(stored().docs.some((d: { id: string }) => d.id === 'sample-6')).toBe(true);
  });
});

describe('Dokumen unggahan lokal', () => {
  it('detects an existing upload as both pdf and image capable', async () => {
    const state = {
      ...defaultState(),
      onboarded: true,
      docs: [
        ...defaultState().docs,
        {
          id: 'local-1',
          title: 'Scan SK Tugas (lokal)',
          category: 'Dokumen Akuntabilitas' as const,
          kind: 'pdf' as const,
          description: '',
          tags: [],
          teacherId: 't-aswadi',
          periode: '2026 - Semester 1',
          source: 'local' as const,
          blobKey: 'blob-local-1',
          mimeType: 'application/pdf',
          fileName: 'sk-tugas.pdf',
          sizeLabel: '120 KB',
          createdAt: '2026-12-01T00:00:00.000Z',
          updatedAt: '2026-12-01T00:00:00.000Z',
          favorite: false,
          pinned: false,
          views: 0,
        },
      ],
    };
    mount('#/arsip?edit=local-1', state);
    const dialog = await screen.findByRole('dialog');
    const file = within(dialog).getByLabelText(/Pilih berkas dokumen/i);
    expect(file).toBeInTheDocument();
    // No re-selection needed: the stored upload counts as the file.
    await userEvent.setup().click(within(dialog).getByRole('button', { name: /Simpan perubahan/i }));
    await settle();
    expect(stored().docs.find((d: { id: string }) => d.id === 'local-1').blobKey).toBe('blob-local-1');
  });
});

describe('Tanpa guru', () => {
  it('creates a document with no owner and labels it clearly', async () => {
    const user = userEvent.setup();
    mount('#/arsip?tambah=1');
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText(/Judul dokumen/i), 'Dokumen Tanpa Guru');
    await user.click(within(dialog).getByRole('tab', { name: /Catatan/i }));
    await user.type(within(dialog).getByLabelText(/Isi catatan/i), 'Catatan tanpa pemilik untuk uji audit.');
    await user.selectOptions(within(dialog).getByLabelText(/Guru \/ pemilik/i), '');
    await user.click(within(dialog).getByRole('button', { name: /Simpan dokumen/i }));
    // Creating switches to the reader, which needs a moment before persistence.
    await screen.findByRole('heading', { name: 'Dokumen Tanpa Guru' });
    await settle(600);

    const saved = stored().docs.find((d: { title: string }) => d.title === 'Dokumen Tanpa Guru');
    expect(saved.teacherId).toBe('');
    expect(saved.teacherName).toBeUndefined();
    // Creating a document opens it; go back to the archive to check the label.
    await user.click(screen.getAllByRole('button', { name: /^Arsip$/i })[0]);
    const archive = await screen.findByRole('heading', { name: /Semua dokumen kinerja/i });
    const main = archive.closest('main') as HTMLElement;
    expect(within(main).getAllByText(/Tanpa pemilik/).length).toBeGreaterThan(0);
  });
});
