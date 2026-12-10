/**
 * Google Drive helpers: link parsing, embed URLs, folder listing via the
 * Drive v3 REST API (API key for public folders, OAuth token for private
 * folders), and thumbnail fallbacks.
 *
 * No secrets are ever stored here; the API key/Client ID are supplied by the
 * school admin in Settings and kept only in the browser's localStorage.
 */

export type DriveViewMode = 'reader' | 'preview';

export interface ParsedDriveLink {
  fileId: string;
  /** Canonical "open in Drive" URL. */
  openUrl: string;
  kind: 'file' | 'folder' | 'unknown';
}

const DRIVE_FILE_PATTERNS = [
  /\/file\/d\/([A-Za-z0-9_-]{10,})/,
  /[?&]id=([A-Za-z0-9_-]{10,})/,
  /\/document\/d\/([A-Za-z0-9_-]{10,})/,
  /\/spreadsheets\/d\/([A-Za-z0-9_-]{10,})/,
  /\/presentation\/d\/([A-Za-z0-9_-]{10,})/,
  /^([A-Za-z0-9_-]{20,})$/,
];

const FOLDER_PATTERNS = [/\/folders\/([A-Za-z0-9_-]{10,})/, /[?&]folderId=([A-Za-z0-9_-]{10,})/];

/** Extract a Drive file/folder id from any common Google Drive/Sheets/Slides link. */
export function parseDriveLink(input: string): ParsedDriveLink | null {
  const raw = (input || '').trim();
  if (!raw) return null;
  for (const re of FOLDER_PATTERNS) {
    const m = raw.match(re);
    if (m) {
      return {
        fileId: m[1],
        openUrl: `https://drive.google.com/drive/folders/${m[1]}`,
        kind: 'folder',
      };
    }
  }
  for (const re of DRIVE_FILE_PATTERNS) {
    const m = raw.match(re);
    if (m) {
      const id = m[1];
      return { fileId: id, openUrl: `https://drive.google.com/file/d/${id}/view`, kind: 'file' };
    }
  }
  return null;
}

/**
 * Google's official preview embed. Works for any file the viewer can access
 * (public link or signed-in account) and renders PDFs page by page.
 */
export function drivePreviewUrl(fileId: string, opts: { page?: number } = {}): string {
  const base = `https://drive.google.com/file/d/${encodeURIComponent(fileId)}/preview`;
  return opts.page && opts.page > 1 ? `${base}#page=${opts.page}` : base;
}

/** CORS-readable Drive API URL used by PDF.js/images in the guest reader. */
export function driveApiContentUrl(fileId: string, apiKey?: string, googleNative = false): string {
  const suffix = googleNative ? '/export' : '';
  const url = new URL(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}${suffix}`);
  if (googleNative) url.searchParams.set('mimeType', 'application/pdf');
  else url.searchParams.set('alt', 'media');
  if (apiKey) url.searchParams.set('key', apiKey);
  return url.toString();
}

/** Direct content URL — only valid when the file is shared "anyone with link". */
export function driveDirectUrl(fileId: string): string {
  return `https://drive.google.com/uc?export=download&id=${encodeURIComponent(fileId)}`;
}

export function driveThumbUrl(fileId: string, width = 640): string {
  return `https://drive.google.com/thumbnail?id=${encodeURIComponent(fileId)}&sz=w${Math.max(
    120,
    Math.round(width),
  )}`;
}

export function driveFolderUrl(folderId: string): string {
  return `https://drive.google.com/drive/folders/${encodeURIComponent(folderId)}`;
}

/** True when a URL can be embedded in an iframe (Drive/Docs previews). */
export function isEmbeddable(url: string | undefined): boolean {
  if (!url) return false;
  return /^https:\/\/(drive|docs)\.google\.com\//.test(url) || /\.pdf($|\?)/i.test(url);
}

/** Build a human friendly Drive folder link from an arbitrary pasted value. */
export function normalizeFolderInput(input: string): { folderId: string; folderUrl: string } | null {
  const parsed = parseDriveLink(input);
  if (!parsed) return null;
  if (parsed.kind === 'folder') return { folderId: parsed.fileId, folderUrl: parsed.openUrl };
  // Allow pasting a file link that sits inside a folder: we still record the id.
  return { folderId: parsed.fileId, folderUrl: driveFolderUrl(parsed.fileId) };
}

/* ------------------------------------------------------------------ */
/* Drive API                                                           */
/* ------------------------------------------------------------------ */

export interface DriveApiFile {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime?: string;
  size?: string;
  webViewLink?: string;
  thumbnailLink?: string;
  owners?: { displayName?: string; emailAddress?: string }[];
}

export class DriveError extends Error {
  code: 'no-key' | 'auth' | 'network' | 'permission' | 'unknown';
  constructor(message: string, code: DriveError['code'] = 'unknown') {
    super(message);
    this.name = 'DriveError';
    this.code = code;
  }
}

const FOLDER_MIME = 'application/vnd.google-apps.folder';
const DRIVE_API = 'https://www.googleapis.com/drive/v3/files';

export interface ListFilesOptions {
  folderId: string;
  apiKey: string;
  accessToken?: string;
  pageToken?: string;
  pageSize?: number;
  signal?: AbortSignal;
  fetchImpl?: typeof fetch;
}

export interface ListFilesResult {
  files: DriveApiFile[];
  nextPageToken?: string;
}

/**
 * List the direct children of a Drive folder.
 * Sends the key as a query parameter (required by the API) or as an OAuth
 * bearer token, whichever the caller provides.
 */
export async function listDriveFolder(options: ListFilesOptions): Promise<ListFilesResult> {
  const { folderId, apiKey, accessToken, pageToken, pageSize = 200, signal, fetchImpl } = options;
  if (!folderId) throw new DriveError('Folder ID Drive belum diisi.', 'no-key');
  if (!apiKey && !accessToken) throw new DriveError('API key atau koneksi Drive belum diatur.', 'no-key');

  const params = new URLSearchParams({
    q: `'${folderId.replace(/'/g, "\\'")}' in parents and trashed = false`,
    fields: 'nextPageToken, files(id,name,mimeType,modifiedTime,size,webViewLink,thumbnailLink,owners)',
    orderBy: 'name_natural',
    pageSize: String(Math.min(1000, Math.max(1, pageSize))),
    supportsAllDrives: 'true',
    includeItemsFromAllDrives: 'true',
  });
  if (pageToken) params.set('pageToken', pageToken);
  if (apiKey) params.set('key', apiKey);

  let res: Response;
  try {
    res = await (fetchImpl ?? fetch)(`${DRIVE_API}?${params.toString()}`, {
      headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined,
      signal,
    });
  } catch (err) {
    // Abort signals come back as DOMException in browsers and as plain errors
    // in some environments — detect both so callers can cancel cleanly.
    if (err && typeof err === 'object' && 'name' in err && (err as { name?: string }).name === 'AbortError') {
      throw err;
    }
    throw new DriveError('Tidak dapat menghubungi Google Drive. Periksa koneksi internet.', 'network');
  }

  if (res.status === 401 || res.status === 403) {
    throw new DriveError(
      'Akses Drive ditolak. Pastikan folder dibagikan "Siapa saja yang memiliki link" atau hubungkan ulang akun.',
      res.status === 401 ? 'auth' : 'permission',
    );
  }
  if (res.status === 404) {
    throw new DriveError('Folder Drive tidak ditemukan. Periksa kembali ID folder.', 'permission');
  }
  if (!res.ok) {
    throw new DriveError(`Google Drive mengembalikan kesalahan (${res.status}).`, 'unknown');
  }

  const data = (await res.json()) as { files?: DriveApiFile[]; nextPageToken?: string };
  return { files: data.files ?? [], nextPageToken: data.nextPageToken };
}

/** Iterate every page of a folder, with a hard safety cap. */
export async function listAllDriveFiles(
  options: Omit<ListFilesOptions, 'pageToken'> & { maxFiles?: number },
): Promise<DriveApiFile[]> {
  const { maxFiles = 500, ...rest } = options;
  const all: DriveApiFile[] = [];
  let pageToken: string | undefined;
  const seen = new Set<string>();
  do {
    const page = await listDriveFolder({ ...rest, pageToken });
    for (const f of page.files) {
      if (seen.has(f.id)) continue;
      seen.add(f.id);
      all.push(f);
      if (all.length >= maxFiles) return all;
    }
    pageToken = page.nextPageToken;
  } while (pageToken);
  return all;
}

/** Suggested category from a file name, used when importing a folder. */
export function guessCategoryFromName(name: string): string {
  const n = name.toLowerCase();
  if (/skp|rencana|rk|perencanaan/.test(n)) return 'Perencanaan';
  if (/observasi|rubrik|praktik|kelas/.test(n)) return 'Praktik Kinerja';
  if (/sertifikat|refleksi|pelatihan|diklat|webinar/.test(n)) return 'Pengembangan Kompetensi';
  if (/berakhlak|perilaku|umpan/.test(n)) return 'Perilaku Kerja';
  if (/kurikulum|kehadiran|laporan|akuntabilitas/.test(n)) return 'Dokumen Akuntabilitas';
  return 'Lainnya';
}

export function isFolderMime(mimeType: string): boolean {
  return mimeType === FOLDER_MIME;
}

/**
 * Kind of document an imported Drive file becomes.
 *
 * Google renders PDFs, Office files and images in its previewer page by page,
 * so those keep the book view. Archives and binaries (ZIP, RAR, APK…) cannot be
 * previewed and are stored as plain links instead of promising an empty reader.
 */
export function driveDocKind(mimeType: string, name: string): 'pdf' | 'image' | 'video' | 'link' {
  const m = mimeType.toLowerCase();
  const n = name.toLowerCase();
  if (/\.(zip|rar|7z|tar|gz|bz2|exe|apk|iso|dmg)$/.test(n)) return 'link';
  if (m === 'application/pdf' || n.endsWith('.pdf')) return 'pdf';
  if (m.startsWith('image/') || /\.(png|jpe?g|webp|gif)$/.test(n)) return 'image';
  if (m.startsWith('video/') || /\.(mp4|webm|mov)$/.test(n)) return 'video';
  if (
    m === 'application/msword' ||
    m === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
    m === 'application/vnd.ms-excel' ||
    m === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' ||
    m === 'application/vnd.ms-powerpoint' ||
    m === 'application/vnd.openxmlformats-officedocument.presentationml.presentation' ||
    m.startsWith('application/vnd.google-apps.')
  ) {
    return 'pdf'; // dibaca sebagai buku lewat pratinjau halaman Google
  }
  if (/\.(docx?|xlsx?|pptx?)$/.test(n)) return 'pdf';
  return 'link';
}

/**
 * Upload a document to Drive and make it readable by visitors with the school
 * link. This token is short-lived and requested by the admin in-browser; no
 * OAuth client secret is involved.
 */
export async function uploadDriveFileForVisitors(
  file: File,
  accessToken: string,
  folderId?: string,
  fetchImpl: typeof fetch = fetch,
): Promise<{ id: string; fellBackToRoot: boolean }> {
  const upload = async (parentId?: string): Promise<Response> => {
    const form = new FormData();
    form.append(
      'metadata',
      new Blob(
        [JSON.stringify({ name: file.name, mimeType: file.type || 'application/octet-stream', ...(parentId ? { parents: [parentId] } : {}) })],
        { type: 'application/json' },
      ),
      'metadata.json',
    );
    form.append('file', file, file.name);
    return fetchImpl('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id', {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}` },
      body: form,
    });
  };

  let response = await upload(folderId);
  let fellBackToRoot = false;
  if (!response.ok && folderId && (response.status === 403 || response.status === 404)) {
    response = await upload();
    fellBackToRoot = true;
  }
  if (!response.ok) {
    throw new DriveError(
      response.status === 401 || response.status === 403
        ? 'Google Drive menolak unggahan. Hubungkan ulang akun pengelola dan pastikan izin Drive aktif.'
        : `Google Drive gagal mengunggah dokumen (${response.status}).`,
      response.status === 401 || response.status === 403 ? 'permission' : 'unknown',
    );
  }
  const data = (await response.json().catch(() => ({}))) as { id?: string };
  if (!data.id) throw new DriveError('Drive tidak mengembalikan ID dokumen.', 'unknown');

  const permission = await fetchImpl(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(data.id)}/permissions?fields=id`,
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'anyone', role: 'reader' }),
    },
  );
  if (!permission.ok) {
    throw new DriveError(
      `Berkas sudah terunggah ke Drive, tetapi akses pengunjung gagal diaktifkan (${permission.status}). Ubah Akses umum berkas menjadi “Siapa saja yang memiliki link — Pelihat” di Google Drive.`,
      'permission',
    );
  }
  return { id: data.id, fellBackToRoot };
}

/** Human label for the Google native mime types. */
export function mimeLabel(mimeType = ''): string {
  const map: Record<string, string> = {
    'application/pdf': 'PDF',
    'application/vnd.google-apps.document': 'Google Docs',
    'application/vnd.google-apps.spreadsheet': 'Google Sheets',
    'application/vnd.google-apps.presentation': 'Google Slides',
    'application/vnd.google-apps.folder': 'Folder',
    'image/png': 'Gambar',
    'image/jpeg': 'Gambar',
  };
  if (map[mimeType]) return map[mimeType];
  if (mimeType.startsWith('image/')) return 'Gambar';
  if (mimeType.startsWith('video/')) return 'Video';
  if (mimeType.startsWith('application/')) return mimeType.split('/')[1].toUpperCase();
  return 'Dokumen';
}
