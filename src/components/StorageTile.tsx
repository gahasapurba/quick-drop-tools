import clsx from 'clsx';
import { TriangleAlert } from 'lucide-react';
import type { StorageUsage } from '../lib/dropUtils';
import { formatBytes } from '../lib/format';

interface Props {
  usage: StorageUsage;
  dropCount: number;
}

export function StorageTile({ usage, dropCount }: Props) {
  const pct = usage.percent.toFixed(1);
  const bar = usage.level === 'critical' ? 'bg-danger' : usage.level === 'warning' ? 'bg-warn' : 'bg-accent-soft';
  return (
    <section
      aria-label="Penyimpanan"
      className="flex flex-col justify-between gap-3 rounded-3xl bg-tile p-5 text-tile-ink max-lg:flex-row max-lg:flex-wrap max-lg:items-center"
    >
      <div className="max-lg:order-1">
        <p className="text-xs text-tile-muted">Penyimpanan</p>
        <p className="text-3xl leading-tight font-bold tracking-tight max-lg:text-xl" data-testid="storage-value">
          {formatBytes(usage.bytes)}
        </p>
      </div>
      <div
        className="h-1.5 overflow-hidden rounded-full bg-tile-track max-lg:order-3 max-lg:basis-full"
        role="progressbar"
        aria-label="Pemakaian storage"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Number(pct)}
        aria-valuetext={`${formatBytes(usage.bytes)} dari 1 GB (${pct}%)`}
      >
        <div className={clsx('h-full rounded-full', bar)} style={{ width: `${Math.max(1, usage.percent)}%` }} />
      </div>
      <p className="text-xs text-tile-muted max-lg:order-2 max-lg:text-right">
        dari 1 GB · {dropCount} drop · {pct}%
      </p>
      {usage.level !== 'normal' && (
        <p className="flex items-start gap-1.5 text-xs font-medium max-lg:order-4 max-lg:basis-full" role="alert">
          <TriangleAlert size={14} className="mt-px shrink-0" aria-hidden="true" />
          {usage.level === 'critical'
            ? 'Storage hampir penuh. Hapus berkas lama agar bisa mengirim lagi.'
            : 'Storage mendekati batas 1 GB.'}
        </p>
      )}
    </section>
  );
}
