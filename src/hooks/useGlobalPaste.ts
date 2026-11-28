import { useEffect, useRef } from 'react';
import type { ComposerState } from './useComposer';
import { useToast } from '../components/Toasts';

/** Cmd/Ctrl+V di mana saja (di luar kolom isian): gambar → tab berkas, teks → kotak teks. */
export function useGlobalPaste(composer: ComposerState) {
  const { showToast } = useToast();
  const latest = useRef(composer);
  latest.current = composer;

  useEffect(() => {
    function onPaste(e: ClipboardEvent) {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'TEXTAREA' || target.tagName === 'INPUT' || target.isContentEditable)) return;
      if (!e.clipboardData) return;

      const images = Array.from(e.clipboardData.items)
        .filter((item) => item.type.startsWith('image/'))
        .map((item) => item.getAsFile())
        .filter((f): f is File => Boolean(f));

      const { setTab, addFiles, setText } = latest.current;
      if (images.length > 0) {
        e.preventDefault();
        setTab('file');
        addFiles(images);
        showToast(`📸 ${images.length} gambar terdeteksi dari clipboard!`, 'success');
        return;
      }

      const pasted = e.clipboardData.getData('text');
      if (pasted) {
        e.preventDefault();
        setTab('text');
        setText(pasted);
        requestAnimationFrame(() => document.getElementById('dropText')?.focus());
        showToast('📋 Teks di-paste ke box input', 'success');
      }
    }
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [showToast]);
}
