import { useQueryClient } from '@tanstack/react-query';
import type { User } from '@supabase/supabase-js';
import clsx from 'clsx';
import { CircleAlert, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { storageUsage } from '../lib/dropUtils';
import { useDrops, useFileSizes, useRealtimeDrops } from '../lib/queries';
import { signOut, type Drop } from '../lib/supabase';
import type { Theme } from '../lib/theme';
import { useComposer } from '../hooks/useComposer';
import { useGlobalPaste } from '../hooks/useGlobalPaste';
import { usePendingDeletes } from '../hooks/usePendingDeletes';
import { Button } from '../ui/Button';
import { AppHeader } from './AppHeader';
import { Composer } from './Composer';
import { DropGrid, DropGridSkeleton } from './DropGrid';
import { StorageTile } from './StorageTile';
import { useToast } from './Toasts';

type Filter = 'all' | 'text' | 'image' | 'file';
const FILTERS: Array<{ id: Filter; label: string }> = [
  { id: 'all', label: 'Semua' },
  { id: 'text', label: 'Teks' },
  { id: 'image', label: 'Gambar' },
  { id: 'file', label: 'Berkas' }
];

interface Props {
  user: User;
  theme: Theme;
  onToggleTheme: () => void;
}

export function QuickDropApp({ user, theme, onToggleTheme }: Props) {
  const client = useQueryClient();
  const { showToast } = useToast();
  const drops = useDrops();
  const sizes = useFileSizes();
  const composer = useComposer(user.id);
  const { hiddenIds, scheduleDelete } = usePendingDeletes();
  const [filter, setFilter] = useState<Filter>('all');
  useGlobalPaste(composer);

  const status = useRealtimeDrops(user.id, () => showToast('Drop baru diterima', 'success'));

  const visible = useMemo(() => (drops.data ?? []).filter((d) => !hiddenIds.has(d.id)), [drops.data, hiddenIds]);
  const shown = useMemo(() => (filter === 'all' ? visible : visible.filter((d) => d.type === filter)), [filter, visible]);
  const usage = useMemo(() => {
    // Berkas yang sedang menunggu dihapus tidak dihitung
    const hiddenBytes = (drops.data ?? []).filter((d) => hiddenIds.has(d.id)).reduce((n, d) => n + (Number(d.file_size) || 0), 0);
    const u = storageUsage(sizes.data ?? []);
    return hiddenBytes ? storageUsage([u.bytes - hiddenBytes]) : u;
  }, [drops.data, hiddenIds, sizes.data]);

  function onDelete(drop: Drop) {
    scheduleDelete([drop], 'Drop dihapus dalam 5 detik');
  }

  function onClearAll() {
    // "Bersihkan" mengikuti filter yang aktif: hanya drop yang sedang tampil
    if (shown.length === 0) return showToast('Tidak ada drop untuk dibersihkan', 'info');
    const what = filter === 'all' ? 'drop' : FILTERS.find((f) => f.id === filter)!.label.toLowerCase();
    scheduleDelete(shown, `${shown.length} ${what} dihapus dalam 5 detik`);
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
    <div className="mx-auto max-w-[1180px] px-3.5 pt-[max(1rem,env(safe-area-inset-top))] pb-24 sm:px-7 sm:pt-7">
      <AppHeader
        email={user.email ?? ''}
        status={status}
        syncing={drops.isFetching}
        theme={theme}
        onToggleTheme={onToggleTheme}
        onSync={onSync}
        onSignOut={onSignOut}
      />

      <div className="mt-5 mb-7 grid gap-4 sm:mt-6 lg:grid-cols-[1fr_260px]">
        <Composer composer={composer} />
        <StorageTile usage={usage} dropCount={visible.length} />
      </div>

      <main>
        <div className="mb-3.5 flex flex-wrap items-center gap-x-3 gap-y-2">
          <h2 className="text-lg font-bold tracking-tight">Riwayat</h2>
          <div className="flex gap-1 max-sm:order-3 max-sm:w-full max-sm:overflow-x-auto" role="group" aria-label="Filter jenis drop">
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
          <Button icon={<Trash2 size={16} />} onClick={onClearAll} className="h-9" aria-label={filter === 'all' ? 'Bersihkan semua drop' : 'Bersihkan drop yang tampil'}>
            Bersihkan
          </Button>
        </div>

        {drops.isError ? (
          <div className="flex flex-col items-center gap-3 rounded-3xl border border-danger bg-danger-tint px-6 py-10 text-center" role="alert">
            <CircleAlert size={24} className="text-danger" aria-hidden="true" />
            <p className="text-sm">Gagal mengambil riwayat: {drops.error.message}</p>
            <Button onClick={onSync}>Coba lagi</Button>
          </div>
        ) : drops.isPending ? (
          <DropGridSkeleton />
        ) : (
          <DropGrid drops={shown} onDelete={onDelete} filtered={filter !== 'all' && visible.length > 0} />
        )}
      </main>
    </div>
  );
}
