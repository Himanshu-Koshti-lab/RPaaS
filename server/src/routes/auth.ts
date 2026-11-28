import { Router } from 'express';
import { z } from 'zod';
import { table, sanitizeQueryValue } from '../servicenow/tables';

// Development sign-in: maps an email to a ServiceNow sys_user.
// Replace with OIDC/SSO before production.
const r = Router();
const users = table('sys_user');

r.post('/login', async (req, res, next) => {
  try {
    const { email } = z.object({ email: z.string().email() }).parse(req.body);
    const { items } = await users.list({ query: `email=${sanitizeQueryValue(email)}^active=true`, fields: 'sys_id,name,email', limit: 1 });
    const u = items[0] as any;
    if (!u) return res.status(401).json({ error: 'UNKNOWN_USER', message: 'No active ServiceNow user with that email' });
    req.session.user = { email: u.email.value, name: u.name.display_value, snUserSysId: u.sys_id.value };
    res.json(req.session.user);
  } catch (e) {
    next(e);
  }
});

r.get('/me', (req, res) => (req.session.user ? res.json(req.session.user) : res.status(401).json({ error: 'UNAUTHENTICATED' })));

r.post('/logout', (req, res) => req.session.destroy(() => res.sendStatus(204)));

export default r;
