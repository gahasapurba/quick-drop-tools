import { useState, type FormEvent } from 'react';
import { signIn } from '../lib/supabase';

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
    <div className="modal-overlay open" role="dialog" aria-modal="true" aria-labelledby="loginTitle" data-testid="login-screen">
      <form className="modal-card" onSubmit={onSubmit} noValidate>
        <div className="modal-header">
          <h2 className="modal-title" id="loginTitle">🔒 Masuk ke QuickDrop</h2>
        </div>
        <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', lineHeight: 1.5 }}>
          Drop hanya bisa dibuka pemilik akun. Sesi tersimpan di perangkat ini sampai kamu menekan <b>Keluar</b>.
        </p>

        <div className="form-group">
          <label htmlFor="loginEmail">Email</label>
          <input
            type="email"
            id="loginEmail"
            className="form-input"
            autoComplete="username"
            autoFocus
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>

        <div className="form-group">
          <label htmlFor="loginPassword">Password</label>
          <input
            type="password"
            id="loginPassword"
            className="form-input"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>

        <p className="login-error" role="alert">{error}</p>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '0.25rem' }}>
          <button type="submit" className="btn-primary" disabled={busy}>
            {busy ? 'Memeriksa...' : 'Masuk'}
          </button>
        </div>
      </form>
    </div>
  );
}
