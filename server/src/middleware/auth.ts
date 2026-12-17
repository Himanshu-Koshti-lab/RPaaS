import { RequestHandler } from 'express';

declare module 'express-session' {
  interface SessionData {
    /** provider: how this session signed in (email sign-in, or Heimdall with the account's sub). */
    user?: { email: string; name: string; snUserSysId: string; provider?: 'email' | 'heimdall'; heimdallSub?: string };
    /** A "Sign in with Heimdall" on its way through Heimdall (oidc.ts). */
    heimdall?: import('../oidc').Pending;
  }
}

export const requireAuth: RequestHandler = (req, res, next) => {
  if (!req.session.user) return res.status(401).json({ error: 'UNAUTHENTICATED' });
  next();
};
