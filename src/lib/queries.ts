import { QueryClient, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Session } from '@supabase/supabase-js';
import { useEffect, useRef, useState } from 'react';
import { SIGNED_URL_TTL } from './config';
import { createSignedUrl, fetchDrops, fetchFileSizes, supabase, type Drop } from './supabase';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: 1, refetchOnWindowFocus: true, staleTime: 30_000 }
  }
});

export const dropKeys = {
  feed: ['drops', 'feed'] as const,
  sizes: ['drops', 'sizes'] as const,
  signedUrl: (path: string) => ['signed-url', path] as const
};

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

// ---------- Drops ----------

export function useDrops() {
  return useQuery({ queryKey: dropKeys.feed, queryFn: fetchDrops });
}

export function useFileSizes() {
  return useQuery({ queryKey: dropKeys.sizes, queryFn: fetchFileSizes });
}

/** Tambahkan drop ke riwayat (dari hasil insert sendiri atau realtime), tanpa duplikat. */
export function addDropToCache(client: QueryClient, drop: Drop): void {
  client.setQueryData<Drop[]>(dropKeys.feed, (prev = []) =>
    prev.some((d) => d.id === drop.id) ? prev : [drop, ...prev]
  );
  if (drop.file_size) client.invalidateQueries({ queryKey: dropKeys.sizes });
}

export function removeDropsFromCache(client: QueryClient, ids: string[]): void {
  const gone = new Set(ids);
  client.setQueryData<Drop[]>(dropKeys.feed, (prev = []) => prev.filter((d) => !gone.has(d.id)));
  client.invalidateQueries({ queryKey: dropKeys.sizes });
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
        const known = client.getQueryData<Drop[]>(dropKeys.feed)?.some((d) => d.id === drop.id);
        addDropToCache(client, drop);
        if (!known) onInsertRef.current(drop);
      })
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'drops' }, (payload) => {
        const id = (payload.old as Partial<Drop>).id;
        if (id) removeDropsFromCache(client, [id]);
      })
      .subscribe((s) => {
        if (s === 'SUBSCRIBED') {
          setStatus('connected');
          // Drop yang masuk selama tersambung ulang tidak terlewat
          client.invalidateQueries({ queryKey: ['drops'] });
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
