import { LoaderCircle, Lock } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { signIn } from '../lib/supabase';
import { Logo } from '../ui/Logo';

const field =
  'h-11 w-full rounded-xl border border-line bg-page px-3.5 text-[15px] text-ink placeholder:text-dim focus:border-accent focus:outline-none';

export function LoginScreen() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError('');
    if (!email.trim() || !password) {
      setError('Email dan password wajib diisi.');
      return;
    }
    setBusy(true);
    try {
      await signIn(email.trim(), password);
      setPassword('');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="grid min-h-dvh place-items-center px-4 py-10" data-testid="login-screen">
      <form
        onSubmit={onSubmit}
        noValidate
        aria-labelledby="loginTitle"
        className="w-full max-w-sm rounded-3xl border border-line bg-surface p-6 shadow-card sm:p-8"
      >
        <div className="mb-6 flex items-center gap-3">
          <Logo size={44} />
          <div>
            <h1 id="loginTitle" className="text-xl font-bold tracking-tight">Masuk ke QuickDrop</h1>
            <p className="text-sm text-muted">Clipboard lintas perangkatmu</p>
          </div>
        </div>

        <div className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="loginEmail" className="text-sm font-medium text-muted">Email</label>
            <input id="loginEmail" type="email" className={field} autoComplete="username" autoFocus value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="loginPassword" className="text-sm font-medium text-muted">Password</label>
            <input id="loginPassword" type="password" className={field} autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
          </div>
        </div>

        <p className="login-error mt-3 min-h-5 text-sm text-danger" role="alert">{error}</p>

        <button
          type="submit"
          disabled={busy}
          className="mt-2 inline-flex h-11 w-full items-center justify-center gap-2 rounded-full bg-accent text-[15px] font-semibold text-accent-ink transition-colors hover:bg-accent-hover disabled:opacity-70"
        >
          {busy ? <LoaderCircle size={18} className="animate-spin" aria-hidden="true" /> : null}
          {busy ? 'Memeriksa…' : 'Masuk'}
        </button>

        <p className="mt-5 flex items-start gap-2 text-xs leading-relaxed text-muted">
          <Lock size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
          Drop hanya bisa dibuka pemilik akun. Sesi tersimpan di perangkat ini sampai kamu menekan Keluar.
        </p>
      </form>
    </main>
  );
}
