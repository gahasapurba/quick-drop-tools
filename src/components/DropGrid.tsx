import clsx from 'clsx';
import { Inbox } from 'lucide-react';
import { useLayoutEffect, useRef, useState } from 'react';
import { columnsForWidth, distributeColumns } from '../lib/presentation';
import type { Drop } from '../lib/supabase';
import { DropCard } from './DropCard';

/** Lebar wadah → jumlah kolom (ResizeObserver). */
function useColumns() {
  const ref = useRef<HTMLDivElement>(null);
  const [columns, setColumns] = useState(3);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => setColumns(columnsForWidth(el.clientWidth));
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return { ref, columns };
}

interface Props {
  drops: Drop[];
  onDelete: (drop: Drop) => void;
  /** Riwayat kosong karena filter (bukan karena belum ada drop). */
  filtered: boolean;
}

export function DropGrid({ drops, onDelete, filtered }: Props) {
  const { ref, columns } = useColumns();

  return (
    <div ref={ref}>
      {drops.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-3xl border border-dashed border-line-strong px-6 py-14 text-center">
          <Inbox size={28} className="text-dim" aria-hidden="true" />
          <p className="font-semibold">{filtered ? 'Tidak ada drop jenis ini' : 'Belum ada drop'}</p>
          <p className="max-w-xs text-sm text-muted">
            {filtered ? 'Pilih "Semua" untuk melihat seluruh riwayat.' : 'Ketik teks atau kirim foto dari HP — langsung muncul di semua perangkatmu.'}
          </p>
        </div>
      ) : (
        <div className={clsx('grid items-start gap-2.5 sm:gap-4')} style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
          {distributeColumns(drops, columns).map((col, i) => (
            <div key={i} className="flex min-w-0 flex-col gap-2.5 sm:gap-4">
              {col.map((drop) => (
                <DropCard key={drop.id} drop={drop} onDelete={onDelete} />
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function DropGridSkeleton() {
  return (
    <div className="grid grid-cols-2 gap-4 lg:grid-cols-3" aria-label="Memuat riwayat" aria-busy="true">
      {[120, 220, 160, 180, 110, 200].map((h, i) => (
        <div key={i} className="animate-pulse rounded-[18px] border border-line bg-surface" style={{ height: h }} />
      ))}
    </div>
  );
}
