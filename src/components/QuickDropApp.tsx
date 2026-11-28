import { useQueryClient } from '@tanstack/react-query';
import type { User } from '@supabase/supabase-js';
import { useMemo } from 'react';
import { storageUsage } from '../lib/dropUtils';
import { useDrops, useFileSizes, useRealtimeDrops } from '../lib/queries';
import { signOut, type Drop } from '../lib/supabase';
import { useComposer } from '../hooks/useComposer';
import { useGlobalPaste } from '../hooks/useGlobalPaste';
import { usePendingDeletes } from '../hooks/usePendingDeletes';
import { AppHeader } from './AppHeader';
import { Composer } from './Composer';
import { DropCard } from './DropCard';
import { StorageMeter } from './StorageMeter';
import { useToast } from './Toasts';

export function QuickDropApp({ user }: { user: User }) {
  const client = useQueryClient();
  const { showToast } = useToast();
  const drops = useDrops();
  const sizes = useFileSizes();
  const composer = useComposer(user.id);
  const { hiddenIds, scheduleDelete } = usePendingDeletes();
  useGlobalPaste(composer);

  const status = useRealtimeDrops(user.id, () => showToast('⚡ Drop baru diterima!', 'success'));

  const visible = useMemo(() => (drops.data ?? []).filter((d) => !hiddenIds.has(d.id)), [drops.data, hiddenIds]);
  const usage = useMemo(() => {
    // Berkas yang sedang menunggu dihapus tidak dihitung (seperti versi lama)
    const hiddenBytes = (drops.data ?? []).filter((d) => hiddenIds.has(d.id)).reduce((n, d) => n + (Number(d.file_size) || 0), 0);
    const u = storageUsage(sizes.data ?? []);
    return hiddenBytes ? storageUsage([u.bytes - hiddenBytes]) : u;
  }, [drops.data, hiddenIds, sizes.data]);

  function onDelete(drop: Drop) {
    scheduleDelete([drop], '🗑️ Drop akan dihapus dalam 5s...');
  }

  function onClearAll() {
    if (visible.length === 0) return showToast('Tidak ada data untuk dibersihkan', 'info');
    scheduleDelete(visible, `🗑️ Menghapus semua (${visible.length} item) dalam 5s...`);
  }

  async function onSync() {
    await client.invalidateQueries({ queryKey: ['drops'] });
  }

  async function onSignOut() {
    try {
      await signOut();
    } catch (err) {
      showToast(`Gagal keluar: ${(err as Error).message}`, 'error');
    }
  }

  return (
    <div className="app-container">
      <AppHeader email={user.email ?? ''} status={status} syncing={drops.isFetching} onSync={onSync} onSignOut={onSignOut} />
      <StorageMeter usage={usage} onClearAll={onClearAll} />
      <Composer composer={composer} />

      <div className="feed-header">
        <span className="feed-title">Riwayat Clipboard</span>
        <button type="button" className="clear-btn" onClick={onClearAll}>Bersihkan Semua</button>
      </div>

      {drops.isError && (
        <div className="empty-state" role="alert">
          <p>Gagal mengambil data drops: {drops.error.message}</p>
          <button type="button" className="action-btn" onClick={onSync}>Coba lagi</button>
        </div>
      )}

      <div className="stream-list">
        {visible.map((drop) => (
          <DropCard key={drop.id} drop={drop} onDelete={onDelete} />
        ))}
      </div>

      {drops.isPending && <div className="empty-state"><p>Memuat riwayat...</p></div>}

      {drops.isSuccess && visible.length === 0 && (
        <div className="empty-state" style={{ display: 'flex' }}>
          <div className="empty-state-icon" aria-hidden="true">📬</div>
          <p>Belum ada teks atau file yang dikirim.</p>
          <span style={{ fontSize: '0.8rem' }}>Ketik teks atau kirim gambar dari HP untuk mulai sinkronisasi!</span>
        </div>
      )}
    </div>
  );
}
