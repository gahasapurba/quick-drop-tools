import type { StorageUsage } from '../lib/dropUtils';
import { formatBytes } from '../lib/format';

interface Props {
  usage: StorageUsage;
  onClearAll: () => void;
}

export function StorageMeter({ usage, onClearAll }: Props) {
  const used = formatBytes(usage.bytes);
  const pct = usage.percent.toFixed(1);
  const barClass = usage.level === 'critical' ? ' danger' : usage.level === 'warning' ? ' warning' : '';

  return (
    <>
      <div className="storage-meter-card">
        <div className="storage-meter-header">
          <div className="storage-title">
            <span>💾 Storage Supabase (Maks 1 GB)</span>
          </div>
          <span className="storage-val" data-testid="storage-value">{`${used} / 1 GB (${pct}%)`}</span>
        </div>
        <div
          className="storage-progress-track"
          role="progressbar"
          aria-label="Pemakaian storage"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Number(pct)}
        >
          <div className={`storage-progress-bar${barClass}`} style={{ width: `${Math.max(1, usage.percent)}%` }} />
        </div>
      </div>

      {usage.level !== 'normal' && (
        <div className={`storage-warning-banner${usage.level === 'critical' ? ' critical' : ''}`} style={{ display: 'flex' }}>
          <span className="warning-icon" aria-hidden="true">⚠️</span>
          <div className="warning-text">
            {usage.level === 'critical' ? (
              <>
                <strong>⚠️ Storage Kritis! ({pct}% Terpakai)</strong>
                <p>Kapasitas hampir habis ({used} dari 1 GB). Hapus file/foto lama agar bisa kirim file baru.</p>
              </>
            ) : (
              <>
                <strong>⚠️ Storage Mendekati Batas ({pct}% Terpakai)</strong>
                <p>Kamu sudah menggunakan {used} dari 1 GB kuota Supabase.</p>
              </>
            )}
          </div>
          <button
            type="button"
            className="action-btn btn-delete"
            onClick={onClearAll}
            style={{ padding: '0.35rem 0.65rem', fontSize: '0.75rem' }}
          >
            Bersihkan
          </button>
        </div>
      )}
    </>
  );
}
