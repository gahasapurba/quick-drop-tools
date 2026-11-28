import type { RealtimeStatus } from '../lib/queries';

const STATUS_TEXT: Record<RealtimeStatus, string> = {
  connecting: 'Menghubungkan realtime...',
  connected: '⚡ Realtime Terhubung',
  error: 'Realtime terputus — klik Sync'
};

interface Props {
  email: string;
  status: RealtimeStatus;
  syncing: boolean;
  onSync: () => void;
  onSignOut: () => void;
}

export function AppHeader({ email, status, syncing, onSync, onSignOut }: Props) {
  return (
    <header className="app-header">
      <div className="brand">
        <div className="brand-icon" aria-hidden="true">⚡</div>
        <div>
          <h1 className="brand-title">QuickDrop</h1>
          <div className="brand-tag">
            <span className={`status-dot${status === 'connected' ? ' connected' : ''}`} aria-hidden="true" />
            <span data-testid="realtime-status">{STATUS_TEXT[status]}</span>
            <span className="account-email" data-testid="account-email">{email}</span>
          </div>
        </div>
      </div>
      <div className="header-actions">
        <button type="button" className="action-btn" onClick={onSync} disabled={syncing} title="Muat ulang riwayat">
          🔄 <span>{syncing ? 'Sync...' : 'Sync'}</span>
        </button>
        <button type="button" className="action-btn" onClick={onSignOut} title="Keluar dari QuickDrop di perangkat ini">
          🚪 <span>Keluar</span>
        </button>
      </div>
    </header>
  );
}
