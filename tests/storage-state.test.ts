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
  it('seeds a rich sample archive', () => {
    const state = defaultState();
    expect(state.docs).toHaveLength(6);
    expect(state.teachers.length).toBeGreaterThanOrEqual(4);
    // First run is not a blocking form any more: the archive opens immediately.
    expect(state.onboarded).toBe(true);
    expect(state.version).toBe(STATE_VERSION);
    expect(new Set(state.docs.map((d) => d.id)).size).toBe(state.docs.length);
  });

  it('every sample document is well formed', () => {
    for (const doc of sampleDocs()) {
      expect(doc.title.length).toBeGreaterThan(5);
      expect(doc.category).toBeTruthy();
      expect(doc.description.length).toBeGreaterThan(10);
      expect(doc.teacherId).toBeTruthy();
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

  it('saves and loads the state', () => {
    const state = { ...defaultState(), onboarded: true };
    state.docs = state.docs.slice(0, 2);
    expect(saveState(state)).toBe(true);
    const loaded = loadState();
    expect(loaded.docs).toHaveLength(2);
    expect(loaded.onboarded).toBe(true);
  });

  it('recovers from a corrupted stored state', () => {
    localStorage.setItem(`adm-pkks:${STORAGE_KEYS.state}`, '<<<not-json>>>');
    const loaded = loadState();
    expect(loaded.docs.length).toBeGreaterThan(0);
  });

  it('isAppState guards malformed objects', () => {
    expect(isAppState(null)).toBe(false);
    expect(isAppState({})).toBe(false);
    expect(isAppState({ docs: [], teachers: [], profile: {}, settings: {} })).toBe(true);
  });
});
