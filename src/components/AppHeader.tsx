import clsx from 'clsx';
import { LogOut, Moon, RefreshCw, Settings, Sun } from 'lucide-react';
import type { RealtimeStatus } from '../lib/queries';
import type { Theme } from '../lib/theme';
import { Button, IconButton } from '../ui/Button';
import { Logo } from '../ui/Logo';

const STATUS: Record<RealtimeStatus, { text: string; dot: string }> = {
  connecting: { text: 'Menghubungkan…', dot: 'bg-dim' },
  connected: { text: 'Realtime Terhubung', dot: 'bg-ok' },
  error: { text: 'Realtime terputus — tekan Sinkron', dot: 'bg-danger' }
};

interface Props {
  email: string;
  status: RealtimeStatus;
  syncing: boolean;
  theme: Theme;
  onToggleTheme: () => void;
  onSync: () => void;
  onOpenSettings: () => void;
  onSignOut: () => void;
}

export function AppHeader({ email, status, syncing, theme, onToggleTheme, onSync, onOpenSettings, onSignOut }: Props) {
  const s = STATUS[status];
  return (
    <header className="flex items-center gap-3 sm:gap-4">
      <Logo />
      <div className="min-w-0 flex-1">
        <h1 className="text-xl leading-tight font-bold tracking-tight">QuickDrop</h1>
        <p className="flex min-w-0 items-center gap-1.5 text-[13px] text-muted">
          <span className={clsx('size-2 shrink-0 rounded-full', s.dot)} aria-hidden="true" />
          <span data-testid="realtime-status" className="truncate">{s.text}</span>
          <span className="truncate text-dim max-sm:hidden" aria-label="Akun">
            · <span data-testid="account-email">{email}</span>
          </span>
        </p>
      </div>
      <IconButton label={theme === 'dark' ? 'Mode terang' : 'Mode gelap'} onClick={onToggleTheme}>
        {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
      </IconButton>
      <IconButton label="Sinkron ulang" onClick={onSync} disabled={syncing}>
        <RefreshCw size={18} className={clsx(syncing && 'animate-spin')} />
      </IconButton>
      <IconButton label="Pengaturan" onClick={onOpenSettings}>
        <Settings size={18} />
      </IconButton>
      <Button icon={<LogOut size={16} />} onClick={onSignOut} title="Keluar dari QuickDrop di perangkat ini" collapseLabel>
        Keluar
      </Button>
    </header>
  );
}
