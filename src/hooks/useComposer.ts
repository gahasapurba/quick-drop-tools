import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useState } from 'react';
import { MAX_TEXT_LENGTH } from '../lib/config';
import { oversizedFiles } from '../lib/dropUtils';
import { addDropToCache } from '../lib/queries';
import { insertTextDrop, uploadFileDrop } from '../lib/supabase';
import { useToast } from '../components/Toasts';

/**
 * State & aksi kotak kirim: teks dan lampiran bisa dikirim bersamaan (teks dulu, lalu berkas
 * berurutan). Drop terkirim langsung tampil; berkas yang sudah terkirim keluar dari antrean.
 */
export function useComposer(userId: string) {
  const client = useQueryClient();
  const { showToast } = useToast();
  const [text, setText] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [progress, setProgress] = useState<string | null>(null); // null = tidak sedang mengirim

  const addFiles = useCallback((list: Iterable<File>) => {
    const added = Array.from(list);
    if (added.length > 0) setFiles((prev) => [...prev, ...added]);
  }, []);
  const removeFile = useCallback((index: number) => setFiles((prev) => prev.filter((_, i) => i !== index)), []);
  const clearFiles = useCallback(() => setFiles([]), []);

  const send = useCallback(async () => {
    if (progress !== null) return;
    const content = text.trim();
    if (!content && files.length === 0) return showToast('Tulis teks atau lampirkan berkas dulu', 'error');
    if (content.length > MAX_TEXT_LENGTH) return showToast(`Teks maksimal ${MAX_TEXT_LENGTH.toLocaleString('id-ID')} karakter`, 'error');
    const tooBig = oversizedFiles(files);
    if (tooBig.length > 0) return showToast(`Maks 50 MB per berkas: ${tooBig.map((f) => f.name).join(', ')}`, 'error');

    let sent = 0;
    try {
      if (content) {
        setProgress('Mengirim…');
        addDropToCache(client, await insertTextDrop(content));
        setText('');
        sent++;
      }
      for (const [i, file] of files.entries()) {
        setProgress(`Mengunggah ${i + 1}/${files.length}…`);
        addDropToCache(client, await uploadFileDrop(userId, file));
        sent++;
        setFiles((prev) => prev.filter((f) => f !== file));
      }
      showToast(sent === 1 ? 'Terkirim' : `${sent} item terkirim`, 'success');
    } catch (err) {
      showToast(`Gagal mengirim: ${(err as Error).message}`, 'error');
    } finally {
      setProgress(null);
    }
  }, [client, files, progress, showToast, text, userId]);

  return { text, setText, files, addFiles, removeFile, clearFiles, send, progress };
}

export type ComposerState = ReturnType<typeof useComposer>;
