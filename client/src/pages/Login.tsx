import { FormEvent, useEffect, useState } from 'react';
import { useLogin } from '../hooks/useAuth';
import { http } from '../api/http';
import { useDocumentTitle } from '../components/ui';

const DEMO_USERS = [
  ['abel.tuter@example.com', 'Abel Tuter'],
  ['beth.anglin@example.com', 'Beth Anglin'],
  ['david.loo@example.com', 'David Loo'],
];

/** Why the last "Sign in with Heimdall" came back without a session (?signin=… from the server). */
const HEIMDALL_ERRORS: Record<string, string> = {
  cancelled: 'Sign-in was cancelled at Heimdall.',
  unavailable: 'Heimdall cannot be reached right now: sign in with your ServiceNow email, or try again in a moment.',
  'no-servicenow-user': 'Your Heimdall account is allowed, but there is no active ServiceNow user for it.',
  failed: 'Heimdall sign-in did not complete: please try again.',
};

export function Login() {
  useDocumentTitle('Sign in');
  const [email, setEmail] = useState('');
  const [heimdall, setHeimdall] = useState(false);
  const [signin] = useState(() => {
    const q = new URLSearchParams(window.location.search);
    return { reason: q.get('signin'), sub: q.get('sub') };
  });
  useEffect(() => {
    http<{ heimdall: boolean }>('/api/auth/options').then((o) => setHeimdall(o.heimdall), () => setHeimdall(false));
    // Keep the reason on screen, but not in the address bar (a reload should not show it again).
    if (window.location.search) window.history.replaceState(null, '', window.location.pathname);
  }, []);
  const login = useLogin();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    login.mutate(email.trim());
  };
  return (
    <div className="login">
      <div className="card">
        <div className="brand"><span className="brand-mark">R</span> RPaaS</div>
        <div>
          <h2>Sign in</h2>
          <p className="muted small">Release pages, evidence and RFCs for your applications.</p>
        </div>
        {signin.reason === 'not-allowed' && (
          <p role="alert" className="error small">
            Your Heimdall account has no access to RPaaS yet. Ask an admin to add this id to RPAAS_HEIMDALL_USERS:
            <code className="sub-id">{signin.sub}</code>
          </p>
        )}
        {signin.reason && signin.reason !== 'not-allowed' && (
          <p role="alert" className="error small">{HEIMDALL_ERRORS[signin.reason] ?? HEIMDALL_ERRORS.failed}</p>
        )}
        <form className="form" onSubmit={submit}>
          <label><span>ServiceNow user email</span>
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus placeholder="name@example.com" />
          </label>
          <button disabled={login.isPending} style={{ justifyContent: 'center' }}>{login.isPending ? 'Signing in…' : 'Sign in'}</button>
          {login.error && <p className="error small">{login.error.message}</p>}
        </form>
        {heimdall && (
          <>
            <div className="login-or" aria-hidden="true"><span>or</span></div>
            <a className="button sso" href="/api/auth/heimdall">
              <span className="sso-mark" aria-hidden="true">ᚺ</span>
              Sign in with Heimdall
            </a>
          </>
        )}
        <div className="user-pick">
          <span className="muted small">Development users</span>
          {DEMO_USERS.map(([mail, name]) => (
            <button key={mail} type="button" className="secondary small" disabled={login.isPending} onClick={() => login.mutate(mail)}>
              {name} <span className="muted">· {mail}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
