import { describe, expect, it } from 'vitest';
import { FEED_LIMIT } from './config';
import { insertIntoFeed, type Feed } from './queries';
import type { Drop } from './supabase';

const d = (id: string, minute: number): Drop =>
  ({ id, created_at: new Date(Date.UTC(2026, 10, 28, 10, minute)).toISOString(), type: 'text', pinned: false } as Drop);
const feed = (...pages: Drop[][]): Feed => ({ pages, pageParams: pages.map(() => undefined) });
const ids = (f: Feed) => f.pages.map((p) => p.map((x) => x.id));

describe('insertIntoFeed (lepas sematan → kembali ke riwayat)', () => {
  it('disisipkan sesuai waktu di halaman yang tepat', () => {
    expect(ids(insertIntoFeed(feed([d('c', 30), d('a', 10)]), d('b', 20)))).toEqual([['c', 'b', 'a']]);
    expect(ids(insertIntoFeed(feed([d('c', 30)], [d('a', 10)]), d('n', 40)))).toEqual([['n', 'c'], ['a']]);
  });
  it('lebih tua dari semua & tidak ada halaman lagi → di akhir halaman terakhir', () => {
    expect(ids(insertIntoFeed(feed([d('c', 30)], [d('b', 20)]), d('old', 1)))).toEqual([['c'], ['b', 'old']]);
  });
  it('lebih tua dari semua & masih ada halaman berikutnya → tidak disisipkan (muncul saat muat lebih banyak)', () => {
    const full = Array.from({ length: FEED_LIMIT }, (_, i) => d(`p${i}`, 59 - i));
    const out = insertIntoFeed(feed(full), d('old', 0));
    expect(out.pages.flat().some((x) => x.id === 'old')).toBe(false);
  });
  it('tanpa duplikat bila sudah ada', () => {
    expect(ids(insertIntoFeed(feed([d('b', 20), d('a', 10)]), d('b', 20)))).toEqual([['b', 'a']]);
  });
  it('riwayat kosong', () => {
    expect(ids(insertIntoFeed(feed([]), d('x', 5)))).toEqual([['x']]);
  });
});
