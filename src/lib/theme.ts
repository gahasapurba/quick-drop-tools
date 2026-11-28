import { useCallback, useEffect, useState } from 'react';

export type Theme = 'light' | 'dark';
const KEY = 'qd_theme_choice';
const media = () => window.matchMedia('(prefers-color-scheme: dark)');

function storedChoice(): Theme | null {
  try {
    const v = localStorage.getItem(KEY);
    return v === 'light' || v === 'dark' ? v : null;
  } catch {
    return null;
  }
}

function apply(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#121110' : '#faf8f5');
}

/** Tema mengikuti OS sampai pengguna memilih sendiri; pilihan disimpan per perangkat. */
export function useTheme() {
  const [theme, setTheme] = useState<Theme>(() => storedChoice() ?? (media().matches ? 'dark' : 'light'));

  useEffect(() => apply(theme), [theme]);

  useEffect(() => {
    const mq = media();
    const onChange = () => {
      if (!storedChoice()) setTheme(mq.matches ? 'dark' : 'light');
    };
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const toggle = useCallback(() => {
    setTheme((prev) => {
      const next: Theme = prev === 'dark' ? 'light' : 'dark';
      try {
        localStorage.setItem(KEY, next);
      } catch {
        /* storage diblokir: pilihan berlaku sampai halaman ditutup */
      }
      return next;
    });
  }, []);

  return { theme, toggle };
}
