import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { MAX_TEXT_LENGTH } from '../lib/config';
import { oversizedFiles } from '../lib/dropUtils';
import { pendingKey, readPending, toPending, withoutPending, writePending, type PendingFile } from '../lib/pendingUploads';
import { addDropToCache } from '../lib/queries';
import { insertTextDrop, uploadFileDrop } from '../lib/supabase';
import { useToast } from '../components/Toasts';

export const fileKey = (f: Pick<File, 'name' | 'size' | 'lastModified'>) => pendingKey(toPending(f));

/**
 * Selama mengunggah: cegah tarik-untuk-muat-ulang (overscroll), minta konfirmasi sebelum halaman
 * ditinggalkan, dan jaga layar tetap menyala (Wake Lock) agar Safari tidak menghentikan unggahan.
 */
function useUploadGuards(active: boolean) {
  useEffect(() => {
    if (!active) return;
    const html = document.documentElement;
    const prevHtml = html.style.overscrollBehaviorY;
    const prevBody = document.body.style.overscrollBehaviorY;
    html.style.overscrollBehaviorY = 'none';
    document.body.style.overscrollBehaviorY = 'none';

    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);

    let lock: WakeLockSentinel | null = null;
    let disposed = false;
    const requestLock = async () => {
      try {
        const l = await navigator.wakeLock?.request('screen');
        if (disposed) l?.release().catch(() => {});
        else lock = l ?? null;
      } catch {
        /* tidak didukung / ditolak: abaikan */
      }
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible' && (!lock || lock.released)) void requestLock();
    };
    void requestLock();
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      disposed = true;
      html.style.overscrollBehaviorY = prevHtml;
      document.body.style.overscrollBehaviorY = prevBody;
      window.removeEventListener('beforeunload', onBeforeUnload);
      document.removeEventListener('visibilitychange', onVisible);
      lock?.release().catch(() => {});
    };
  }, [active]);
}

/**
 * State & aksi kotak kirim: teks dan lampiran bisa dikirim bersamaan (teks dulu, lalu berkas
 * berurutan, resumable). Drop terkirim langsung tampil; berkas yang sudah terkirim keluar dari
 * antrean. Antrean yang belum selesai diingat (localStorage) agar bisa dilanjutkan setelah reload.
 */
export function useComposer(userId: string) {
  const client = useQueryClient();
  const { showToast } = useToast();
  const [text, setText] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [progress, setProgress] = useState<string | null>(null); // null = tidak sedang mengirim
  const [fileProgress, setFileProgress] = useState<Record<string, number>>({}); // fileKey → 0..1
  const [pending, setPending] = useState<PendingFile[]>(() => readPending());
  useUploadGuards(progress !== null);

  const addFiles = useCallback((list: Iterable<File>) => {
    const added = Array.from(list);
    if (added.length > 0) setFiles((prev) => [...prev, ...added]);
  }, []);
  /** Berkas yang sengaja dibatalkan juga keluar dari daftar "terputus". */
  const forget = useCallback((removed: File[]) => {
    const keys = new Set(removed.map(fileKey));
    const remaining = readPending().filter((p) => !keys.has(pendingKey(p)));
    writePending(remaining);
    setPending(remaining);
  }, []);
  const removeFile = useCallback((index: number) => {
    setFiles((prev) => {
      if (prev[index]) forget([prev[index]]);
      return prev.filter((_, i) => i !== index);
    });
  }, [forget]);
  const clearFiles = useCallback(() => {
    setFiles((prev) => {
      forget(prev);
      return [];
    });
  }, [forget]);
  const dismissPending = useCallback(() => {
    writePending([]);
    setPending([]);
  }, []);

  /** Berkas terputus yang belum dipilih ulang. */
  const queuedKeys = useMemo(() => new Set(files.map(fileKey)), [files]);
  const pendingNotQueued = useMemo(() => pending.filter((p) => !queuedKeys.has(pendingKey(p))), [pending, queuedKeys]);
  const pendingKeys = useMemo(() => new Set(pending.map(pendingKey)), [pending]);

  const send = useCallback(async () => {
    if (progress !== null) return;
    const content = text.trim();
    if (!content && files.length === 0) return showToast('Tulis teks atau lampirkan berkas dulu', 'error');
    if (content.length > MAX_TEXT_LENGTH) return showToast(`Teks maksimal ${MAX_TEXT_LENGTH.toLocaleString('id-ID')} karakter`, 'error');
    const tooBig = oversizedFiles(files);
    if (tooBig.length > 0) return showToast(`Maks 50 MB per berkas: ${tooBig.map((f) => f.name).join(', ')}`, 'error');

    // Ingat antrean (gabung dengan sisa sebelumnya) agar bisa dilanjutkan bila halaman dimuat ulang
    const queue = [...readPending(), ...files.map(toPending)];
    writePending(queue.filter((f, i) => queue.findIndex((g) => pendingKey(g) === pendingKey(f)) === i));

    let sent = 0;
    try {
      if (content) {
        setProgress('Mengirim…');
        addDropToCache(client, await insertTextDrop(content));
        setText('');
        sent++;
      }
      for (const [i, file] of files.entries()) {
        const key = fileKey(file);
        const label = files.length > 1 ? `Mengunggah ${i + 1}/${files.length}` : 'Mengunggah';
        setProgress(`${label}…`);
        const drop = await uploadFileDrop(userId, file, (done, total) => {
          const ratio = total ? done / total : 0;
          setFileProgress((p) => ({ ...p, [key]: ratio }));
          setProgress(`${label} · ${Math.floor(ratio * 100)}%`);
        });
        addDropToCache(client, drop);
        sent++;
        setFiles((prev) => prev.filter((f) => f !== file));
        const remaining = withoutPending(readPending(), toPending(file));
        writePending(remaining);
        setPending(remaining);
      }
      showToast(sent === 1 ? 'Terkirim' : `${sent} item terkirim`, 'success');
    } catch (err) {
      showToast(
        `Unggahan terhenti: ${(err as Error).message}. Tekan Kirim lagi untuk melanjutkan dari posisi terakhir.`,
        'error'
      );
    } finally {
      setProgress(null);
      setFileProgress({});
      setPending(readPending());
    }
  }, [client, files, progress, showToast, text, userId]);

  return {
    text, setText, files, addFiles, removeFile, clearFiles, send, progress,
    fileProgress, pendingNotQueued, pendingKeys, dismissPending
  };
}

export type ComposerState = ReturnType<typeof useComposer>;
