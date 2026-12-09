/**
 * Perangkat baru tanpa penyimpanan bersama hanya melihat arsip contoh.
 * Kartu penyiapan harus menjelaskan hal itu dan mengarahkan ke bagian
 * "Data & cadangan" — bukan lagi hanya "atur nama sekolah".
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StoreProvider } from '../src/state/store';
import { ToastProvider } from '../src/components/ui/Toast';
import { App } from '../src/App';
import { WelcomeCard } from '../src/components/WelcomeCard';
import { defaultState } from '../src/state/seed';
import { resetCloudSync } from '../src/state/useCloudSync';
import { resetBuiltin } from '../src/lib/builtinArchive';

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

beforeEach(() => {
  localStorage.clear();
  resetCloudSync();
  resetBuiltin();
  // Alamat tanpa arsip online: kartu harus mengarahkan ke pengaturan.
  vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 404 })));
});

afterEach(() => {
  vi.unstubAllGlobals();
  resetBuiltin();
  localStorage.clear();
  window.history.replaceState(null, '', '/');
});

describe('Kartu penyiapan arsip bersama', () => {
  it('menawarkan mengaktifkan arsip bersama saat belum ada penyimpanan', async () => {
    const user = userEvent.setup();
    mount('#/');
    const card = await screen.findByRole('region', { name: /Penyiapan cepat/i });
    expect(within(card).getByText(/hanya ada di peramban ini/i)).toBeInTheDocument();

    await user.click(within(card).getByRole('button', { name: /Atur penyimpanan/i }));
    await waitFor(() => expect(window.location.hash).toContain('#/pengaturan'));
    expect(window.location.hash).toContain('tab=data');
  });

  it('menampilkan status arsip bersama saat penyimpanan sudah diatur', () => {
    // Kartu yang sama dipakai untuk status "sudah aktif": tidak menawarkan
    // penyiapan ulang, tetapi mengarah ke identitas sekolah.
    render(
      <WelcomeCard
        connected
        onStart={() => {}}
        onDismiss={() => {}}
        onOpenSettings={() => {}}
        onSync={() => {}}
      />,
    );
    const card = screen.getByRole('region', { name: /Penyiapan cepat/i });
    expect(within(card).getByText(/Arsip online sudah aktif/i)).toBeInTheDocument();
    expect(within(card).getByRole('button', { name: /Atur identitas/i })).toBeInTheDocument();
    expect(within(card).queryByRole('button', { name: /Atur penyimpanan/i })).toBeNull();
  });
});
