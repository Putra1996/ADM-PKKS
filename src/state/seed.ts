import type {
  ActivityEntry,
  AppState,
  DocumentItem,
  DriveConfig,
  Profile,
  Settings,
  Teacher,
} from '../lib/types';
import { PERIODE_OPTIONS } from '../lib/types';
import { readJson, writeJson, STORAGE_KEYS } from '../lib/storage';
import { identityOf, mergeIdentity, type Identity } from './identity';

export const STATE_VERSION = 3;

export const TEACHERS: Teacher[] = [
  { id: 't-bambang', name: 'Drs. Bambang Prasetyo, M.Pd.', nip: '19680412 199403 1 004', subject: 'Matematika', role: 'Kepala Sekolah', email: 'bambang.prasetyo@smpn2cilacap.sch.id' },
  { id: 't-rina', name: 'Rina Kusumawardani, S.Pd.', nip: '19850422 201001 2 011', subject: 'IPA', role: 'Guru Ahli Pertama', email: 'rina.k@smpn2cilacap.sch.id' },
  { id: 't-sri', name: 'Sri Wahyuni, S.Pd.', nip: '19710505 199603 2 008', subject: 'Bahasa Indonesia', role: 'Guru Madya', email: 'sri.w@smpn2cilacap.sch.id' },
  { id: 't-hadi', name: 'Hadi Saputra, S.Kom.', nip: '19900115 201903 1 007', subject: 'Informatika', role: 'Guru Ahli Muda', email: 'hadi.s@smpn2cilacap.sch.id' },
];

export const DEFAULT_PROFILE: Profile = {
  schoolName: 'SMP Negeri 2 Cilacap',
  npsn: '20301234',
  kepalaSekolah: 'Drs. Bambang Prasetyo, M.Pd.',
  pengawas: 'Dra. Sri Wahyuni, M.Pd.',
  tahunAjaran: '2025/2026',
  kota: 'Cilacap',
};

export const DEFAULT_DRIVE: DriveConfig = {
  clientId: '',
  apiKey: '',
  folderId: '',
  folderUrl: '',
};

export const DEFAULT_SETTINGS: Settings = {
  theme: 'system',
  readerTheme: 'kertas',
  fontScale: 1,
  pageMode: 'single',
  reduceMotion: false,
  publicBaseUrl: '',
};

const day = 24 * 60 * 60 * 1000;
const now = Date.now();
const iso = (msAgo: number) => new Date(now - msAgo).toISOString();

export function sampleDocs(): DocumentItem[] {
  const base: Omit<DocumentItem, 'id' | 'createdAt' | 'updatedAt'> = {
    title: '',
    category: 'Perencanaan',
    kind: 'pdf',
    description: '',
    tags: [],
    teacherId: 't-bambang',
    periode: PERIODE_OPTIONS[0],
    source: 'sample',
    favorite: false,
    pinned: false,
    views: 0,
  };

  const rows: Array<Partial<DocumentItem> & { title: string }> = [
    {
      title: 'SKP 2026 — Rencana Hasil Kerja Kepala Sekolah',
      category: 'Perencanaan',
      description:
        'Dokumen Sasaran Kinerja Pegawai tahun 2026 berisi lima rencana hasil kerja, indikator, target, dan fokus perilaku kerja kolaboratif.',
      tags: ['SKP', 'RHK', 'perencanaan', '2026'],
      teacherId: 't-bambang',
      url: '/sample/skp-2026-rencana-hasil-kerja.pdf',
      fileName: 'skp-2026-rencana-hasil-kerja.pdf',
      mimeType: 'application/pdf',
      pages: 2,
      sizeLabel: '148 KB',
      pinned: true,
      favorite: true,
      views: 42,
      progress: 0.5,
      createdAt: iso(9 * day),
      updatedAt: iso(2 * day),
      driveFileId: undefined,
    },
    {
      title: 'Panduan Observasi Kelas & Rubrik Praktik Kinerja',
      category: 'Praktik Kinerja',
      description:
        'Panduan delapan sub indikator praktik kinerja, rubrik empat tingkat, alur observasi, dan contoh lembar catatan observasi.',
      tags: ['observasi', 'rubrik', 'praktik kinerja'],
      teacherId: 't-rina',
      url: '/sample/panduan-observasi-kelas-dan-rubrik.pdf',
      fileName: 'panduan-observasi-kelas-dan-rubrik.pdf',
      mimeType: 'application/pdf',
      pages: 3,
      sizeLabel: '186 KB',
      pinned: true,
      views: 68,
      progress: 0.34,
      createdAt: iso(6 * day),
      updatedAt: iso(1 * day),
    },
    {
      title: 'Refleksi Pengembangan Kompetensi Semester 1',
      category: 'Pengembangan Kompetensi',
      description:
        'Refleksi hasil belajar pelatihan kepemimpinan pembelajaran: kegiatan, pembelajaran yang diperoleh, dan dampaknya di sekolah.',
      tags: ['refleksi', 'diklat', 'kepemimpinan'],
      teacherId: 't-bambang',
      url: '/sample/refleksi-pengembangan-kompetensi.pdf',
      fileName: 'refleksi-pengembangan-kompetensi.pdf',
      mimeType: 'application/pdf',
      pages: 1,
      sizeLabel: '96 KB',
      views: 31,
      favorite: true,
      createdAt: iso(4 * day),
      updatedAt: iso(4 * day),
    },
    {
      title: 'Rangkuman Kehadiran Guru — Januari 2026',
      category: 'Dokumen Akuntabilitas',
      kind: 'note',
      description:
        'Rekap kehadiran guru harian beserta catatan izin dan tugas luar. Dokumen akuntabilitas yang diminta saat pengelolaan kinerja.',
      tags: ['kehadiran', 'akuntabilitas'],
      teacherId: 't-sri',
      periode: PERIODE_OPTIONS[1],
      content:
        'REKAP KEHADIRAN GURU — JANUARI 2026\n\n' +
        'Jumlah guru: 32 orang\nHadir penuh: 29 orang (90,6%)\nIzin: 2 orang\nTugas luar: 1 orang\n\n' +
        'Catatan:\n1. Izin sakit dilengkapi surat keterangan dokter.\n2. Tugas luar untuk pendampingan lomba OSN kabupaten.\n' +
        '3. Rekap diverifikasi setiap akhir bulan oleh wakil kepala sekolah bidang kesiswaan.\n\n' +
        'Dokumen ini merupakan dokumen akuntabilitas yang tersedia di satuan pendidikan dan tidak perlu dibuat '
        + 'khusus untuk penilaian kinerja.',
      views: 12,
      createdAt: iso(12 * day),
      updatedAt: iso(5 * day),
    },
    {
      title: 'Bukti Perilaku Kerja BerAKHLAK — Triwulan I',
      category: 'Perilaku Kerja',
      kind: 'image',
      description:
        'Kumpulan dokumentasi kegiatan kolaborasi lintas mapel dan umpan balik pimpinan sebagai bukti perilaku kerja.',
      tags: ['berakhlak', 'kolaboratif', 'bukti'],
      teacherId: 't-hadi',
      url: '/sample/sertifikat-komunitas-belajar.svg',
      fileName: 'bukti-berakhlak.svg',
      mimeType: 'image/svg+xml',
      sizeLabel: '64 KB',
      views: 9,
      createdAt: iso(3 * day),
      updatedAt: iso(3 * day),
    },
    {
      title: 'Folder Drive — Dokumen Akuntabilitas Sekolah',
      category: 'Dokumen Akuntabilitas',
      kind: 'link',
      description:
        'Tautan folder Google Drive berisi kurikulum satuan pendidikan, laporan semester, dan dokumen pendukung lain.',
      tags: ['drive', 'folder', 'kurikulum'],
      teacherId: 't-bambang',
      source: 'url',
      url: 'https://drive.google.com/drive/folders/1AdmPkksContohFolderDokumen',
      views: 24,
      createdAt: iso(20 * day),
      updatedAt: iso(7 * day),
    },
  ];

  return rows.map((row, i) => ({
    ...base,
    id: `sample-${i + 1}`,
    ...row,
  })) as DocumentItem[];
}

export function seedActivity(docs: DocumentItem[]): ActivityEntry[] {
  return [
    { id: 'a1', at: iso(2 * 60 * 60 * 1000), kind: 'read', message: 'Membuka “Panduan Observasi Kelas & Rubrik Praktik Kinerja”', docId: docs[1]?.id },
    { id: 'a2', at: iso(6 * 60 * 60 * 1000), kind: 'qr', message: 'Akses cepat lewat kode QR pada papan pengumuman sekolah' },
    { id: 'a3', at: iso(1 * day), kind: 'add', message: 'Menambahkan dokumen “Refleksi Pengembangan Kompetensi Semester 1”', docId: docs[2]?.id },
    { id: 'a4', at: iso(2 * day), kind: 'settings', message: 'Memperbarui profil satuan pendidikan' },
  ];
}

export function defaultState(): AppState {
  const docs = sampleDocs();
  return {
    version: STATE_VERSION,
    profile: DEFAULT_PROFILE,
    docs,
    teachers: TEACHERS,
    activity: seedActivity(docs),
    drive: DEFAULT_DRIVE,
    settings: DEFAULT_SETTINGS,
    // First run asks nothing up front: the archive is readable immediately and
    // the school identity is confirmed from Pengaturan or the welcome card.
    onboarded: true,
  };
}

export function isAppState(value: unknown): value is AppState {
  if (!value || typeof value !== 'object') return false;
  const v = value as Partial<AppState>;
  return (
    Array.isArray(v.docs) &&
    Array.isArray(v.teachers) &&
    typeof v.profile === 'object' &&
    v.profile !== null &&
    typeof v.settings === 'object' &&
    v.settings !== null
  );
}

/** Merge a persisted payload with defaults so new fields never come back undefined. */
export function migrate(raw: AppState): AppState {
  const fresh = defaultState();
  return {
    ...fresh,
    ...raw,
    version: STATE_VERSION,
    profile: { ...fresh.profile, ...raw.profile },
    settings: { ...fresh.settings, ...raw.settings },
    drive: { ...fresh.drive, ...(raw.drive ?? {}) },
    // An empty list is a real choice (all teachers deleted) — only a missing or
    // malformed list falls back to the defaults.
    teachers: Array.isArray(raw.teachers) ? raw.teachers : fresh.teachers,
    activity: Array.isArray(raw.activity) ? raw.activity.slice(0, 60) : [],
    docs: (raw.docs ?? []).map((d) => {
      const teachers = Array.isArray(raw.teachers) ? raw.teachers : fresh.teachers;
      const owner = d.teacherName?.trim() || teachers.find((t) => t.id === d.teacherId)?.name;
      return {
        ...d,
        tags: Array.isArray(d.tags) ? d.tags : [],
        favorite: Boolean(d.favorite),
        pinned: Boolean(d.pinned),
        views: Number(d.views) || 0,
        teacherName: owner || undefined,
      };
    }),
  };
}

/**
 * A device that never opened this site before.
 *
 * There is no account and no server, so nothing can be handed down; but the
 * school identity was mirrored to localStorage by the first visit/scan on this
 * device, and a shared QR link can carry it too. Using it means a scan never
 * drops the visitor back onto "atur nama sekolah".
 */
export function loadState(identity?: Partial<Identity>): AppState {
  // A cached copy of the shared archive wins over the private local edits: it
  // is what the school published, and it keeps a fresh device from showing
  // sample data when the real archive is already known.
  const snapshot = readJson<{ state?: AppState } | null>(STORAGE_KEYS.snapshot, null);
  const raw =
    snapshot?.state && isAppState(snapshot.state)
      ? (snapshot.state as AppState)
      : readJson<AppState>(STORAGE_KEYS.state, defaultState(), isAppState);
  const mirrored = readJson<Partial<Identity> | null>(STORAGE_KEYS.identity, null);
  const seed = identity || mirrored ? mergeIdentity(defaultState().profile, { ...mirrored, ...identity }) : null;
  try {
    const state = migrate(raw);
    if (!seed) return state;
    const profile = mergeIdentity(state.profile, seed);
    return { ...state, profile, onboarded: state.onboarded || Boolean(profile.schoolName?.trim()) };
  } catch {
    const fresh = defaultState();
    return seed ? { ...fresh, profile: mergeIdentity(fresh.profile, seed) } : fresh;
  }
}

/** Remember the identity of this deployment on this device. */
export function rememberIdentity(state: AppState): void {
  if (state.profile.schoolName?.trim()) writeJson(STORAGE_KEYS.identity, identityOf(state.profile));
}

export function saveState(state: AppState): boolean {
  return writeJson(STORAGE_KEYS.state, state);
}
