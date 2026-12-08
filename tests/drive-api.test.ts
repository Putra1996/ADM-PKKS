import { describe, expect, it, vi } from 'vitest';
import { DriveError, listAllDriveFiles, listDriveFolder } from '../src/lib/drive';

function jsonResponse(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
    headers: new Headers(),
  } as unknown as Response;
}

describe('listDriveFolder', () => {
  it('requests children of the folder with the API key', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(jsonResponse({ files: [{ id: 'f1', name: 'SKP.pdf', mimeType: 'application/pdf' }] }));
    const result = await listDriveFolder({ folderId: 'folder1', apiKey: 'KEY', fetchImpl: fetchImpl as unknown as typeof fetch });

    expect(result.files).toHaveLength(1);
    expect(result.files[0].name).toBe('SKP.pdf');
    const parsed = new URL(String(fetchImpl.mock.calls[0][0]));
    expect(parsed.origin + parsed.pathname).toBe('https://www.googleapis.com/drive/v3/files');
    expect(parsed.searchParams.get('key')).toBe('KEY');
    expect(parsed.searchParams.get('q')).toBe("'folder1' in parents and trashed = false");
    expect(parsed.searchParams.get('supportsAllDrives')).toBe('true');
    expect(parsed.searchParams.get('fields')).toContain('nextPageToken');
  });

  it('uses a bearer token instead of a key when signed in', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(jsonResponse({ files: [] }));
    await listDriveFolder({ folderId: 'f', apiKey: '', accessToken: 'tok', fetchImpl: fetchImpl as unknown as typeof fetch });
    const init = fetchImpl.mock.calls[0][1] as RequestInit;
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer tok');
    expect(String(fetchImpl.mock.calls[0][0])).not.toContain('key=');
  });

  it('requires a key or token', async () => {
    await expect(listDriveFolder({ folderId: 'f', apiKey: '' })).rejects.toBeInstanceOf(DriveError);
  });

  it('requires a folder id', async () => {
    await expect(listDriveFolder({ folderId: '', apiKey: 'k' })).rejects.toMatchObject({ code: 'no-key' });
  });

  it.each([
    [401, 'auth'],
    [403, 'permission'],
    [404, 'permission'],
    [500, 'unknown'],
  ])('maps HTTP %i to a DriveError with code %s', async (status, code) => {
    const fetchImpl = vi.fn().mockResolvedValue(jsonResponse({}, status));
    await expect(
      listDriveFolder({ folderId: 'f', apiKey: 'k', fetchImpl: fetchImpl as unknown as typeof fetch }),
    ).rejects.toMatchObject({ name: 'DriveError', code });
  });

  it('maps network failures to a friendly message', async () => {
    const fetchImpl = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));
    await expect(
      listDriveFolder({ folderId: 'f', apiKey: 'k', fetchImpl: fetchImpl as unknown as typeof fetch }),
    ).rejects.toMatchObject({ code: 'network' });
  });

  it('propagates aborts so callers can cancel', async () => {
    const abortErr = Object.assign(new Error('aborted'), { name: 'AbortError' });
    const fetchImpl = vi.fn().mockRejectedValue(abortErr);
    await expect(
      listDriveFolder({ folderId: 'f', apiKey: 'k', fetchImpl: fetchImpl as unknown as typeof fetch }),
    ).rejects.toBe(abortErr);
  });
});

describe('listAllDriveFiles', () => {
  it('follows nextPageToken and de-duplicates ids', async () => {
    const pages = [
      { files: [{ id: 'a', name: 'A', mimeType: 'application/pdf' }], nextPageToken: 'p2' },
      { files: [{ id: 'a', name: 'A', mimeType: 'application/pdf' }, { id: 'b', name: 'B', mimeType: 'application/pdf' }] },
    ];
    let call = 0;
    const fetchImpl = vi.fn().mockImplementation(async () => jsonResponse(pages[call++]));
    const files = await listAllDriveFiles({
      folderId: 'f',
      apiKey: 'k',
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    expect(files.map((f) => f.id)).toEqual(['a', 'b']);
  });

  it('stops at the safety cap', async () => {
    const fetchImpl = vi.fn().mockImplementation(async () =>
      jsonResponse({ files: [{ id: `x${Math.random()}`, name: 'x', mimeType: 'application/pdf' }], nextPageToken: 'more' }),
    );
    const files = await listAllDriveFiles({
      folderId: 'f',
      apiKey: 'k',
      maxFiles: 3,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    expect(files).toHaveLength(3);
  });
});
