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

/**
 * Versi skema data.
 *
 * Naik ke 4 saat data contoh diganti total dengan data SD Negeri Klumprit 04:
 * peningkatan versi membuat perangkat yang masih menyimpan data contoh sekolah
 * lama dimigrasi ulang, bukan menampilkan sisa data Cilacap-SMP.
 */
export const STATE_VERSION = 4;

/** Id guru dari data contoh lama (SMP Negeri 2 Cilacap) — dipakai saat migrasi. */
const LEGACY_SEED_TEACHER_IDS = new Set(['t-bambang', 't-rina', 't-sri', 't-hadi']);

/** Nama sekolah pada data contoh lama; tidak boleh muncul lagi di aplikasi. */
const LEGACY_SCHOOL_NAME = 'SMP Negeri 2 Cilacap';

const day = 24 * 60 * 60 * 1000;
const now = Date.now();
const iso = (msAgo: number) => new Date(now - msAgo).toISOString();

/**
 * Pendidik & tenaga kependidikan SD Negeri Klumprit 04 (NPSN 20301194).
 *
 * Nama diambil dari daftar PTK Dapodik sekolah. NIP/NUPTK belum diisi karena
 * data resmi tidak dipublikasikan — lengkapi di Pengaturan → Guru.
 */
export const TEACHERS: Teacher[] = [
  { id: 't-aswadi', name: 'Aswadi', nip: '', subject: 'Kepala Sekolah', role: 'Kepala Sekolah' },
  { id: 't-nanik', name: 'Nanik Haryanti', nip: '', subject: 'Guru Kelas', role: 'Guru Kelas' },
  { id: 't-yuli', name: 'Yuli Astuti', nip: '', subject: 'Guru Kelas', role: 'Guru Kelas' },
  { id: 't-munawaroh', name: 'Siti Munawaroh', nip: '', subject: 'Guru Kelas', role: 'Guru Kelas' },
  { id: 't-azizah', name: 'Siti Nur Azizah', nip: '', subject: 'Guru Kelas', role: 'Guru Kelas' },
  { id: 't-julaihah', name: 'Siti Julaihah', nip: '', subject: 'Guru Kelas', role: 'Guru Kelas' },
  { id: 't-sarikun', name: 'Sarikun', nip: '', subject: 'Guru Penjasorkes', role: 'Guru Mata Pelajaran' },
  { id: 't-pura', name: 'Pura Hutama Putra', nip: '', subject: 'Guru Kelas', role: 'Guru Kelas' },
  { id: 't-meliana', name: "Meliana Lu'lu'atun Dewi", nip: '', subject: 'Guru Kelas', role: 'Guru Kelas' },
];

export const DEFAULT_PROFILE: Profile = {
  // Identitas sesuai Dapodik (referensi.data.kemendikdasmen.go.id, NPSN 20301194).
  schoolName: 'SD Negeri Klumprit 04',
  npsn: '20301194',
  kepalaSekolah: 'Aswadi',
  // Nama pengawas belum tercatat di data referensi publik.
  pengawas: '',
  tahunAjaran: '2026/2027',
  kota: 'Kabupaten Cilacap',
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

/**
 * Arsip contoh milik SD Negeri Klumprit 04.
 *
 * Semua dokumen di sini memakai guru sekolah ini (lihat TEACHERS) dan contoh
 * isi generik — tidak ada lagi data sekolah lain.
 */
export function sampleDocs(): DocumentItem[] {
  const base: Omit<DocumentItem, 'id' | 'createdAt' | 'updatedAt'> = {
    title: '',
    category: 'Perencanaan',
    kind: 'pdf',
    description: '',
    tags: [],
    teacherId: 't-aswadi',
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
      teacherId: 't-aswadi',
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
      teacherId: 't-nanik',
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
      teacherId: 't-aswadi',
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
      teacherId: 't-yuli',
      periode: PERIODE_OPTIONS[1],
      content:
        'REKAP KEHADIRAN GURU — JANUARI 2026\n\n' +
        'SD Negeri Klumprit 04 — NPSN 20301194\n' +
        'Jumlah guru: 9 orang (1 kepala sekolah, 8 guru)\nHadir penuh: 8 orang (88,9%)\n' +
        'Izin: 1 orang\nTugas luar: 0 orang\n\n' +
        'Catatan:\n1. Izin sakit dilengkapi surat keterangan dokter.\n' +
        '2. Rekap diverifikasi setiap akhir bulan oleh kepala sekolah.\n\n' +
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
      teacherId: 't-sarikun',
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
      teacherId: 't-aswadi',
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

export function seedActivity(_docs: DocumentItem[]): ActivityEntry[] {
  return [];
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

/**
 * Apakah arsip lokal ini masih "belum pernah diisi".
 *
 * Perangkat baru (HP pengawas, jendela samaran) menyimpan arsip contoh pada
 * pemakaian pertama. Tanpa pemeriksaan ini, perangkat tersebut dianggap punya
 * editan lokal dan arsip sekolah tidak pernah diambil dari server.
 */
export function isPristine(state: AppState): boolean {
  const sampleIds = new Set(sampleDocs().map((d) => d.id));
  const docs = state.docs ?? [];
  // Aktivitas contoh hanya berisi pembacaan; 'add'/'import' berarti sudah diisi.
  const activityAsli = (state.activity ?? []).every((a) => a.kind === 'read' || a.kind === 'settings' || a.kind === 'qr');
  return docs.every((d) => sampleIds.has(d.id)) && activityAsli && !state.profile.npsn?.includes('—');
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
  const fromLegacySeed = Number(raw.version) < 4;
  // Arsip contoh lama tidak dipaksakan ke sekolah ini: dokumen contoh sekolah
  // lain dibuang, sedangkan dokumen yang benar-benar diunggah pengguna dipertahankan.
  const keepDoc = (d: DocumentItem) =>
    !fromLegacySeed || (d.source !== 'sample' && !LEGACY_SEED_TEACHER_IDS.has(d.teacherId));
  const docs = (Array.isArray(raw.docs) ? raw.docs : []).filter(keepDoc);
  const rawTeachers = Array.isArray(raw.teachers) ? raw.teachers : null;
  const teachers = rawTeachers
    ? rawTeachers.filter((t) => !(fromLegacySeed && LEGACY_SEED_TEACHER_IDS.has(t.id)))
    : fresh.teachers;
  const profile = { ...fresh.profile, ...raw.profile };
  if (fromLegacySeed && profile.schoolName?.trim() === LEGACY_SCHOOL_NAME) {
    profile.schoolName = fresh.profile.schoolName;
    profile.npsn = fresh.profile.npsn;
  }
  return {
    ...fresh,
    ...raw,
    version: STATE_VERSION,
    profile,
    settings: { ...fresh.settings, ...raw.settings },
    drive: { ...fresh.drive, ...(raw.drive ?? {}) },
    // An empty list is a real choice (all teachers deleted) — only a missing or
    // malformed list falls back to the defaults.
    teachers,
    activity: Array.isArray(raw.activity) ? raw.activity.slice(0, 60) : [],
    docs: docs.map((d) => {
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
