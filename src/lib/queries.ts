import { QueryClient, useInfiniteQuery, useQuery, useQueryClient, type InfiniteData } from '@tanstack/react-query';
import type { Session } from '@supabase/supabase-js';
import { useEffect, useRef, useState } from 'react';
import { FEED_LIMIT, SIGNED_URL_TTL } from './config';
import {
  createSignedUrl,
  fetchDropsPage,
  fetchDropStats,
  fetchPinnedDrops,
  fetchRetentionDays,
  supabase,
  type Drop,
  type FeedParams
} from './supabase';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: 1, refetchOnWindowFocus: true, staleTime: 30_000 }
  }
});

export const dropKeys = {
  all: ['drops'] as const,
  feedRoot: ['drops', 'feed'] as const,
  feed: (p: FeedParams) => ['drops', 'feed', p.type, p.q.trim()] as const,
  pinned: ['drops', 'pinned'] as const,
  stats: ['drops', 'stats'] as const,
  settings: ['settings'] as const,
  signedUrl: (path: string) => ['signed-url', path] as const
};

export type Feed = InfiniteData<Drop[], string | undefined>;

// ---------- Sesi ----------

/** undefined = sesi masih diperiksa, null = belum login. */
export function useSession(): Session | null | undefined {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession((prev) => {
        // Refresh token untuk pengguna yang sama: pertahankan objek lama agar tidak memicu muat ulang
        if (prev && next && prev.user.id === next.user.id) return prev;
        return next;
      });
    });
    return () => data.subscription.unsubscribe();
  }, []);
  return session;
}

// ---------- Data ----------

export function useFeed(params: FeedParams) {
  return useInfiniteQuery({
    queryKey: dropKeys.feed(params),
    queryFn: ({ pageParam }) => fetchDropsPage(params, pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => (last.length === FEED_LIMIT ? last[last.length - 1].created_at : undefined)
  });
}

export function usePinned() {
  return useQuery({ queryKey: dropKeys.pinned, queryFn: fetchPinnedDrops });
}

export function useDropStats() {
  return useQuery({ queryKey: dropKeys.stats, queryFn: fetchDropStats });
}

export function useRetention() {
  return useQuery({ queryKey: dropKeys.settings, queryFn: fetchRetentionDays, staleTime: 5 * 60_000 });
}

/** Signed URL bucket privat; diperbarui sebelum kedaluwarsa. */
export function useSignedUrl(path: string | null) {
  return useQuery({
    queryKey: dropKeys.signedUrl(path ?? ''),
    queryFn: () => createSignedUrl(path!),
    enabled: Boolean(path),
    staleTime: (SIGNED_URL_TTL - 10 * 60) * 1000,
    gcTime: (SIGNED_URL_TTL - 5 * 60) * 1000,
    refetchOnWindowFocus: false
  });
}

// ---------- Pembaruan cache (hasil aksi sendiri & realtime) ----------

function feedMatches(key: readonly unknown[], drop: Drop): boolean {
  const [, , type, q] = key as [string, string, string, string];
  return q === '' && (type === 'all' || type === drop.type);
}

/** Drop baru: tampil di daftar pin atau di halaman pertama riwayat yang cocok (tanpa duplikat). */
export function addDropToCache(client: QueryClient, drop: Drop): void {
  if (drop.pinned) {
    client.setQueryData<Drop[]>(dropKeys.pinned, (prev) => (prev && !prev.some((d) => d.id === drop.id) ? [drop, ...prev] : prev));
  } else {
    for (const [key, data] of client.getQueriesData<Feed>({ queryKey: dropKeys.feedRoot })) {
      if (!data || !feedMatches(key, drop) || data.pages.some((p) => p.some((d) => d.id === drop.id))) continue;
      client.setQueryData<Feed>(key, { ...data, pages: [[drop, ...data.pages[0]], ...data.pages.slice(1)] });
    }
    // Hasil pencarian yang sedang terbuka dimuat ulang
    client.invalidateQueries({ queryKey: dropKeys.feedRoot, predicate: (q) => (q.queryKey[3] as string) !== '' });
  }
  client.invalidateQueries({ queryKey: dropKeys.stats });
}

function mapAll(client: QueryClient, fn: (list: Drop[]) => Drop[]): void {
  client.setQueryData<Drop[]>(dropKeys.pinned, (prev) => (prev ? fn(prev) : prev));
  client.setQueriesData<Feed>({ queryKey: dropKeys.feedRoot }, (data) => (data ? { ...data, pages: data.pages.map(fn) } : data));
}

export function removeDropsFromCache(client: QueryClient, ids: string[]): void {
  const gone = new Set(ids);
  mapAll(client, (list) => list.filter((d) => !gone.has(d.id)));
  client.invalidateQueries({ queryKey: dropKeys.stats });
}

const newestFirst = (a: Drop, b: Drop) => (a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : 0);

/** Sisipkan drop ke riwayat menurut created_at; bila lebih tua dari semua yang dimuat dan masih ada halaman berikutnya, biarkan (muncul saat "Muat lebih banyak"). */
export function insertIntoFeed(data: Feed, drop: Drop): Feed {
  const pages = data.pages.map((p) => p.filter((d) => d.id !== drop.id));
  const flat = pages.flat();
  const last = pages[pages.length - 1];
  const hasMore = last?.length === FEED_LIMIT;
  if (hasMore && flat.length > 0 && drop.created_at < flat[flat.length - 1].created_at) return { ...data, pages };
  const pageIndex = pages.findIndex((p) => p.length > 0 && drop.created_at >= p[p.length - 1].created_at);
  const target = pageIndex === -1 ? pages.length - 1 : pageIndex;
  pages[target] = [...pages[target], drop].sort(newestFirst);
  return { ...data, pages };
}

/**
 * Drop diedit/di-pin: perbarui di tempat. Bila status pin berubah, pindahkan langsung antara
 * "Disematkan" dan riwayat (urut waktu) tanpa refetch — kartu tidak dipasang ulang.
 */
export function replaceDropInCache(client: QueryClient, drop: Drop): void {
  const before = findCachedDrop(client, drop.id);
  if (before && before.pinned === drop.pinned && before.updated_at === drop.updated_at && before.content === drop.content && before.file_name === drop.file_name) return; // gema realtime dari aksi sendiri

  if (!before || before.pinned === drop.pinned) {
    mapAll(client, (list) => list.map((d) => (d.id === drop.id ? drop : d)));
    if (!before) client.invalidateQueries({ queryKey: dropKeys.all, refetchType: 'active' });
    return;
  }

  client.setQueryData<Drop[]>(dropKeys.pinned, (prev) => {
    if (!prev) return prev;
    const rest = prev.filter((d) => d.id !== drop.id);
    return drop.pinned ? [...rest, drop].sort(newestFirst) : rest;
  });
  for (const [key, data] of client.getQueriesData<Feed>({ queryKey: dropKeys.feedRoot })) {
    if (!data) continue;
    const [, , type, q] = key as [string, string, string, string];
    let next: Feed;
    if (q !== '') next = { ...data, pages: data.pages.map((p) => p.map((d) => (d.id === drop.id ? drop : d))) }; // pencarian mencakup drop yang di-pin
    else if (drop.pinned) next = { ...data, pages: data.pages.map((p) => p.filter((d) => d.id !== drop.id)) };
    else if (type === 'all' || type === drop.type) next = insertIntoFeed(data, drop);
    else continue;
    client.setQueryData<Feed>(key, next);
  }
}

export function findCachedDrop(client: QueryClient, id: string): Drop | undefined {
  return [...(client.getQueryData<Drop[]>(dropKeys.pinned) ?? []), ...client.getQueriesData<Feed>({ queryKey: dropKeys.feedRoot }).flatMap(([, d]) => d?.pages.flat() ?? [])].find(
    (d) => d.id === id
  );
}

// ---------- Realtime ----------

export type RealtimeStatus = 'connecting' | 'connected' | 'error';

export function useRealtimeDrops(userId: string, onInsert: (drop: Drop) => void): RealtimeStatus {
  const client = useQueryClient();
  const [status, setStatus] = useState<RealtimeStatus>('connecting');
  const onInsertRef = useRef(onInsert);
  onInsertRef.current = onInsert;

  useEffect(() => {
    const channel = supabase
      .channel(`drops-${userId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'drops' }, (payload) => {
        const drop = payload.new as Drop;
        const known = Boolean(findCachedDrop(client, drop.id));
        addDropToCache(client, drop);
        if (!known) onInsertRef.current(drop);
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'drops' }, (payload) => {
        replaceDropInCache(client, payload.new as Drop);
      })
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'drops' }, (payload) => {
        const id = (payload.old as Partial<Drop>).id;
        if (id) removeDropsFromCache(client, [id]);
      })
      .subscribe((s) => {
        if (s === 'SUBSCRIBED') {
          setStatus('connected');
          // Drop yang masuk selama tersambung ulang tidak terlewat
          client.invalidateQueries({ queryKey: dropKeys.all });
        } else if (s === 'CHANNEL_ERROR' || s === 'TIMED_OUT' || s === 'CLOSED') {
          setStatus('error');
        }
      });
    return () => {
      supabase.removeChannel(channel);
    };
  }, [userId, client]);

  return status;
}
