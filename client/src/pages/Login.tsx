import { FormEvent, useState } from 'react';
import { useLogin } from '../hooks/useAuth';

export function Login() {
  const [email, setEmail] = useState('abel.tuter@example.com');
  const login = useLogin();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    login.mutate(email);
  };
  return (
    <div className="login">
      <form className="card" onSubmit={submit}>
        <h1>RPaaS</h1>
        <p className="muted">Sign in with your ServiceNow user email (development sign-in).</p>
        <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus />
        <button disabled={login.isPending}>{login.isPending ? 'Signing in…' : 'Sign in'}</button>
        {login.error && <p className="error">{login.error.message}</p>}
        <p className="muted small">Mock users: abel.tuter, beth.anglin, david.loo @example.com</p>
      </form>
    </div>
  );
}
