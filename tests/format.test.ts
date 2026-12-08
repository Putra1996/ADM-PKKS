import { describe, expect, it } from 'vitest';
import {
  formatBytes,
  formatDateLong,
  formatDateShort,
  formatRelative,
  initials,
  fileKind,
  percent,
  truncate,
  parseDate,
  formatNumber,
} from '../src/lib/format';

describe('dates', () => {
  const d = new Date(2026, 11, 8, 10, 30);

  it('formats long and short Indonesian dates', () => {
    expect(formatDateLong(d)).toBe('8 Desember 2026');
    expect(formatDateShort(d)).toBe('8 Des 2026');
  });

  it('returns a dash for invalid values', () => {
    expect(formatDateLong('bukan tanggal')).toBe('—');
    expect(formatDateShort(undefined)).toBe('—');
    expect(parseDate('')).toBeNull();
  });

  it('formats relative times', () => {
    const now = new Date(2026, 11, 8, 12, 0);
    expect(formatRelative(new Date(now.getTime() - 20_000), now)).toBe('baru saja');
    expect(formatRelative(new Date(now.getTime() - 5 * 60_000), now)).toBe('5 menit lalu');
    expect(formatRelative(new Date(now.getTime() - 3 * 3_600_000), now)).toBe('3 jam lalu');
    expect(formatRelative(new Date(now.getTime() - 2 * 86_400_000), now)).toBe('2 hari lalu');
    expect(formatRelative(new Date(now.getTime() - 9 * 86_400_000), now)).toBe('1 minggu lalu');
    expect(formatRelative(new Date(2026, 0, 2), now)).toContain('2026');
  });

  it('handles future dates without negative output', () => {
    const now = new Date(2026, 0, 1);
    expect(formatRelative(new Date(2026, 5, 1), now)).not.toContain('-');
  });
});

describe('numbers', () => {
  it('formats bytes at every scale', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(2048)).toBe('2 KB');
    expect(formatBytes(5 * 1024 * 1024)).toBe('5 MB');
    expect(formatBytes(1.5 * 1024 ** 3)).toBe('1.5 GB');
    expect(formatBytes(-1)).toBe('—');
    expect(formatBytes(Number.NaN)).toBe('—');
    expect(formatBytes(undefined)).toBe('—');
  });

  it('formats Indonesian numbers', () => {
    expect(formatNumber(12345)).toBe('12.345');
  });

  it('clamps percentages', () => {
    expect(percent(0.336)).toBe('34%');
    expect(percent(2)).toBe('100%');
    expect(percent(-1)).toBe('0%');
    expect(percent(Number.NaN)).toBe('0%');
  });
});

describe('strings', () => {
  it('derives initials', () => {
    expect(initials('Bambang Prasetyo')).toBe('BP');
    expect(initials('Rina')).toBe('RI');
    expect(initials('   ')).toBe('?');
    expect(initials('Drs. Bambang Prasetyo, M.Pd.')).toBe('DM');
  });

  it('truncates with an ellipsis', () => {
    expect(truncate('abcdef', 4)).toBe('abc…');
    expect(truncate('abc', 6)).toBe('abc');
    expect(truncate('abcdef', 0)).toBe('');
  });

  it('detects document kinds from file names and mime types', () => {
    expect(fileKind('a.pdf')).toBe('pdf');
    expect(fileKind('x', 'image/png')).toBe('image');
    expect(fileKind('clip.mp4', '')).toBe('video');
    expect(fileKind('page', 'text/html')).toBe('link');
  });
});
