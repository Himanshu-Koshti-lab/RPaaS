import { RequestHandler } from 'express';

declare module 'express-session' {
  interface SessionData {
    user?: { email: string; name: string; snUserSysId: string };
  }
}

export const requireAuth: RequestHandler = (req, res, next) => {
  if (!req.session.user) return res.status(401).json({ error: 'UNAUTHENTICATED' });
  next();
};
