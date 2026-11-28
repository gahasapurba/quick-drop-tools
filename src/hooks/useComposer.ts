import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useState } from 'react';
import { MAX_TEXT_LENGTH } from '../lib/config';
import { oversizedFiles } from '../lib/dropUtils';
import { addDropToCache } from '../lib/queries';
import { insertTextDrop, uploadFileDrop } from '../lib/supabase';
import { useToast } from '../components/Toasts';

export type ComposerTab = 'text' | 'file';

/** State & aksi kotak kirim (teks / multi-berkas). Drop terkirim langsung tampil di riwayat. */
export function useComposer(userId: string) {
  const client = useQueryClient();
  const { showToast } = useToast();
  const [tab, setTab] = useState<ComposerTab>('text');
  const [text, setText] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [progress, setProgress] = useState<string | null>(null); // null = tidak sedang mengirim

  const addFiles = useCallback((list: Iterable<File>) => {
    const added = Array.from(list);
    if (added.length > 0) setFiles((prev) => [...prev, ...added]);
  }, []);
  const removeFile = useCallback((index: number) => setFiles((prev) => prev.filter((_, i) => i !== index)), []);
  const clearFiles = useCallback(() => setFiles([]), []);
  const reset = useCallback(() => {
    setText('');
    setFiles([]);
    setTab('text');
  }, []);

  const send = useCallback(async () => {
    if (progress !== null) return;
    try {
      if (tab === 'text') {
        const content = text.trim();
        if (!content) return showToast('Teks tidak boleh kosong', 'error');
        if (content.length > MAX_TEXT_LENGTH) return showToast(`Teks maksimal ${MAX_TEXT_LENGTH.toLocaleString('id-ID')} karakter`, 'error');
        setProgress('⏳ Mengirim...');
        addDropToCache(client, await insertTextDrop(content));
        setText('');
        showToast('🚀 Teks terkirim!', 'success');
        return;
      }

      if (files.length === 0) return showToast('Pilih foto / file terlebih dahulu', 'error');
      const tooBig = oversizedFiles(files);
      if (tooBig.length > 0) return showToast(`Maks 50 MB per berkas: ${tooBig.map((f) => f.name).join(', ')}`, 'error');

      // Berurutan: berkas yang sudah terkirim langsung tampil & keluar dari antrean
      let sent = 0;
      for (const [i, file] of files.entries()) {
        setProgress(`⏳ Mengunggah (${i + 1}/${files.length})...`);
        addDropToCache(client, await uploadFileDrop(userId, file));
        sent++;
        setFiles((prev) => prev.filter((f) => f !== file));
      }
      showToast(`🎉 Berhasil mengirim ${sent} item!`, 'success');
    } catch (err) {
      showToast(`Gagal mengirim: ${(err as Error).message}`, 'error');
    } finally {
      setProgress(null);
    }
  }, [client, files, progress, showToast, tab, text, userId]);

  return { tab, setTab, text, setText, files, addFiles, removeFile, clearFiles, reset, send, progress };
}

export type ComposerState = ReturnType<typeof useComposer>;
