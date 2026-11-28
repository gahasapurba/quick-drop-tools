import { useQueryClient } from '@tanstack/react-query';
import clsx from 'clsx';
import { Check, LoaderCircle } from 'lucide-react';
import { useState } from 'react';
import { RETENTION_OPTIONS } from '../lib/presentation';
import { dropKeys, useRetention } from '../lib/queries';
import { saveRetentionDays } from '../lib/supabase';
import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { useToast } from './Toasts';

export function SettingsDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const client = useQueryClient();
  const { showToast } = useToast();
  const retention = useRetention();
  const [saving, setSaving] = useState<number | null | 'none'>('none');

  async function choose(days: number | null) {
    if (days === retention.data) return;
    setSaving(days);
    try {
      await saveRetentionDays(days);
      client.setQueryData(dropKeys.settings, days);
      showToast(days === null ? 'Drop disimpan tanpa batas waktu' : `Drop yang tidak disematkan terhapus setelah ${days} hari`, 'success');
    } catch (err) {
      showToast(`Gagal menyimpan: ${(err as Error).message}`, 'error');
    } finally {
      setSaving('none');
    }
  }

  return (
    <Dialog open={open} onClose={onClose} title="Pengaturan" footer={<Button onClick={onClose}>Selesai</Button>}>
      <fieldset className="space-y-3">
        <legend className="mb-1 font-semibold">Masa simpan drop</legend>
        <p className="text-sm text-muted">
          Drop yang <b>tidak disematkan</b> terhapus otomatis (beserta berkasnya) setelah masa ini — setiap malam, sesudah backup harian. Drop yang disematkan tidak pernah terhapus.
        </p>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" role="radiogroup" aria-label="Masa simpan">
          {RETENTION_OPTIONS.map((opt) => {
            const selected = retention.data === opt.days;
            return (
              <button
                key={opt.label}
                type="button"
                role="radio"
                aria-checked={selected}
                disabled={retention.isPending || saving !== 'none'}
                onClick={() => choose(opt.days)}
                className={clsx(
                  'flex h-12 items-center justify-center gap-1.5 rounded-xl border text-sm font-semibold transition-colors disabled:opacity-70',
                  selected ? 'border-accent bg-accent-tint text-accent' : 'border-line text-muted hover:border-line-strong hover:text-ink'
                )}
              >
                {saving === opt.days ? <LoaderCircle size={15} className="animate-spin" aria-hidden="true" /> : selected ? <Check size={15} aria-hidden="true" /> : null}
                {opt.label}
              </button>
            );
          })}
        </div>
      </fieldset>
    </Dialog>
  );
}
