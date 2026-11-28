import { FormEvent, useState } from 'react';
import { useLogin } from '../hooks/useAuth';
import { useDocumentTitle } from '../components/ui';

const DEMO_USERS = [
  ['abel.tuter@example.com', 'Abel Tuter'],
  ['beth.anglin@example.com', 'Beth Anglin'],
  ['david.loo@example.com', 'David Loo'],
];

export function Login() {
  useDocumentTitle('Sign in');
  const [email, setEmail] = useState('');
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
        <form className="form" onSubmit={submit}>
          <label><span>ServiceNow user email</span>
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus placeholder="name@example.com" />
          </label>
          <button disabled={login.isPending} style={{ justifyContent: 'center' }}>{login.isPending ? 'Signing in…' : 'Sign in'}</button>
          {login.error && <p className="error small">{login.error.message}</p>}
        </form>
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
