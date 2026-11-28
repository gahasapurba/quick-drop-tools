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
  // Waktu lokal (zona perangkat) agar uji lolos di zona mana pun
  const now = new Date(2026, 10, 28, 15, 30, 0);
  const at = (...args: [number, number, number, number, number]) => new Date(...args).toISOString();
  const ago = (sec: number) => new Date(now.getTime() - sec * 1000).toISOString();

  it('kosong → Baru saja', () => expect(formatTime(null, now)).toBe('Baru saja'));
  it('< 1 menit → Baru saja (bukan "10d")', () => expect(formatTime(ago(42), now)).toBe('Baru saja'));
  it('menit', () => expect(formatTime(ago(5 * 60 + 9), now)).toBe('5 mnt lalu'));
  it('jam di hari yang sama', () => expect(formatTime(ago(3 * 3600), now)).toBe('3 jam lalu'));
  it('kemarin dengan jam', () => expect(formatTime(at(2026, 10, 27, 21, 7), now)).toBe('Kemarin 21.07'));
  it('lewat tengah malam = kemarin, bukan "jam lalu"', () => {
    const early = new Date(2026, 10, 28, 0, 20);
    expect(formatTime(at(2026, 10, 27, 22, 10), early)).toBe('Kemarin 22.10');
    expect(formatTime(at(2026, 10, 27, 23, 50), early)).toBe('30 mnt lalu');
  });
  it('tahun yang sama', () => expect(formatTime(at(2026, 10, 3, 9, 41), now)).toBe('3 Nov, 09.41'));
  it('tahun lain', () => expect(formatTime(at(2025, 0, 15, 8, 0), now)).toBe('15 Jan 2025'));
});
