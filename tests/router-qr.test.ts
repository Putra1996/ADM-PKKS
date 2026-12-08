import { describe, expect, it } from 'vitest';
import { parseRoute, parsePathRoute, currentRoute, routeToHash, routeToPath, absoluteUrl } from '../src/lib/router';
import { describePayload, resolveScannedCode } from '../src/lib/qr';

describe('parseRoute', () => {
  it('maps the root to beranda', () => {
    expect(parseRoute('')).toEqual({ name: 'beranda' });
    expect(parseRoute('#/')).toEqual({ name: 'beranda' });
    expect(parseRoute('#')).toEqual({ name: 'beranda' });
  });

  it('maps known pages', () => {
    for (const name of ['arsip', 'drive', 'qr', 'pindai', 'pengaturan', 'bantuan', 'tentang'] as const) {
      expect(parseRoute(`#/${name}`)).toEqual({ name });
    }
  });

  it('parses document links', () => {
    expect(parseRoute('#/lihat/doc-123')).toEqual({ name: 'lihat', docId: 'doc-123' });
    expect(parseRoute('#/lihat/a%20b')).toEqual({ name: 'lihat', docId: 'a b' });
  });

  it('falls back to the archive when the doc id is missing', () => {
    expect(parseRoute('#/lihat')).toEqual({ name: 'arsip' });
  });

  it('ignores query strings', () => {
    expect(parseRoute('#/arsip?q=skp&kategori=Perencanaan')).toEqual({ name: 'arsip' });
  });

  it('reports unknown pages', () => {
    expect(parseRoute('#/tidak-ada')).toEqual({ name: 'tidak-ditemukan', path: 'tidak-ada' });
  });

  it('round-trips through routeToHash', () => {
    const routes = [
      { name: 'beranda' as const },
      { name: 'arsip' as const },
      { name: 'lihat' as const, docId: 'doc 1' },
      { name: 'qr' as const },
    ];
    for (const r of routes) {
      expect(parseRoute(routeToHash(r))).toEqual(r);
    }
  });
});

describe('absoluteUrl', () => {
  it('builds a full URL from a hash', () => {
    expect(absoluteUrl('#/arsip')).toBe(`${window.location.origin}/#/arsip`);
  });

  it('always uses the app root, even when sharing from a deep path', () => {
    const original = window.location.pathname;
    window.history.replaceState(null, '', '/arsip');
    try {
      expect(absoluteUrl('#/lihat/doc-1')).toBe(`${window.location.origin}/#/lihat/doc-1`);
    } finally {
      window.history.replaceState(null, '', original);
    }
  });

  it('respects an explicit base and trims slashes', () => {
    expect(absoluteUrl('#/qr', 'https://adm.sch.id/')).toBe('https://adm.sch.id/#/qr');
  });

  it('does not double the hash', () => {
    expect(absoluteUrl('/arsip')).toBe(`${window.location.origin}/#/arsip`);
  });
});

describe('QR payloads', () => {
  it('recognises internal hashes', () => {
    expect(resolveScannedCode('#/lihat/doc-1')).toEqual({ type: 'internal', hash: '#/lihat/doc-1' });
  });

  it('recognises internal URLs on any domain', () => {
    expect(resolveScannedCode('https://adm.sch.id/#/arsip')).toEqual({ type: 'internal', hash: '#/arsip' });
  });

  it('treats other web URLs as external', () => {
    expect(resolveScannedCode('https://drive.google.com/file/d/x/view')).toEqual({
      type: 'external',
      url: 'https://drive.google.com/file/d/x/view',
    });
  });

  it('accepts short internal paths', () => {
    expect(resolveScannedCode('lihat/doc-9')).toEqual({ type: 'internal', hash: '#/lihat/doc-9' });
    expect(resolveScannedCode('arsip')).toEqual({ type: 'internal', hash: '#/arsip' });
  });

  it('rejects junk and dangerous protocols', () => {
    expect(resolveScannedCode('')).toEqual({ type: 'invalid' });
    expect(resolveScannedCode('javascript:alert(1)')).toEqual({ type: 'invalid' });
    expect(resolveScannedCode('hello world')).toEqual({ type: 'invalid' });
  });

  it('describes payloads for the UI', () => {
    expect(describePayload('https://drive.google.com/file/d/1/view').label).toBe('Tautan Google Drive');
    expect(describePayload('https://adm.sch.id/#/lihat/x').label).toBe('Dokumen ADM PKKS');
    expect(describePayload('https://example.com').label).toBe('Tautan web');
    expect(describePayload('%%%').label).toBe('Tidak dikenali');
  });
});

describe('path routes (PWA shortcuts & direct links)', () => {
  it('maps pathnames to the same routes as hashes', () => {
    expect(parsePathRoute('/arsip').name).toBe('arsip');
    expect(parsePathRoute('/pindai').name).toBe('pindai');
    expect(parsePathRoute('/').name).toBe('beranda');
    expect(parsePathRoute('/index.html').name).toBe('beranda');
    const doc = parsePathRoute('/lihat/sample-1');
    expect(doc).toEqual({ name: 'lihat', docId: 'sample-1' });
  });

  it('resolves a deployment sub-path', () => {
    expect(parsePathRoute('/adm-pkks/arsip', '/adm-pkks/').name).toBe('arsip');
  });

  it('round-trips routeToPath back through parsePathRoute', () => {
    for (const route of [
      { name: 'arsip' as const },
      { name: 'qr' as const },
      { name: 'lihat' as const, docId: 'sample 2' },
    ]) {
      expect(parsePathRoute(routeToPath(route))).toEqual(route);
    }
  });

  it('prefers the hash over the pathname', () => {
    window.history.replaceState(null, '', '/bantuan#/qr');
    try {
      expect(currentRoute().name).toBe('qr');
    } finally {
      window.history.replaceState(null, '', '/');
    }
  });
});
