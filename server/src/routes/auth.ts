import { Router, type Response } from 'express';
import { z } from 'zod';
import { table, sanitizeQueryValue } from '../servicenow/tables';
import { finishLogin, heimdallEnabled, serviceNowEmailFor, startLogin } from '../oidc';

// Two ways in, both ending as a ServiceNow sys_user (RPaaS raises and approves RFCs as that user):
// - development sign-in: an email that maps to an active ServiceNow user;
// - "Sign in with Heimdall" (OpenID Connect), for Heimdall accounts listed in RPAAS_HEIMDALL_USERS.
const r = Router();
const users = table('sys_user');

async function serviceNowUser(email: string) {
  const { items } = await users.list({ query: `email=${sanitizeQueryValue(email)}^active=true`, fields: 'sys_id,name,email', limit: 1 });
  const u = items[0] as any;
  return u ? { email: u.email.value as string, name: u.name.display_value as string, snUserSysId: u.sys_id.value as string } : null;
}

r.get('/options', (_req, res) => res.json({ heimdall: heimdallEnabled() }));

r.post('/login', async (req, res, next) => {
  try {
    const { email } = z.object({ email: z.string().email() }).parse(req.body);
    const u = await serviceNowUser(email);
    if (!u) return res.status(401).json({ error: 'UNKNOWN_USER', message: 'No active ServiceNow user with that email' });
    req.session.user = { ...u, provider: 'email' };
    res.json(req.session.user);
  } catch (e) {
    next(e);
  }
});

/** Back to the sign-in page with ?signin=<reason> (and the account id when it is not let in). */
function backToSignIn(res: Response, reason: string, sub?: string) {
  const q = new URLSearchParams({ signin: reason });
  if (sub) q.set('sub', sub);
  res.redirect(`/?${q}`);
}

r.get('/heimdall', async (req, res) => {
  if (!heimdallEnabled()) return backToSignIn(res, 'unavailable');
  try {
    const { url, pending } = await startLogin();
    req.session.heimdall = pending;
    req.session.save(() => res.redirect(url));
  } catch (e) {
    console.error('Heimdall sign-in could not start:', (e as Error).message);
    backToSignIn(res, 'unavailable');
  }
});

r.get('/heimdall/callback', async (req, res) => {
  const pending = req.session.heimdall;
  delete req.session.heimdall;
  if (req.query.error) return backToSignIn(res, req.query.error === 'access_denied' ? 'cancelled' : 'failed');
  let claims;
  try {
    claims = await finishLogin(pending, req.query.state, req.query.code);
  } catch (e) {
    console.warn('Heimdall sign-in failed:', (e as Error).message);
    return backToSignIn(res, 'failed');
  }
  const email = serviceNowEmailFor(claims);
  if (email === undefined) {
    console.warn(`Heimdall account ${claims.sub} (${claims.email ?? 'no email'}) is not in RPAAS_HEIMDALL_USERS`);
    return backToSignIn(res, 'not-allowed', claims.sub);
  }
  try {
    const u = email ? await serviceNowUser(email) : null;
    if (!u) return backToSignIn(res, 'no-servicenow-user', claims.sub);
    // A new session id for the signed-in user (session fixation), as after any sign-in.
    req.session.regenerate((err) => {
      if (err) return backToSignIn(res, 'failed');
      req.session.user = { ...u, provider: 'heimdall', heimdallSub: claims.sub };
      req.session.save(() => res.redirect('/'));
    });
  } catch (e) {
    console.error('ServiceNow lookup after Heimdall sign-in failed:', (e as Error).message);
    backToSignIn(res, 'failed');
  }
});

r.get('/me', (req, res) => (req.session.user ? res.json(req.session.user) : res.status(401).json({ error: 'UNAUTHENTICATED' })));

r.post('/logout', (req, res) => req.session.destroy(() => res.sendStatus(204)));

export default r;
