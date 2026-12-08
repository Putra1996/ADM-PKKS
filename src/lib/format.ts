/** Small, dependency-free formatting helpers (safe in browsers and in tests). */

const MONTHS_ID = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

export function parseDate(value: string | number | Date | undefined): Date | null {
  if (value === undefined || value === null) return null;
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** "8 Desember 2026" */
export function formatDateLong(value: string | number | Date | undefined): string {
  const d = parseDate(value);
  if (!d) return '—';
  return `${d.getDate()} ${MONTHS_ID[d.getMonth()]} ${d.getFullYear()}`;
}

/** "8 Des 2026" */
export function formatDateShort(value: string | number | Date | undefined): string {
  const d = parseDate(value);
  if (!d) return '—';
  return `${d.getDate()} ${MONTHS_ID[d.getMonth()].slice(0, 3)} ${d.getFullYear()}`;
}

/** ISO string for <time> / JSON-LD. */
export function toIsoDate(value: string | number | Date | undefined): string {
  const d = parseDate(value);
  return d ? d.toISOString() : '';
}

/** "baru saja", "3 jam lalu", "2 hari lalu", then a short date. */
export function formatRelative(value: string | number | Date | undefined, now: Date = new Date()): string {
  const d = parseDate(value);
  if (!d) return '—';
  const diff = now.getTime() - d.getTime();
  if (diff < 0) return formatDateShort(d);
  const sec = Math.floor(diff / 1000);
  if (sec < 60) return 'baru saja';
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min} menit lalu`;
  const hour = Math.floor(min / 60);
  if (hour < 24) return `${hour} jam lalu`;
  const day = Math.floor(hour / 24);
  if (day < 7) return `${day} hari lalu`;
  if (day < 30) return `${Math.floor(day / 7)} minggu lalu`;
  return formatDateShort(d);
}

export function formatBytes(bytes: number | undefined | null): string {
  if (bytes === undefined || bytes === null || !Number.isFinite(bytes) || bytes < 0) return '—';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let v = bytes / 1024;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i += 1;
  }
  const rounded = v >= 100 ? Math.round(v) : Math.round(v * 10) / 10;
  return `${rounded} ${units[i]}`;
}

export function formatNumber(n: number): string {
  return new Intl.NumberFormat('id-ID').format(n);
}

export function pluralId(n: number, word: string, suffix = ''): string {
  return `${formatNumber(n)} ${word}${suffix}`;
}

export function percent(value: number): string {
  const clamped = Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));
  return `${Math.round(clamped * 100)}%`;
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function truncate(text: string, max: number): string {
  if (max <= 1) return text.slice(0, Math.max(0, max));
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}

export function fileKind(fileName: string, mimeType = ''): 'pdf' | 'image' | 'video' | 'link' {
  const mime = mimeType.toLowerCase();
  const name = fileName.toLowerCase();
  if (mime.includes('pdf') || name.endsWith('.pdf')) return 'pdf';
  if (mime.startsWith('image/') || /\.(png|jpe?g|webp|gif|avif|svg)$/.test(name)) return 'image';
  if (mime.startsWith('video/') || /\.(mp4|webm|mov)$/.test(name)) return 'video';
  return 'link';
}
