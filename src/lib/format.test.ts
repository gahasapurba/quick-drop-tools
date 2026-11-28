import { describe, expect, it } from 'vitest';
import { formatBytes, formatTime } from './format';

describe('formatBytes', () => {
  it.each([
    [0, '0 B'],
    [null, '0 B'],
    [-5, '0 B'],
    [512, '512 B'],
    [1024, '1 KB'],
    [1536, '1.5 KB'],
    [5 * 1024 * 1024, '5 MB'],
    [1024 ** 3, '1 GB'],
    [5 * 1024 ** 4, '5120 GB']
  ])('%s → %s', (input, expected) => {
    expect(formatBytes(input as number | null)).toBe(expected);
  });
});

describe('formatTime', () => {
  const now = new Date('2026-11-28T10:00:00Z');
  const ago = (sec: number) => new Date(now.getTime() - sec * 1000).toISOString();

  it('kosong → Baru saja', () => expect(formatTime(null, now)).toBe('Baru saja'));
  it('< 10 detik', () => expect(formatTime(ago(3), now)).toBe('Baru saja'));
  it('detik', () => expect(formatTime(ago(42), now)).toBe('42d lalu'));
  it('menit', () => expect(formatTime(ago(5 * 60 + 9), now)).toBe('5m lalu'));
  it('jam', () => expect(formatTime(ago(3 * 3600), now)).toBe('3j lalu'));
  it('lebih dari sehari → tanggal', () => expect(formatTime(ago(2 * 86400), now)).toMatch(/\d/));
});
