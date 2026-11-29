"use client";

import { FormEvent, ReactNode, useEffect, useState } from 'react';
import { ArrowRight, Activity, Eye, EyeOff, LockKeyhole, LogOut, ShieldCheck } from 'lucide-react';

export default function AuthGate({ children }: { children: ReactNode }) {
  const [username, setUsername] = useState<string | null>(null);
  const [checking, setChecking] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  useEffect(() => {
    const originalFetch = window.fetch.bind(window);
    window.fetch = async (...args) => {
      const response = await originalFetch(...args);
      const input = args[0];
      const url = new URL(input instanceof Request ? input.url : String(input), window.location.origin);
      if (url.origin === window.location.origin && url.pathname.startsWith('/api/') && response.status === 401) {
        setUsername(null);
      }
      return response;
    };
    originalFetch('/api/auth/session', { cache: 'no-store' })
      .then(async response => { if (response.ok) setUsername((await response.json()).username); })
      .catch(() => setError('Unable to connect. Please try again.'))
      .finally(() => setChecking(false));
    return () => { window.fetch = originalFetch; };
  }, []);

  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/auth/login', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: fields.get('username'), password: fields.get('password') }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(typeof data.detail === 'string' ? data.detail : 'Unable to sign in. Please try again.');
      const session = await fetch('/api/auth/session', { cache: 'no-store' });
      if (!session.ok) throw new Error('Your session could not be started. Please contact your administrator.');
      form.reset();
      setUsername(data.username);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to connect. Please try again.');
    } finally { setBusy(false); }
  }

  async function logout() {
    setBusy(true);
    try {
      const response = await fetch('/api/auth/logout', { method: 'POST' });
      if (!response.ok) throw new Error();
      setUsername(null);
      setError('');
    } catch { setError('Unable to sign out. Please try again.'); }
    finally { setBusy(false); }
  }

  if (checking) return <main className="login-loading" role="status"><Activity aria-hidden="true" /> Connecting to Tando…</main>;

  if (username) return <>
    <div className="session-bar"><span><ShieldCheck size={15} aria-hidden="true" /> Signed in as <strong>{username}</strong></span><button onClick={logout} disabled={busy}><LogOut size={15} aria-hidden="true" /> Sign out</button>{error && <span role="alert">{error}</span>}</div>
    {children}
  </>;

  return <main className="login-page">
    <section className="login-story" aria-labelledby="welcome-title">
      <a href="/" className="login-brand" aria-label="Back to Tando home"><img src="/indosat-business.png" alt="Indosat Business" width="2306" height="805" /></a>
      <div className="login-story-content">
        <div className="login-eyebrow"><span /> INTELLIGENT OPERATIONS</div>
        <h1 id="welcome-title">Pahami sinyal.<br />Tangani lebih awal.</h1>
        <p>Setiap sinyal operasional membawa informasi. Tando membantu tim memahami sinyal, mengenali gangguan, dan mengambil tindakan melalui AIOps.</p>
        <div className="login-capabilities"><span>Predict</span><span>Detect</span><span>Resolve</span></div>
      </div>
      <div className="login-story-footer"><Activity size={20} aria-hidden="true" /><span>Tando Observability</span></div>
      <div className="login-orbit orbit-one" aria-hidden="true" /><div className="login-orbit orbit-two" aria-hidden="true" />
    </section>
    <section className="login-form-panel" aria-labelledby="login-title">
      <div className="login-form-content">
        <div className="tando-logo-frame login-product-logo"><img src="/tando-logo.png" alt="Tando" width="2167" height="725" /></div>
        <div className="login-lock"><LockKeyhole size={25} aria-hidden="true" /></div>
        <p className="login-eyebrow">YOUR OPERATIONS WORKSPACE</p>
        <h2 id="login-title">Welcome to Tando.</h2>
        <p className="login-intro">Sign in to access your observability dashboard.</p>
        <form onSubmit={login}>
          <label htmlFor="username">Username</label>
          <input id="username" name="username" autoComplete="username" placeholder="Enter your username" required maxLength={256} disabled={busy} />
          <label htmlFor="password">Password</label>
          <div className="login-password"><input id="password" name="password" type={showPassword ? 'text' : 'password'} autoComplete="current-password" placeholder="Enter your password" required maxLength={1024} disabled={busy} /><button type="button" onClick={() => setShowPassword(!showPassword)} aria-label={showPassword ? 'Hide password' : 'Show password'} aria-pressed={showPassword}>{showPassword ? <EyeOff size={19} /> : <Eye size={19} />}</button></div>
          {error && <p className="login-error" role="alert">{error}</p>}
          <button className="login-submit" type="submit" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}<ArrowRight size={19} aria-hidden="true" /></button>
        </form>
        <p className="login-help">Need access? Contact your portal administrator. <a href="/">← Back to home</a></p>
        <div className="login-security"><ShieldCheck size={16} aria-hidden="true" /> Authorized personnel only</div>
      </div>
      <footer>Indosat Business <span>•</span> Tando</footer>
    </section>
  </main>;
}
