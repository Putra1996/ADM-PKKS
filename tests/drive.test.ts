import { describe, expect, it, vi } from 'vitest';
import {
  parseDriveLink,
  drivePreviewUrl,
  driveDirectUrl,
  driveThumbUrl,
  normalizeFolderInput,
  guessCategoryFromName,
  driveDocKind,
  isFolderMime,
  mimeLabel,
  isEmbeddable,
  driveApiContentUrl,
  uploadDriveFileForVisitors,
} from '../src/lib/drive';

describe('parseDriveLink', () => {
  it('reads a standard /file/d/ link', () => {
    const parsed = parseDriveLink('https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz12345/view?usp=sharing');
    expect(parsed).toEqual({
      fileId: '1AbCdEfGhIjKlMnOpQrStUvWxYz12345',
      openUrl: 'https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz12345/view',
      kind: 'file',
    });
  });

  it('reads an open?id= link', () => {
    expect(parseDriveLink('https://drive.google.com/open?id=1AbCdEfGhIjKlMnOpQrStUv')?.fileId).toBe(
      '1AbCdEfGhIjKlMnOpQrStUv',
    );
  });

  it('reads Docs, Sheets and Slides links', () => {
    expect(parseDriveLink('https://docs.google.com/document/d/1DocIdAbCdEfGhIjKlMn/edit')?.fileId).toBe('1DocIdAbCdEfGhIjKlMn');
    expect(parseDriveLink('https://docs.google.com/spreadsheets/d/1SheetIdAbCdEfGhIjKl/edit#gid=0')?.fileId).toBe(
      '1SheetIdAbCdEfGhIjKl',
    );
    expect(parseDriveLink('https://docs.google.com/presentation/d/1SlidesIdAbCdEfGhIjKl/edit')?.fileId).toBe(
      '1SlidesIdAbCdEfGhIjKl',
    );
  });

  it('detects folders', () => {
    const parsed = parseDriveLink('https://drive.google.com/drive/folders/1FolderAbCdEfGhIjKlMn?usp=drive_link');
    expect(parsed?.kind).toBe('folder');
    expect(parsed?.fileId).toBe('1FolderAbCdEfGhIjKlMn');
  });

  it('accepts a bare id', () => {
    expect(parseDriveLink('1AbCdEfGhIjKlMnOpQrStUvWxYz')?.fileId).toBe('1AbCdEfGhIjKlMnOpQrStUvWxYz');
  });

  it('rejects empty or unrelated input', () => {
    expect(parseDriveLink('')).toBeNull();
    expect(parseDriveLink('   ')).toBeNull();
    expect(parseDriveLink('https://example.com/document')).toBeNull();
    expect(parseDriveLink('short')).toBeNull();
  });

  it('never throws on malformed input', () => {
    const junk = ['%%%', 'https://drive.google.com/file/d/', '?id=', '\\u0000'];
    for (const j of junk) {
      expect(() => parseDriveLink(j)).not.toThrow();
    }
  });
});

describe('Drive URLs', () => {
  it('builds an embeddable preview URL', () => {
    const url = drivePreviewUrl('abc123');
    expect(url).toBe('https://drive.google.com/file/d/abc123/preview');
    expect(isEmbeddable(url)).toBe(true);
  });

  it('appends a page anchor when requested', () => {
    expect(drivePreviewUrl('abc123', { page: 3 })).toContain('#page=3');
    expect(drivePreviewUrl('abc123', { page: 1 })).not.toContain('#page');
  });

  it('builds direct download and thumbnail URLs', () => {
    expect(driveDirectUrl('abc123')).toBe('https://drive.google.com/uc?export=download&id=abc123');
    expect(driveThumbUrl('abc123', 400)).toBe('https://drive.google.com/thumbnail?id=abc123&sz=w400');
    expect(driveThumbUrl('abc123', 10)).toContain('sz=w120');
  });

  it('escapes ids in URLs', () => {
    expect(drivePreviewUrl('a b/c')).toBe('https://drive.google.com/file/d/a%20b%2Fc/preview');
  });
});

describe('normalizeFolderInput', () => {
  it('normalizes a folder link', () => {
    expect(normalizeFolderInput('https://drive.google.com/drive/folders/1FolderABC')).toEqual({
      folderId: '1FolderABC',
      folderUrl: 'https://drive.google.com/drive/folders/1FolderABC',
    });
  });

  it('returns null for invalid input', () => {
    expect(normalizeFolderInput('nope')).toBeNull();
  });
});

describe('metadata helpers', () => {
  it('guesses categories from file names', () => {
    expect(guessCategoryFromName('SKP 2026 Bambang.pdf')).toBe('Perencanaan');
    expect(guessCategoryFromName('Rubrik Observasi Kelas.pdf')).toBe('Praktik Kinerja');
    expect(guessCategoryFromName('Sertifikat Webinar.pdf')).toBe('Pengembangan Kompetensi');
    expect(guessCategoryFromName('Bukti BerAKHLAK.pdf')).toBe('Perilaku Kerja');
    expect(guessCategoryFromName('Kurikulum Satuan Pendidikan.pdf')).toBe('Dokumen Akuntabilitas');
    expect(guessCategoryFromName('catatan rapat.pdf')).toBe('Lainnya');
  });

  it('maps mime types to kinds', () => {
    expect(driveDocKind('application/pdf', 'x')).toBe('pdf');
    expect(driveDocKind('image/png', 'x')).toBe('image');
    expect(driveDocKind('video/mp4', 'x')).toBe('video');
    expect(driveDocKind('text/plain', 'notes.pdf')).toBe('pdf');
    expect(driveDocKind('text/plain', 'readme.txt')).toBe('link');
  });

  it('detects folders and labels mime types', () => {
    expect(isFolderMime('application/vnd.google-apps.folder')).toBe(true);
    expect(isFolderMime('application/pdf')).toBe(false);
    expect(mimeLabel('application/pdf')).toBe('PDF');
    expect(mimeLabel('application/vnd.google-apps.document')).toBe('Google Docs');
    expect(mimeLabel('image/jpeg')).toBe('Gambar');
    expect(mimeLabel('')).toBe('Dokumen');
  });

  it('only treats Google and PDF URLs as embeddable', () => {
    expect(isEmbeddable('https://example.com/file.pdf')).toBe(true);
    expect(isEmbeddable('https://example.com/page')).toBe(false);
    expect(isEmbeddable(undefined)).toBe(false);
  });
});


describe('Konten Drive untuk tamu', () => {
  it('membangun URL konten CORS dengan API key dan export Google Docs ke PDF', () => {
    const media = new URL(driveApiContentUrl('file-123', 'AIzaKey'));
    expect(media.searchParams.get('alt')).toBe('media');
    expect(media.searchParams.get('key')).toBe('AIzaKey');
    const exported = new URL(driveApiContentUrl('doc-123', 'AIzaKey', true));
    expect(exported.pathname).toContain('/doc-123/export');
    expect(exported.searchParams.get('mimeType')).toBe('application/pdf');
  });

  it('mengunggah ke Drive lalu membuat izin publik baca-saja', async () => {
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    const fetchImpl = vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({ url, init });
      return new Response(JSON.stringify({ id: 'guest-file-123' }), { status: 200 });
    });
    const file = new File(['sample pdf'], 'contoh.pdf', { type: 'application/pdf' });
    const uploaded = await uploadDriveFileForVisitors(file, 'ya29.token', 'folder-123', fetchImpl as unknown as typeof fetch);
    expect(uploaded).toEqual({ id: 'guest-file-123', fellBackToRoot: false });
    expect(calls).toHaveLength(2);
    expect(calls[0].init?.method).toBe('POST');
    expect((calls[0].init?.headers as Record<string, string>).Authorization).toBe('Bearer ya29.token');
    expect(calls[1].url).toContain('/guest-file-123/permissions');
    expect(JSON.parse(String(calls[1].init?.body))).toEqual({ type: 'anyone', role: 'reader' });
  });
});
