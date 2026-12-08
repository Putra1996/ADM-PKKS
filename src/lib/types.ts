/** Domain types for the ADM PKKS digital archive. */

export const CATEGORIES = [
  'Perencanaan',
  'Praktik Kinerja',
  'Pengembangan Kompetensi',
  'Perilaku Kerja',
  'Dokumen Akuntabilitas',
  'Lainnya',
] as const;

export type Category = (typeof CATEGORIES)[number];

export const PERIODE_OPTIONS = [
  '2026 - Semester 1',
  '2026 - Semester 2',
  '2025 - Semester 1',
  '2025 - Semester 2',
] as const;

export type DocKind = 'pdf' | 'image' | 'link' | 'note' | 'video';

export type DocSource = 'drive' | 'local' | 'url' | 'sample' | 'note';

export interface Teacher {
  id: string;
  name: string;
  nip: string;
  subject: string;
  role: string;
  email?: string;
}

export interface DocumentItem {
  id: string;
  title: string;
  category: Category;
  kind: DocKind;
  description: string;
  tags: string[];
  teacherId: string;
  /**
   * Snapshot of the owner name.
   *
   * Kept so a document still shows who owns it after the teacher is removed
   * from the list (or after a backup is restored on another device).
   */
  teacherName?: string;
  periode: string;
  source: DocSource;
  /** Google Drive file id, when the document lives in Drive. */
  driveFileId?: string;
  /** Public/app-usable URL (Drive preview, direct PDF, image, or external link). */
  url?: string;
  mimeType?: string;
  fileName?: string;
  sizeLabel?: string;
  pages?: number;
  /** Inline text content for `note` documents. */
  content?: string;
  /** Key of the locally uploaded file in IndexedDB (see lib/blobStore). */
  blobKey?: string;
  createdAt: string;
  updatedAt: string;
  favorite: boolean;
  pinned: boolean;
  views: number;
  /** Reading progress, 0..1, stored per document. */
  progress?: number;
  /** Last page opened in book mode. */
  readerPage?: number;
}

export interface ActivityEntry {
  id: string;
  at: string;
  kind: 'add' | 'read' | 'qr' | 'settings' | 'import' | 'delete' | 'drive';
  message: string;
  docId?: string;
}

export interface DriveConfig {
  clientId: string;
  apiKey: string;
  folderId: string;
  folderUrl: string;
  connectedEmail?: string;
  connectedAt?: string;
}

export interface Profile {
  schoolName: string;
  npsn: string;
  kepalaSekolah: string;
  pengawas: string;
  tahunAjaran: string;
  kota: string;
}

export interface Settings {
  theme: 'light' | 'dark' | 'system';
  readerTheme: 'kertas' | 'terang' | 'gelap' | 'senja';
  fontScale: number;
  pageMode: 'single' | 'spread';
  reduceMotion: boolean;
  publicBaseUrl: string;
}

export interface AppState {
  version: number;
  profile: Profile;
  docs: DocumentItem[];
  teachers: Teacher[];
  activity: ActivityEntry[];
  drive: DriveConfig;
  settings: Settings;
  onboarded: boolean;
}

export const COMPLETENESS_MAP: Record<Category, string[]> = {
  Perencanaan: ['SKP', 'Rencana Hasil Kerja'],
  'Praktik Kinerja': ['Observasi Kelas', 'Rubrik'],
  'Pengembangan Kompetensi': ['Refleksi', 'Sertifikat'],
  'Perilaku Kerja': ['BerAKHLAK', 'Umpan Balik'],
  'Dokumen Akuntabilitas': ['Kurikulum', 'Kehadiran'],
  Lainnya: [],
};

export const CATEGORY_META: Record<
  Category,
  { icon: string; color: string; tint: string; blurb: string }
> = {
  Perencanaan: {
    icon: 'target',
    color: '#0f766e',
    tint: 'rgba(15,118,110,.12)',
    blurb: 'SKP, rencana hasil kerja, dan dokumen perencanaan kinerja.',
  },
  'Praktik Kinerja': {
    icon: 'eye',
    color: '#2563eb',
    tint: 'rgba(37,99,235,.12)',
    blurb: 'Dokumen observasi kelas, rubrik penilaian, dan tindak lanjut.',
  },
  'Pengembangan Kompetensi': {
    icon: 'spark',
    color: '#7c3aed',
    tint: 'rgba(124,58,237,.12)',
    blurb: 'Refleksi belajar, sertifikat, dan inspirasi pengembangan diri.',
  },
  'Perilaku Kerja': {
    icon: 'heart',
    color: '#db2777',
    tint: 'rgba(219,39,119,.12)',
    blurb: 'Bukti perilaku BerAKHLAK dan umpan balik pimpinan.',
  },
  'Dokumen Akuntabilitas': {
    icon: 'folder',
    color: '#d97706',
    tint: 'rgba(217,119,6,.14)',
    blurb: 'Kurikulum satuan pendidikan, kehadiran guru, dan laporan.',
  },
  Lainnya: {
    icon: 'layers',
    color: '#64748b',
    tint: 'rgba(100,116,139,.12)',
    blurb: 'Dokumen pendukung lain di luar kategori utama PKKS.',
  },
};
