import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { LoginScreen } from './components/LoginScreen';
import { QuickDropApp } from './components/QuickDropApp';
import { useSession } from './lib/queries';
import { useTheme } from './lib/theme';

export function App() {
  const session = useSession();
  const { theme, toggle } = useTheme();
  const client = useQueryClient();
  const lastUser = useRef<string | null>(null);

  // Ganti/keluar akun: buang semua data di memori agar tidak terlihat pengguna berikutnya
  useEffect(() => {
    if (session === undefined) return;
    const userId = session?.user.id ?? null;
    if (lastUser.current !== userId) client.clear();
    lastUser.current = userId;
  }, [session, client]);

  if (session === undefined) {
    return (
      <div className="grid min-h-dvh place-items-center text-sm text-muted" role="status">
        Memeriksa sesi…
      </div>
    );
  }

  if (!session) {
    return <LoginScreen />;
  }

  // key: komponen dibuat ulang per pengguna (state composer, timer hapus, kanal realtime)
  return <QuickDropApp key={session.user.id} user={session.user} theme={theme} onToggleTheme={toggle} />;
}
