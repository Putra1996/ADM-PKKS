import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  type ReactNode,
} from 'react';
import type {
  ActivityEntry,
  AppState,
  DocumentItem,
  DriveConfig,
  Profile,
  Settings,
  Teacher,
} from '../lib/types';
import { defaultState, loadState, saveState, sampleDocs, STATE_VERSION } from './seed';

type Action =
  | { type: 'add-doc'; doc: DocumentItem }
  | { type: 'add-docs'; docs: DocumentItem[] }
  | { type: 'update-doc'; id: string; patch: Partial<DocumentItem> }
  | { type: 'delete-doc'; id: string }
  | { type: 'toggle-favorite'; id: string }
  | { type: 'toggle-pinned'; id: string }
  | { type: 'register-view'; id: string }
  | { type: 'set-progress'; id: string; progress: number }
  | { type: 'update-settings'; patch: Partial<Settings> }
  | { type: 'update-profile'; patch: Partial<Profile> }
  | { type: 'update-drive'; patch: Partial<DriveConfig> }
  | { type: 'add-teacher'; teacher: Teacher }
  | { type: 'update-teacher'; id: string; patch: Partial<Teacher> }
  | { type: 'remove-teacher'; id: string }
  | { type: 'log'; entry: Omit<ActivityEntry, 'id' | 'at'> }
  | { type: 'clear-activity' }
  | { type: 'finish-onboarding' }
  | { type: 'restore-samples' }
  | { type: 'replace-state'; state: AppState }
  | { type: 'reset' };

function uid(prefix = 'id'): string {
  const cryptoObj = typeof crypto !== 'undefined' ? crypto : undefined;
  if (cryptoObj && typeof cryptoObj.randomUUID === 'function') return `${prefix}-${cryptoObj.randomUUID()}`;
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function logEntry(state: AppState, entry: Omit<ActivityEntry, 'id' | 'at'>): ActivityEntry[] {
  const next: ActivityEntry = { ...entry, id: uid('act'), at: new Date().toISOString() };
  return [next, ...state.activity].slice(0, 80);
}

function reducer(state: AppState, action: Action): AppState {
  switch (action.type) {
    case 'add-doc': {
      const doc = action.doc;
      return {
        ...state,
        docs: [doc, ...state.docs],
        activity: logEntry(state, { kind: 'add', message: `Menambahkan dokumen “${doc.title}”`, docId: doc.id }),
      };
    }
    case 'add-docs': {
      if (action.docs.length === 0) return state;
      return {
        ...state,
        docs: [...action.docs, ...state.docs],
        activity: logEntry(state, {
          kind: 'import',
          message: `Mengimpor ${action.docs.length} dokumen baru`,
          docId: action.docs[0].id,
        }),
      };
    }
    case 'update-doc':
      return {
        ...state,
        docs: state.docs.map((d) => (d.id === action.id ? { ...d, ...action.patch } : d)),
      };
    case 'delete-doc': {
      const target = state.docs.find((d) => d.id === action.id);
      return {
        ...state,
        docs: state.docs.filter((d) => d.id !== action.id),
        activity: target
          ? logEntry(state, { kind: 'delete', message: `Menghapus dokumen “${target.title}”` })
          : state.activity,
      };
    }
    case 'toggle-favorite':
      return {
        ...state,
        docs: state.docs.map((d) => (d.id === action.id ? { ...d, favorite: !d.favorite } : d)),
      };
    case 'toggle-pinned':
      return {
        ...state,
        docs: state.docs.map((d) => (d.id === action.id ? { ...d, pinned: !d.pinned } : d)),
      };
    case 'register-view':
      return {
        ...state,
        docs: state.docs.map((d) =>
          d.id === action.id ? { ...d, views: d.views + 1, updatedAt: d.updatedAt } : d,
        ),
      };
    case 'set-progress': {
      const p = Math.max(0, Math.min(1, action.progress));
      return {
        ...state,
        docs: state.docs.map((d) => (d.id === action.id ? { ...d, progress: p } : d)),
      };
    }
    case 'update-settings':
      return { ...state, settings: { ...state.settings, ...action.patch } };
    case 'update-profile':
      return {
        ...state,
        profile: { ...state.profile, ...action.patch },
        activity: logEntry(state, { kind: 'settings', message: 'Memperbarui profil satuan pendidikan' }),
      };
    case 'update-drive':
      return {
        ...state,
        drive: { ...state.drive, ...action.patch },
        activity: logEntry(state, { kind: 'drive', message: 'Memperbarui pengaturan Google Drive' }),
      };
    case 'add-teacher':
      return {
        ...state,
        teachers: [...state.teachers, action.teacher],
        activity: logEntry(state, { kind: 'settings', message: `Menambahkan guru “${action.teacher.name}”` }),
      };
    case 'update-teacher':
      return {
        ...state,
        teachers: state.teachers.map((t) => (t.id === action.id ? { ...t, ...action.patch } : t)),
      };
    case 'remove-teacher':
      return { ...state, teachers: state.teachers.filter((t) => t.id !== action.id) };
    case 'log':
      return { ...state, activity: logEntry(state, action.entry) };
    case 'clear-activity':
      return { ...state, activity: [] };
    case 'finish-onboarding':
      return { ...state, onboarded: true };
    case 'restore-samples': {
      const existing = new Set(state.docs.map((d) => d.title.toLowerCase()));
      const additions = sampleDocs().filter((d) => !existing.has(d.title.toLowerCase()));
      return {
        ...state,
        docs: [...additions, ...state.docs],
        activity: logEntry(state, { kind: 'import', message: 'Memulihkan dokumen contoh' }),
      };
    }
    case 'replace-state':
      return { ...action.state, version: STATE_VERSION };
    case 'reset':
      return { ...defaultState(), onboarded: true };
    default:
      return state;
  }
}

export interface StoreValue {
  state: AppState;
  dispatch: React.Dispatch<Action>;
  /** Convenience actions used across pages. */
  actions: {
    addDoc: (doc: Omit<DocumentItem, 'id' | 'createdAt' | 'updatedAt' | 'views' | 'favorite' | 'pinned'> & Partial<DocumentItem>) => string;
    addDocs: (docs: DocumentItem[]) => void;
    updateDoc: (id: string, patch: Partial<DocumentItem>) => void;
    deleteDoc: (id: string) => void;
    toggleFavorite: (id: string) => void;
    togglePinned: (id: string) => void;
    registerView: (id: string) => void;
    setProgress: (id: string, progress: number) => void;
    addTeacher: (teacher: Omit<Teacher, 'id'>) => string;
    removeTeacher: (id: string) => void;
    updateTeacher: (id: string, patch: Partial<Teacher>) => void;
    updateSettings: (patch: Partial<Settings>) => void;
    updateProfile: (patch: Partial<Profile>) => void;
    updateDrive: (patch: Partial<DriveConfig>) => void;
    log: (entry: Omit<ActivityEntry, 'id' | 'at'>) => void;
    reset: () => void;
    restoreSamples: () => void;
    finishOnboarding: () => void;
    replaceState: (state: AppState) => void;
    clearActivity: () => void;
  };
  newId: (prefix?: string) => string;
}

const StoreContext = createContext<StoreValue | null>(null);

export function StoreProvider({ children, initial }: { children: ReactNode; initial?: AppState }) {
  const [state, dispatch] = useReducer(reducer, initial ?? undefined, (seed) => seed ?? loadState());
  const saveTimer = useRef<number | null>(null);

  // Debounced persistence: the UI stays snappy while we write at most every 350ms.
  useEffect(() => {
    if (saveTimer.current) window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => {
      saveState(state);
    }, 350);
    return () => {
      if (saveTimer.current) window.clearTimeout(saveTimer.current);
    };
  }, [state]);

  // Flush pending writes when the tab is hidden or closed.
  useEffect(() => {
    const flush = () => saveState(state);
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') flush();
    });
    return () => {
      window.removeEventListener('pagehide', flush);
    };
  }, [state]);

  const actions = useMemo<StoreValue['actions']>(
    () => ({
      addDoc: (doc) => {
        const ts = new Date().toISOString();
        const full: DocumentItem = {
          id: doc.id ?? uid('doc'),
          createdAt: doc.createdAt ?? ts,
          updatedAt: ts,
          views: 0,
          favorite: false,
          pinned: false,
          ...doc,
        } as DocumentItem;
        dispatch({ type: 'add-doc', doc: full });
        return full.id;
      },
      addDocs: (docs) => dispatch({ type: 'add-docs', docs }),
      updateDoc: (id, patch) => dispatch({ type: 'update-doc', id, patch }),
      deleteDoc: (id) => dispatch({ type: 'delete-doc', id }),
      toggleFavorite: (id) => dispatch({ type: 'toggle-favorite', id }),
      togglePinned: (id) => dispatch({ type: 'toggle-pinned', id }),
      registerView: (id) => dispatch({ type: 'register-view', id }),
      setProgress: (id, progress) => dispatch({ type: 'set-progress', id, progress }),
      addTeacher: (teacher) => {
        const id = uid('t');
        dispatch({ type: 'add-teacher', teacher: { ...teacher, id } });
        return id;
      },
      removeTeacher: (id) => dispatch({ type: 'remove-teacher', id }),
      updateTeacher: (id, patch) => dispatch({ type: 'update-teacher', id, patch }),
      updateSettings: (patch) => dispatch({ type: 'update-settings', patch }),
      updateProfile: (patch) => dispatch({ type: 'update-profile', patch }),
      updateDrive: (patch) => dispatch({ type: 'update-drive', patch }),
      log: (entry) => dispatch({ type: 'log', entry }),
      reset: () => dispatch({ type: 'reset' }),
      restoreSamples: () => dispatch({ type: 'restore-samples' }),
      finishOnboarding: () => dispatch({ type: 'finish-onboarding' }),
      replaceState: (next) => dispatch({ type: 'replace-state', state: next }),
      clearActivity: () => dispatch({ type: 'clear-activity' }),
    }),
    [],
  );

  const value = useMemo<StoreValue>(
    () => ({ state, dispatch, actions, newId: (prefix = 'id') => uid(prefix) }),
    [state, actions],
  );

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore(): StoreValue {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useStore harus dipakai di dalam <StoreProvider>');
  return ctx;
}

/** Derived selectors shared by several pages. */
export function useDerived() {
  const { state } = useStore();
  return useMemo(() => {
    const docs = state.docs;
    const byCategory = new Map<string, number>();
    for (const d of docs) byCategory.set(d.category, (byCategory.get(d.category) ?? 0) + 1);
    const favorites = docs.filter((d) => d.favorite);
    const pinned = docs.filter((d) => d.pinned);
    const recent = [...docs].sort((a, b) => +new Date(b.updatedAt) - +new Date(a.updatedAt)).slice(0, 6);
    const totalViews = docs.reduce((sum, d) => sum + d.views, 0);
    const driveCount = docs.filter((d) => d.source === 'drive' || Boolean(d.driveFileId)).length;
    return { docs, byCategory, favorites, pinned, recent, totalViews, driveCount };
  }, [state.docs]);
}

export { uid };
