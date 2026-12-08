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
import { applyIdentity, mirrorIdentity, type Identity } from './identity';
import { ownerOf } from '../lib/owner';

type Action =
  | { type: 'add-doc'; doc: DocumentItem }
  | { type: 'restore-doc'; doc: DocumentItem }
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
  | { type: 'remove-teacher'; id: string; reassignTo?: string; docIds?: string[] }
  | { type: 'log'; entry: Omit<ActivityEntry, 'id' | 'at'> }
  | { type: 'restore-teacher'; teacher: Teacher; docs: { id: string; teacherId: string }[] }
  | { type: 'clear-activity' }
  | { type: 'finish-onboarding' }
  | { type: 'adopt-identity'; identity: Partial<Identity> }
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

/**
 * Stamp the owner-name snapshot on a document record.
 *
 * The archive must stay readable when a teacher row disappears (deleted here,
 * or a backup restored on another device), so every write stores the current
 * name next to the id.
 */
function withOwnerSnapshot(teachers: Teacher[], doc: DocumentItem): DocumentItem {
  const current = doc.teacherId ? teachers.find((t) => t.id === doc.teacherId)?.name : undefined;
  const snapshot = current ?? doc.teacherName?.trim();
  return snapshot && snapshot !== doc.teacherName ? { ...doc, teacherName: snapshot } : doc;
}

function reducer(state: AppState, action: Action): AppState {
  switch (action.type) {
    case 'add-doc': {
      const doc = withOwnerSnapshot(state.teachers, action.doc);
      return {
        ...state,
        docs: [doc, ...state.docs],
        activity: logEntry(state, { kind: 'add', message: `Menambahkan dokumen “${doc.title}”`, docId: doc.id }),
      };
    }
    case 'restore-doc': {
      const doc = withOwnerSnapshot(state.teachers, action.doc);
      // Put the document back with its original timestamp so ordering is stable.
      const rest = state.docs.filter((d) => d.id !== doc.id);
      return {
        ...state,
        docs: [doc, ...rest].sort((a, b) => +new Date(b.updatedAt) - +new Date(a.updatedAt)),
      };
    }
    case 'add-docs': {
      if (action.docs.length === 0) return state;
      const incoming = action.docs.map((d) => withOwnerSnapshot(state.teachers, d));
      return {
        ...state,
        docs: [...incoming, ...state.docs],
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
        docs: state.docs.map((d) =>
          d.id === action.id ? withOwnerSnapshot(state.teachers, { ...d, ...action.patch }) : d,
        ),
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
    case 'remove-teacher': {
      const teacher = state.teachers.find((t) => t.id === action.id);
      if (!teacher) return state;
      const names = new Map(state.teachers.map((t) => [t.id, t.name]));
      const target = action.reassignTo && action.reassignTo !== action.id ? action.reassignTo : '';
      const targetTeacher = target ? state.teachers.find((t) => t.id === target) : undefined;
      const only = action.docIds ? new Set(action.docIds) : null;

      const docs = state.docs.map((d) => {
        if (d.teacherId !== action.id) return d;
        if (only && !only.has(d.id)) return d;
        if (targetTeacher) {
          return { ...d, teacherId: targetTeacher.id, teacherName: targetTeacher.name };
        }
        return { ...d, teacherId: '', teacherName: ownerOf(d, names) };
      });

      const affected = docs.filter((d, i) => d.teacherId !== state.docs[i].teacherId).length;

      return {
        ...state,
        teachers: state.teachers.filter((t) => t.id !== action.id),
        docs,
        activity: logEntry(state, {
          kind: 'settings',
          message: targetTeacher
            ? `Memindahkan ${affected} dokumen dari “${teacher.name}” ke “${targetTeacher.name}”`
            : `Menghapus guru “${teacher.name}”${affected ? ` beserta keterkaitan ${affected} dokumen` : ''}`,
        }),
      };
    }
    case 'restore-teacher': {
      if (state.teachers.some((t) => t.id === action.teacher.id)) return state;
      const back = new Map(action.docs.map((d) => [d.id, d.teacherId]));
      return {
        ...state,
        teachers: [...state.teachers, action.teacher],
        docs: state.docs.map((d) => (back.has(d.id) ? { ...d, teacherId: back.get(d.id) as string } : d)),
      };
    }
    case 'log':
      return { ...state, activity: logEntry(state, action.entry) };
    case 'clear-activity':
      return { ...state, activity: [] };
    case 'adopt-identity':
      return applyIdentity(state, action.identity);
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
    restoreDoc: (doc: DocumentItem) => void;
    updateDoc: (id: string, patch: Partial<DocumentItem>) => void;
    deleteDoc: (id: string) => void;
    toggleFavorite: (id: string) => void;
    togglePinned: (id: string) => void;
    registerView: (id: string) => void;
    setProgress: (id: string, progress: number) => void;
    addTeacher: (teacher: Omit<Teacher, 'id'>) => string;
    removeTeacher: (id: string, opts?: { reassignTo?: string; docIds?: string[] }) => void;
    restoreTeacher: (teacher: Teacher, docs: { id: string; teacherId: string }[]) => void;
    updateTeacher: (id: string, patch: Partial<Teacher>) => void;
    updateSettings: (patch: Partial<Settings>) => void;
    updateProfile: (patch: Partial<Profile>) => void;
    updateDrive: (patch: Partial<DriveConfig>) => void;
    log: (entry: Omit<ActivityEntry, 'id' | 'at'>) => void;
    reset: () => void;
    restoreSamples: () => void;
    finishOnboarding: () => void;
    adoptIdentity: (identity: Partial<Identity>) => void;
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
      mirrorIdentity(state);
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
      restoreDoc: (doc) => dispatch({ type: 'restore-doc', doc }),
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
      removeTeacher: (id, opts) => dispatch({ type: 'remove-teacher', id, ...opts }),
      restoreTeacher: (teacher, docs) => dispatch({ type: 'restore-teacher', teacher, docs }),
      updateTeacher: (id, patch) => dispatch({ type: 'update-teacher', id, patch }),
      updateSettings: (patch) => dispatch({ type: 'update-settings', patch }),
      updateProfile: (patch) => dispatch({ type: 'update-profile', patch }),
      updateDrive: (patch) => dispatch({ type: 'update-drive', patch }),
      log: (entry) => dispatch({ type: 'log', entry }),
      reset: () => dispatch({ type: 'reset' }),
      restoreSamples: () => dispatch({ type: 'restore-samples' }),
      finishOnboarding: () => dispatch({ type: 'finish-onboarding' }),
      adoptIdentity: (identity) => dispatch({ type: 'adopt-identity', identity }),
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
