import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { LoginScreen } from './components/LoginScreen';
import { QuickDropApp } from './components/QuickDropApp';
import { useSession } from './lib/queries';

export function App() {
  const session = useSession();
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
      <div className="app-container">
        <div className="empty-state" style={{ display: 'flex' }}>
          <p>Memeriksa sesi...</p>
        </div>
      </div>
    );
  }

  if (!session) {
    return (
      <>
        <div className="app-container locked-preview" aria-hidden="true" />
        <LoginScreen />
      </>
    );
  }

  // key: komponen dibuat ulang per pengguna (state composer, timer hapus, kanal realtime)
  return <QuickDropApp key={session.user.id} user={session.user} />;
}
