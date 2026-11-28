import { useQueryClient } from '@tanstack/react-query';
import type { User } from '@supabase/supabase-js';
import clsx from 'clsx';
import { ChevronDown, CircleAlert, LoaderCircle, Pin, Search, Trash2, X } from 'lucide-react';
import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { storageUsage } from '../lib/dropUtils';
import { dropKeys, replaceDropInCache, useDropStats, useFeed, usePinned, useRealtimeDrops, useRetention } from '../lib/queries';
import { signOut, updateDrop, type Drop, type DropFilter } from '../lib/supabase';
import type { Theme } from '../lib/theme';
import { useComposer } from '../hooks/useComposer';
import { useGlobalPaste } from '../hooks/useGlobalPaste';
import { usePendingDeletes } from '../hooks/usePendingDeletes';
import { Button } from '../ui/Button';
import { AppHeader } from './AppHeader';
import { Composer } from './Composer';
import type { DropActions } from './DropCard';
import { DropGrid, DropGridSkeleton } from './DropGrid';
import { EditDropDialog } from './EditDropDialog';
import { SettingsDialog } from './SettingsDialog';
import { StorageTile } from './StorageTile';
import { useToast } from './Toasts';

const FILTERS: Array<{ id: DropFilter; label: string }> = [
  { id: 'all', label: 'Semua' },
  { id: 'text', label: 'Teks' },
  { id: 'image', label: 'Gambar' },
  { id: 'file', label: 'Berkas' }
];

/** Nilai yang baru berubah setelah pengguna berhenti mengetik. */
function useDebounced<T>(value: T, ms: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return debounced;
}

interface Props {
  user: User;
  theme: Theme;
  onToggleTheme: () => void;
}

export function QuickDropApp({ user, theme, onToggleTheme }: Props) {
  const client = useQueryClient();
  const { showToast } = useToast();
  const [filter, setFilter] = useState<DropFilter>('all');
  const [search, setSearch] = useState('');
  const q = useDeferredValue(useDebounced(search.trim(), 300));
  const searching = q !== '';

  const feed = useFeed({ type: filter, q });
  const pinned = usePinned();
  const stats = useDropStats();
  const retention = useRetention();
  const composer = useComposer(user.id);
  const { hiddenIds, scheduleDelete } = usePendingDeletes();
  const [editing, setEditing] = useState<Drop | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  useGlobalPaste(composer);

  const status = useRealtimeDrops(user.id, () => showToast('Drop baru diterima', 'success'));

  const feedDrops = useMemo(() => (feed.data?.pages.flatMap((p) => p.rows) ?? []).filter((d) => !hiddenIds.has(d.id)), [feed.data, hiddenIds]);
  const pinnedDrops = useMemo(
    () => (pinned.data ?? []).filter((d) => !hiddenIds.has(d.id) && (filter === 'all' || d.type === filter)),
    [pinned.data, hiddenIds, filter]
  );
  const usage = useMemo(() => {
    // Berkas yang sedang menunggu dihapus tidak dihitung
    const all = [...(pinned.data ?? []), ...(feed.data?.pages.flatMap((p) => p.rows) ?? [])];
    const hiddenBytes = all.filter((d) => hiddenIds.has(d.id)).reduce((n, d) => n + (Number(d.file_size) || 0), 0);
    const u = storageUsage(stats.data?.sizes ?? []);
    return hiddenBytes ? storageUsage([u.bytes - hiddenBytes]) : u;
  }, [pinned.data, feed.data, hiddenIds, stats.data]);

  const actions: DropActions = {
    retentionDays: retention.data,
    onDelete: (drop) => scheduleDelete([drop], drop.pinned ? 'Drop yang disematkan dihapus dalam 5 detik' : 'Drop dihapus dalam 5 detik'),
    onEdit: setEditing,
    onTogglePin: async (drop) => {
      try {
        replaceDropInCache(client, await updateDrop(drop.id, { pinned: !drop.pinned }));
        showToast(drop.pinned ? 'Sematan dilepas' : 'Disematkan — tidak akan terhapus otomatis', 'success');
      } catch (err) {
        showToast(`Gagal: ${(err as Error).message}`, 'error');
      }
    }
  };

  function onClearAll() {
    // Hanya riwayat yang sedang tampil & tidak disematkan
    const targets = feedDrops.filter((d) => !d.pinned);
    if (targets.length === 0) return showToast('Tidak ada drop (yang tidak disematkan) untuk dibersihkan', 'info');
    scheduleDelete(targets, `${targets.length} drop dihapus dalam 5 detik`);
  }

  async function onSync() {
    await client.invalidateQueries({ queryKey: dropKeys.all });
  }

  async function onSignOut() {
    try {
      await signOut();
    } catch (err) {
      showToast(`Gagal keluar: ${(err as Error).message}`, 'error');
    }
  }

  const loading = feed.isPending || (!searching && pinned.isPending);
  const typeLabel = FILTERS.find((f) => f.id === filter)!.label.toLowerCase();

  return (
    <div className="mx-auto max-w-[1180px] px-3.5 pt-[max(1rem,env(safe-area-inset-top))] pb-24 sm:px-7 sm:pt-7">
      <AppHeader
        email={user.email ?? ''}
        status={status}
        syncing={feed.isFetching && !feed.isFetchingNextPage}
        theme={theme}
        onToggleTheme={onToggleTheme}
        onSync={onSync}
        onOpenSettings={() => setSettingsOpen(true)}
        onSignOut={onSignOut}
      />

      <div className="mt-5 mb-7 grid gap-4 sm:mt-6 lg:grid-cols-[1fr_260px]">
        <Composer composer={composer} />
        <StorageTile usage={usage} dropCount={stats.data?.total ?? 0} />
      </div>

      <main>
        <div className="mb-3.5 flex flex-wrap items-center gap-x-3 gap-y-2.5">
          <h2 className="text-lg font-bold tracking-tight">Riwayat</h2>
          <div className="flex gap-1 max-md:order-3 max-md:w-full max-md:overflow-x-auto" role="group" aria-label="Filter jenis drop">
            {FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                aria-pressed={filter === f.id}
                onClick={() => setFilter(f.id)}
                className={clsx(
                  'h-8 shrink-0 rounded-full px-3.5 text-[13px] font-medium transition-colors',
                  filter === f.id ? 'bg-ink text-page' : 'text-muted hover:bg-subtle hover:text-ink'
                )}
              >
                {f.label}
              </button>
            ))}
          </div>
          <span className="flex-1" />
          <div className="relative max-md:order-4 max-md:w-full md:w-64">
            <Search size={16} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-dim" aria-hidden="true" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') setSearch('');
              }}
              placeholder="Cari teks atau nama berkas…"
              aria-label="Cari di riwayat"
              className="h-9 w-full rounded-full border border-line bg-surface pr-9 pl-9 text-sm text-ink placeholder:text-dim focus:border-accent focus:outline-none [&::-webkit-search-cancel-button]:hidden"
            />
            {search && (
              <button type="button" onClick={() => setSearch('')} aria-label="Hapus pencarian" className="absolute top-1/2 right-1.5 grid size-7 -translate-y-1/2 place-items-center rounded-full text-muted hover:bg-subtle hover:text-ink">
                <X size={15} />
              </button>
            )}
          </div>
          <Button icon={<Trash2 size={16} />} onClick={onClearAll} className="h-9" aria-label="Bersihkan drop yang tampil (kecuali yang disematkan)" title="Hapus drop yang tampil, kecuali yang disematkan">
            Bersihkan
          </Button>
        </div>

        {searching && (
          <p className="mb-3 text-sm text-muted" role="status">
            {feed.isPending ? 'Mencari…' : `${feedDrops.length}${feed.hasNextPage ? '+' : ''} hasil untuk “${q}”${filter !== 'all' ? ` · ${typeLabel}` : ''}`}
          </p>
        )}

        {feed.isError ? (
          <div className="flex flex-col items-center gap-3 rounded-3xl border border-danger bg-danger-tint px-6 py-10 text-center" role="alert">
            <CircleAlert size={24} className="text-danger" aria-hidden="true" />
            <p className="text-sm">Gagal mengambil riwayat: {feed.error.message}</p>
            <Button onClick={onSync}>Coba lagi</Button>
          </div>
        ) : loading ? (
          <DropGridSkeleton />
        ) : (
          <>
            {!searching && pinnedDrops.length > 0 && (
              <section aria-labelledby="pinned-title" className="mb-7">
                <h3 id="pinned-title" className="mb-2.5 flex items-center gap-1.5 text-sm font-semibold text-muted">
                  <Pin size={15} className="text-accent" aria-hidden="true" />
                  Disematkan
                  <span className="font-normal text-dim">· tidak terhapus otomatis</span>
                </h3>
                <DropGrid drops={pinnedDrops} actions={actions} empty={null} />
              </section>
            )}

            {!searching && pinnedDrops.length > 0 && feedDrops.length > 0 && <h3 className="mb-2.5 text-sm font-semibold text-muted">Terbaru</h3>}

            <DropGrid
              drops={feedDrops}
              actions={actions}
              empty={
                searching
                  ? { title: 'Tidak ditemukan', hint: 'Coba kata lain, atau pilih filter "Semua".' }
                  : pinnedDrops.length > 0
                    ? null
                    : filter !== 'all'
                      ? { title: 'Tidak ada drop jenis ini', hint: 'Pilih "Semua" untuk melihat seluruh riwayat.' }
                      : { title: 'Belum ada drop', hint: 'Ketik teks atau kirim foto dari HP — langsung muncul di semua perangkatmu.' }
              }
            />

            {feed.hasNextPage && (
              <div className="mt-6 flex justify-center">
                <Button
                  onClick={() => feed.fetchNextPage()}
                  disabled={feed.isFetchingNextPage}
                  icon={feed.isFetchingNextPage ? <LoaderCircle size={16} className="animate-spin" /> : <ChevronDown size={16} />}
                >
                  {feed.isFetchingNextPage ? 'Memuat…' : 'Muat lebih banyak'}
                </Button>
              </div>
            )}
          </>
        )}
      </main>

      <EditDropDialog drop={editing} onClose={() => setEditing(null)} />
      <SettingsDialog open={settingsOpen} onClose={() => setSettingsOpen(false)} />
    </div>
  );
}
