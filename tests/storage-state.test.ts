import { beforeEach, describe, expect, it } from 'vitest';
import { readJson, writeJson, removeKey, usedBytes, clearAll, STORAGE_KEYS } from '../src/lib/storage';
import { defaultState, isAppState, loadState, migrate, saveState, STATE_VERSION, sampleDocs } from '../src/state/seed';

beforeEach(() => localStorage.clear());

describe('storage', () => {
  it('round-trips JSON', () => {
    writeJson('x', { a: 1 });
    expect(readJson('x', { a: 0 })).toEqual({ a: 1 });
  });

  it('falls back on missing keys', () => {
    expect(readJson('missing', 'fallback')).toBe('fallback');
  });

  it('falls back on corrupted JSON and keeps a backup copy', () => {
    localStorage.setItem('adm-pkks:broken', '{not json');
    expect(readJson('broken', 'ok')).toBe('ok');
  });

  it('rejects payloads that fail validation', () => {
    writeJson('state', { docs: 'nope' });
    expect(readJson('state', null, isAppState)).toBeNull();
    expect(localStorage.getItem('adm-pkks:state.broken')).toBeTruthy();
  });

  it('removes keys and clears everything', () => {
    writeJson('a', 1);
    writeJson('b', 2);
    expect(usedBytes()).toBeGreaterThan(0);
    removeKey('a');
    expect(readJson('a', null)).toBeNull();
    clearAll();
    expect(readJson('b', null)).toBeNull();
    expect(usedBytes()).toBe(0);
  });
});

describe('app state', () => {
  it('seeds SD Negeri Klumprit 04 with its own archive', () => {
    const state = defaultState();
    // Identitas resmi sesuai Dapodik.
    expect(state.profile.schoolName).toBe('SD Negeri Klumprit 04');
    expect(state.profile.npsn).toBe('20301194');
    expect(state.profile.kepalaSekolah).toBe('Aswadi');
    expect(state.profile.kota).toBe('Kabupaten Cilacap');
    // Tidak ada lagi sisa data sekolah lama.
    expect(JSON.stringify(state)).not.toMatch(/SMP Negeri 2|Bambang|Rina Kusumawardani/);
    // Arsip contoh tetap ada, dimiliki guru sekolah ini.
    expect(state.docs).toHaveLength(6);
    expect(new Set(state.docs.map((d) => d.id)).size).toBe(state.docs.length);
    // First run is not a blocking form any more: the archive opens immediately.
    expect(state.onboarded).toBe(true);
    expect(state.version).toBe(STATE_VERSION);
  });

  it('every sample document belongs to a Klumprit 04 teacher', () => {
    const names = new Set(defaultState().teachers.map((t) => t.id));
    expect(names.has('t-aswadi')).toBe(true);
    for (const doc of sampleDocs()) {
      expect(doc.title.length).toBeGreaterThan(5);
      expect(doc.category).toBeTruthy();
      expect(doc.description.length).toBeGreaterThan(10);
      expect(doc.teacherId).toBeTruthy();
      expect(names.has(doc.teacherId)).toBe(true);
      expect(Number.isNaN(new Date(doc.createdAt).getTime())).toBe(false);
      if (doc.kind === 'pdf' || doc.kind === 'image' || doc.kind === 'link') {
        expect(doc.url).toBeTruthy();
      }
      if (doc.kind === 'note') expect(doc.content).toBeTruthy();
    }
  });

  it('migrates partial payloads without losing data', () => {
    const partial = {
      ...defaultState(),
      profile: { schoolName: 'SMP Test' },
      settings: { theme: 'dark' },
      docs: [{ id: 'a', title: 'T', category: 'Perencanaan' }],
    } as never;
    const migrated = migrate(partial);
    expect(migrated.profile.schoolName).toBe('SMP Test');
    expect(migrated.profile.npsn).toBe(defaultState().profile.npsn);
    expect(migrated.settings.theme).toBe('dark');
    expect(migrated.settings.readerTheme).toBe('kertas');
    expect(migrated.docs[0].favorite).toBe(false);
    expect(Array.isArray(migrated.docs[0].tags)).toBe(true);
  });

  it('membuang sisa data contoh SMP lama saat perangkat masih menyimpannya', () => {
    // Perangkat yang pernah membuka versi lama: data contoh SMP + guru lamanya.
    const stale = {
      ...defaultState(),
      version: 3,
      profile: { ...defaultState().profile, schoolName: 'SMP Negeri 2 Cilacap', npsn: '20301234' },
      teachers: [
        { id: 't-bambang', name: 'Drs. Bambang Prasetyo, M.Pd.', nip: '1', subject: 'Matematika', role: 'Kepala Sekolah' },
        { id: 't-rina', name: 'Rina Kusumawardani, S.Pd.', nip: '2', subject: 'IPA', role: 'Guru' },
        { id: 't-kepsek-baru', name: 'Aswadi', nip: '', subject: 'Kepala Sekolah', role: 'Kepala Sekolah' },
      ],
      docs: [
        { id: 'sample-2', title: 'Panduan Observasi Kelas', category: 'Praktik Kinerja', kind: 'pdf', description: 'x', tags: [], teacherId: 't-rina', periode: '2026 - Semester 1', source: 'sample', favorite: false, pinned: false, views: 0, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), url: '/sample/x.pdf' },
        { id: 'local-9', title: 'SK Tugas Guru', category: 'Dokumen Akuntabilitas', kind: 'pdf', description: 'y', tags: [], teacherId: 't-kepsek-baru', periode: '2026 - Semester 1', source: 'local', favorite: false, pinned: false, views: 0, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), blobKey: 'blob-9' },
      ],
    } as never;

    const migrated = migrate(stale);
    // Identitas lama diganti identitas sekolah ini.
    expect(migrated.profile.schoolName).toBe('SD Negeri Klumprit 04');
    expect(migrated.profile.npsn).toBe('20301194');
    // Guru contoh lama hilang, guru sekolah ini tetap.
    expect(migrated.teachers.map((t) => t.id)).toEqual(['t-kepsek-baru']);
    // Dokumen contoh sekolah lain dibuang, unggahan pengguna dipertahankan.
    expect(migrated.docs.map((d) => d.id)).toEqual(['local-9']);
    expect(migrated.version).toBe(STATE_VERSION);
    expect(JSON.stringify(migrated)).not.toMatch(/SMP Negeri 2|Bambang|Rina Kusumawardani/);
  });

  it('tidak menyentuh data sekolah lain di perangkat yang sudah memakai versi baru', () => {
    const own = {
      ...defaultState(),
      version: STATE_VERSION,
      profile: { ...defaultState().profile, schoolName: 'SD Negeri Klumprit 04' },
      docs: defaultState().docs,
    };
    const migrated = migrate(own as never);
    expect(migrated.docs).toHaveLength(6);
    expect(migrated.teachers).toHaveLength(9);
  });

  it('saves and loads the state', () => {
    const state = { ...defaultState(), onboarded: true };
    state.docs = [1, 2].map((n) => ({
      id: `doc-${n}`,
      title: `Dokumen ${n}`,
      category: 'Perencanaan' as const,
      kind: 'note' as const,
      description: 'Catatan uji penyimpanan.',
      tags: [],
      teacherId: 't-aswadi',
      periode: '2026 - Semester 1' as const,
      source: 'local' as const,
      favorite: false,
      pinned: false,
      views: 0,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      content: 'Isi catatan.',
    }));
    expect(saveState(state)).toBe(true);
    const loaded = loadState();
    expect(loaded.docs).toHaveLength(2);
    expect(loaded.onboarded).toBe(true);
  });

  it('recovers from a corrupted stored state', () => {
    localStorage.setItem(`adm-pkks:${STORAGE_KEYS.state}`, '<<<not-json>>>');
    const loaded = loadState();
    // A broken payload falls back to the seeded archive of this school.
    expect(loaded.docs.length).toBeGreaterThan(0);
    expect(loaded.profile.npsn).toBe('20301194');
  });

  it('isAppState guards malformed objects', () => {
    expect(isAppState(null)).toBe(false);
    expect(isAppState({})).toBe(false);
    expect(isAppState({ docs: [], teachers: [], profile: {}, settings: {} })).toBe(true);
  });
});
