import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const { selectExpired, storagePathOf } = require('./purge-expired.cjs');

const NOW = new Date('2026-12-31T00:00:00Z').getTime();
const daysAgo = (n: number) => new Date(NOW - n * 86_400_000 - 1000).toISOString();
const A = 'owner-a';
const B = 'owner-b';
const drop = (id: string, owner: string, age: number, pinned = false) => ({ id, owner_id: owner, created_at: daysAgo(age), pinned });

describe('selectExpired', () => {
  const drops = [drop('a1', A, 31), drop('a2', A, 29), drop('a3', A, 400, true), drop('b1', B, 8), drop('b2', B, 6)];

  it('tanpa pengaturan → 30 hari; pin tidak pernah kedaluwarsa', () => {
    expect(selectExpired(drops, new Map(), NOW).map((d: { id: string }) => d.id)).toEqual(['a1']);
  });
  it('masa simpan per pemilik', () => {
    const s = new Map<string, number | null>([[B, 7]]);
    expect(selectExpired(drops, s, NOW).map((d: { id: string }) => d.id)).toEqual(['a1', 'b1']);
  });
  it('"tidak pernah" (null) tidak menghapus apa pun milik pemilik itu', () => {
    const s = new Map<string, number | null>([[A, null], [B, 90]]);
    expect(selectExpired(drops, s, NOW)).toEqual([]);
  });
  it('tepat di batas belum terhapus', () => {
    const edge = [{ id: 'e', owner_id: A, pinned: false, created_at: new Date(NOW - 30 * 86_400_000 + 5000).toISOString() }];
    expect(selectExpired(edge, new Map(), NOW)).toEqual([]);
  });
});

describe('storagePathOf (skrip)', () => {
  it('file_path atau file_url publik lama', () => {
    expect(storagePathOf({ file_path: 'u/a.png' })).toBe('u/a.png');
    expect(storagePathOf({ file_url: 'https://x/object/public/drop-files/uploads/a%20b.png?t=1' })).toBe('uploads/a b.png');
    expect(storagePathOf({})).toBeNull();
  });
});
