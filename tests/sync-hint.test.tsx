/**
 * Perangkat baru tanpa penyimpanan bersama hanya melihat arsip contoh.
 * Kartu penyiapan harus menjelaskan hal itu dan mengarahkan ke bagian
 * "Data & cadangan" — bukan lagi hanya "atur nama sekolah".
 */
import { afterEach, describe, expect, it } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StoreProvider } from '../src/state/store';
import { ToastProvider } from '../src/components/ui/Toast';
import { App } from '../src/App';
import { WelcomeCard } from '../src/components/WelcomeCard';
import { defaultState } from '../src/state/seed';

function mount(hash: string) {
  window.location.hash = hash;
  return render(
    <StoreProvider initial={{ ...defaultState(), onboarded: true }}>
      <ToastProvider>
        <App />
      </ToastProvider>
    </StoreProvider>,
  );
}

afterEach(() => {
  localStorage.clear();
  window.history.replaceState(null, '', '/');
});

describe('Kartu penyiapan arsip bersama', () => {
  it('menawarkan mengaktifkan arsip bersama saat belum ada penyimpanan', async () => {
    const user = userEvent.setup();
    mount('#/');
    const card = await screen.findByRole('region', { name: /Penyiapan cepat/i });
    expect(within(card).getByText(/hanya tersimpan di peramban ini/i)).toBeInTheDocument();

    await user.click(within(card).getByRole('button', { name: /Aktifkan arsip bersama/i }));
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
    expect(within(card).getByText(/Arsip bersama sudah aktif/i)).toBeInTheDocument();
    expect(within(card).getByRole('button', { name: /Atur identitas/i })).toBeInTheDocument();
    expect(within(card).queryByRole('button', { name: /Aktifkan arsip bersama/i })).toBeNull();
  });
});
