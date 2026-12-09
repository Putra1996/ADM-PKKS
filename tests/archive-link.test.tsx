/**
 * Perangkat baru (HP pengawas) yang membuka tautan/QR sekolah harus langsung
 * memakai penyimpanan bersama yang sama — bukan arsip kosong atau data contoh.
 * Alamat penyimpanan ikut di tautan: ?arsip=drive&arsip_id=<id berkas>.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { App } from '../src/App';
import { StoreProvider } from '../src/state/store';
import { ToastProvider } from '../src/components/ui/Toast';
import { defaultState } from '../src/state/seed';
import { loadCloudConfig } from '../src/lib/cloud';
import { resetCloudSync } from '../src/state/useCloudSync';
import { archiveFromQuery, withArchive } from '../src/state/identity';

const remoteState = {
  ...defaultState(),
  profile: { ...defaultState().profile, schoolName: 'SD Negeri Klumprit 04' },
  docs: [
    {
      id: 'doc-bab-1',
      title: 'BAB 1.docx',
      category: 'Dokumen Akuntabilitas' as const,
      kind: 'pdf' as const,
      description: 'Bab 1 laporan PPKKS.',
      tags: [],
      teacherId: 't-aswadi',
      periode: '2026 - Semester 1',
      source: 'drive' as const,
      url: 'https://drive.google.com/file/d/drv-bab-1/preview',
      driveFileId: 'drv-bab-1',
      favorite: false,
      pinned: false,
      views: 0,
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
    },
  ],
  onboarded: true,
};

beforeEach(() => {
  localStorage.clear();
  resetCloudSync();
});

afterEach(() => {
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});

describe('Tautan sekolah membawa alamat arsip bersama', () => {
  it('menempelkan provider, ID berkas, dan kunci ke tautan', () => {
    expect(withArchive('#/arsip', { provider: 'drive', location: 'FILE_ID_1' })).toBe(
      '#/arsip?arsip=drive&arsip_id=FILE_ID_1',
    );
    // Tautan tanpa info arsip tidak diubah, dan parameter yang sudah ada tidak ditimpa.
    expect(withArchive('#/arsip', null)).toBe('#/arsip');
    const existing = withArchive('#/arsip', { provider: 'generic', location: 'https://x.test/a', key: 'k1' });
    expect(existing).toBe('#/arsip?arsip=generic&arsip_id=https%3A%2F%2Fx.test%2Fa&arsip_kunci=k1');
    expect(withArchive(existing, { provider: 'drive', location: 'OTHER' })).toBe(existing);
  });

  it('membaca alamat arsip dari tautan dan menolak yang tidak valid', () => {
    expect(archiveFromQuery({ arsip: 'drive', arsip_id: 'FILE_ID_1' })).toEqual({
      provider: 'drive',
      location: 'FILE_ID_1',
      key: undefined,
    });
    expect(archiveFromQuery({ arsip: 'generic', arsip_id: 'bukan-url' })).toBeUndefined();
    expect(archiveFromQuery({ arsip_id: 'FILE_ID_1' })).toBeUndefined();
  });

  it('HP baru langsung memakai arsip bersama dari tautan', async () => {
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ savedAt: '2026-12-09T00:00:00.000Z', state: remoteState }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    // Perangkat kosong: tidak ada konfigurasi penyimpanan sama sekali.
    window.location.hash = '#/arsip?arsip=drive&arsip_id=FILE_ID_123';
    render(
      <StoreProvider initial={{ ...defaultState(), onboarded: true }}>
        <ToastProvider>
          <App />
        </ToastProvider>
      </StoreProvider>,
    );

    expect(await screen.findByText('BAB 1.docx')).toBeInTheDocument();
    expect(loadCloudConfig()).toMatchObject({ provider: 'drive', location: 'FILE_ID_123' });
    expect(fetchMock).toHaveBeenCalled();
  });
});
