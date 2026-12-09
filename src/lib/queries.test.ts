import { describe, expect, it } from 'vitest';
import { FEED_LIMIT } from './config';
import { insertIntoFeed, type Feed } from './queries';
import type { Drop } from './supabase';

const d = (id: string, minute: number): Drop =>
  ({ id, created_at: new Date(Date.UTC(2026, 10, 28, 10, minute)).toISOString(), type: 'text', pinned: false } as Drop);
const feed = (...pages: Drop[][]): Feed => ({
  pages: pages.map((rows) => ({ rows, cursor: rows[rows.length - 1]?.created_at, hasMore: rows.length === FEED_LIMIT })),
  pageParams: pages.map(() => undefined)
});
const ids = (f: Feed) => f.pages.map((p) => p.rows.map((x) => x.id));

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
    expect(out.pages.flatMap((p) => p.rows).some((x) => x.id === 'old')).toBe(false);
    expect(out.pages[0].hasMore).toBe(true);
  });
  it('tanpa duplikat bila sudah ada', () => {
    expect(ids(insertIntoFeed(feed([d('b', 20), d('a', 10)]), d('b', 20)))).toEqual([['b', 'a']]);
  });
  it('riwayat kosong', () => {
    expect(ids(insertIntoFeed(feed([]), d('x', 5)))).toEqual([['x']]);
  });
});

describe('paginasi tetap benar setelah sisipan realtime', () => {
  it('halaman penuh yang bertambah tetap hasMore & cursor lama', () => {
    const full = Array.from({ length: FEED_LIMIT }, (_, i) => d(`p${i}`, 59 - i));
    const f = feed(full);
    const out = insertIntoFeed(f, d('baru', 59));
    expect(out.pages[0].rows.length).toBe(FEED_LIMIT + 1);
    expect(out.pages[0].hasMore).toBe(true);
    expect(out.pages[0].cursor).toBe(f.pages[0].cursor);
  });
  it('drop lama yang datang terlambat tidak naik ke atas', () => {
    const out = insertIntoFeed(feed([d('c', 30), d('b', 20)]), d('lama', 25));
    expect(ids(out)).toEqual([['c', 'lama', 'b']]);
  });
});

describe('invalidateStatsSoon', () => {
  it('reloads the storage stats once for a burst of realtime changes', async () => {
    const { vi } = await import('vitest');
    const { QueryClient } = await import('@tanstack/react-query');
    const { invalidateStatsSoon, STATS_REFRESH_DELAY_MS, dropKeys } = await import('./queries');
    vi.useFakeTimers();
    try {
      const client = new QueryClient();
      const spy = vi.spyOn(client, 'invalidateQueries').mockResolvedValue();
      for (let i = 0; i < 40; i++) invalidateStatsSoon(client);
      expect(spy).not.toHaveBeenCalled();
      vi.advanceTimersByTime(STATS_REFRESH_DELAY_MS);
      expect(spy).toHaveBeenCalledTimes(1);
      expect(spy).toHaveBeenCalledWith({ queryKey: dropKeys.stats });
      invalidateStatsSoon(client);
      vi.advanceTimersByTime(STATS_REFRESH_DELAY_MS);
      expect(spy).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });
});
