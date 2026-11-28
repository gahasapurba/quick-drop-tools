import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState } from 'react';
import { UNDO_MS } from '../lib/config';
import { dropKeys, removeDropsFromCache } from '../lib/queries';
import { deleteDrops, type Drop } from '../lib/supabase';
import { useToast } from '../components/Toasts';

/**
 * Hapus dengan jeda & tombol Batal: drop langsung disembunyikan, baru dihapus permanen setelah
 * UNDO_MS. Batal mengembalikannya. Gagal hapus → riwayat dimuat ulang dan ada pesan.
 */
export function usePendingDeletes() {
  const client = useQueryClient();
  const { showToast, showActionToast } = useToast();
  const [hiddenIds, setHiddenIds] = useState<ReadonlySet<string>>(new Set());
  const timers = useRef(new Map<number, ReturnType<typeof setTimeout>>());
  const nextBatch = useRef(1);

  const unhide = useCallback((ids: string[]) => {
    setHiddenIds((prev) => {
      const next = new Set(prev);
      ids.forEach((id) => next.delete(id));
      return next;
    });
  }, []);

  const scheduleDelete = useCallback(
    (drops: Drop[], message: string) => {
      if (drops.length === 0) return;
      const ids = drops.map((d) => d.id);
      const batch = nextBatch.current++;
      setHiddenIds((prev) => new Set([...prev, ...ids]));

      const timer = setTimeout(async () => {
        timers.current.delete(batch);
        try {
          await deleteDrops(drops);
          removeDropsFromCache(client, ids);
        } catch (err) {
          showToast(`Gagal menghapus: ${(err as Error).message}`, 'error');
          client.invalidateQueries({ queryKey: dropKeys.feed });
        } finally {
          unhide(ids);
        }
      }, UNDO_MS);
      timers.current.set(batch, timer);

      showActionToast(message, 'Batal ↩️', () => {
        const pending = timers.current.get(batch);
        if (!pending) return; // sudah terhapus
        clearTimeout(pending);
        timers.current.delete(batch);
        unhide(ids);
        showToast(drops.length > 1 ? '✅ Pembersihan dibatalkan!' : '✅ Penghapusan dibatalkan!', 'info');
      }, UNDO_MS);
    },
    [client, showActionToast, showToast, unhide]
  );

  // Keluar/tutup komponen: batalkan timer yang tersisa (tidak menghapus apa pun diam-diam)
  useEffect(() => {
    const pending = timers.current;
    return () => pending.forEach(clearTimeout);
  }, []);

  return { hiddenIds, scheduleDelete };
}
