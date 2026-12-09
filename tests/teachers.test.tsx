import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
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

function toasts(): string {
  return Array.from(document.querySelectorAll('.toast'))
    .map((t) => t.textContent ?? '')
    .join('\n');
}

beforeEach(() => localStorage.clear());
afterEach(() => {
  // Testing Library unmounts for us; clearing the body here would break React's
  // portal cleanup and surface as a bogus "node to be removed" error.
  window.history.replaceState(null, '', '/');
});

describe('Pengaturan - daftar guru', () => {
  it('removes a teacher that still owns documents instead of refusing', async () => {
    const user = userEvent.setup();
    const state = { ...defaultState(), onboarded: true };
    expect(state.docs.filter((d) => d.teacherId === 't-nanik').length).toBeGreaterThan(0);

    mount('#/pengaturan?tab=guru', state);
    await screen.findByRole('heading', { name: /Daftar guru/i });

    await user.click(screen.getByRole('button', { name: 'Hapus Nanik Haryanti' }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog.textContent).toMatch(/1 dokumen/);
    await user.click(within(dialog).getByRole('button', { name: /Hapus guru/i }));

    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Hapus Nanik Haryanti' })).not.toBeInTheDocument(),
    );
    expect(toasts()).not.toContain('Tidak dapat menghapus');
    expect(toasts()).toContain('Urungkan');
  });

  it('offers reassignment and moves documents to the chosen teacher', async () => {
    const user = userEvent.setup();
    const state = { ...defaultState(), onboarded: true };
    const owned = state.docs.filter((d) => d.teacherId === 't-aswadi').length;

    mount('#/pengaturan?tab=guru', state);
    await user.click(await screen.findByRole('button', { name: 'Hapus Aswadi' }));
    const dialog = await screen.findByRole('dialog');
    await user.selectOptions(within(dialog).getByLabelText(/Pindahkan dokumen ke/i), 't-yuli');
    await user.click(within(dialog).getByRole('button', { name: /Hapus guru/i }));

    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Hapus Aswadi' })).not.toBeInTheDocument(),
    );
    // Yuli Astuti now owns her own document plus the reassigned ones.
    const sriCount = (state.docs.filter((d) => d.teacherId === 't-yuli').length + owned).toString();
    const sriRow = screen.getByRole('button', { name: 'Hapus Yuli Astuti' }).closest('li') as HTMLElement;
    expect(sriRow.textContent).toContain(`${sriCount} dokumen`);
  });

  it('shows how many documents each teacher owns', async () => {
    mount('#/pengaturan?tab=guru', { ...defaultState(), onboarded: true });
    const list = await screen.findByRole('list');
    const items = within(list).getAllByRole('listitem');
    expect(items.length).toBe(9);
    expect(items[0].textContent).toMatch(/\d+ dokumen/);
  });

  it('keeps the owner name on documents after the teacher is deleted', async () => {
    const user = userEvent.setup();
    mount('#/pengaturan?tab=guru', { ...defaultState(), onboarded: true });

    await user.click(await screen.findByRole('button', { name: 'Hapus Nanik Haryanti' }));
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: /Hapus guru/i }),
    );
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Hapus Nanik Haryanti' })).not.toBeInTheDocument(),
    );

    // The archive must still show who owns the document, not "Kepala Sekolah".
    window.location.hash = '#/arsip';
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    const archive = await screen.findByRole('heading', { name: /Semua dokumen kinerja/i });
    const main = archive.closest('main') as HTMLElement;
    expect(within(main).getAllByText(/Nanik Haryanti/).length).toBeGreaterThan(0);
    expect(within(main).queryByText(/^Kepala Sekolah$/)).toBeNull();
  });

  it('restores the teacher and the document links on undo', async () => {
    const user = userEvent.setup();
    mount('#/pengaturan?tab=guru', { ...defaultState(), onboarded: true });

    await user.click(await screen.findByRole('button', { name: 'Hapus Nanik Haryanti' }));
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: /Hapus guru/i }),
    );
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Hapus Nanik Haryanti' })).not.toBeInTheDocument(),
    );

    await user.click(await screen.findByRole('button', { name: /Urungkan/i }));
    expect(
      await screen.findByRole('button', { name: 'Hapus Nanik Haryanti' }),
    ).toBeInTheDocument();
    const row = screen.getByRole('button', { name: 'Hapus Nanik Haryanti' }).closest('li') as HTMLElement;
    expect(row.textContent).toContain('1 dokumen');
  });

  it('cancelling the dialog leaves the teacher in place', async () => {
    const user = userEvent.setup();
    mount('#/pengaturan?tab=guru', { ...defaultState(), onboarded: true });
    await user.click(await screen.findByRole('button', { name: 'Hapus Sarikun' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Batal' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.getByRole('button', { name: 'Hapus Sarikun' })).toBeInTheDocument();
  });
});
