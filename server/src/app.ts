import express from 'express';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import helmet from 'helmet';
import compression from 'compression';
import rateLimit from 'express-rate-limit';
import pinoHttp from 'pino-http';
import session from 'express-session';
import connectPgSimple from 'connect-pg-simple';
import { pool } from './db/pool';
import { pingDb } from './applications/repository';
import { config } from './config';
import { sn } from './servicenow/client';
import auth from './routes/auth';
import changes, { usersRouter } from './routes/changes';
import meta from './routes/meta';
import applications from './routes/applications';
import events from './routes/events';
import webhooks from './routes/webhooks';
import { requireAuth } from './middleware/auth';
import { errorHandler } from './middleware/error';
import { metricsHandler, metricsMiddleware } from './metrics';

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);
  // Cross-Origin-Resource-Policy same-site (helmet's default is same-origin): the suite's other apps on localhost,
  // such as Bifrost's "is it reachable?" check, may then read that RPaaS answers. Ports do not change the site.
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'same-site' } }));
  app.use(
    pinoHttp({
      genReqId: (req, res) => {
        const id = (req.headers['x-request-id'] as string) || crypto.randomUUID();
        res.setHeader('X-Request-Id', id);
        return id;
      },
      autoLogging: { ignore: (req) => req.url === '/api/health' || req.url === '/metrics' },
      enabled: config.NODE_ENV !== 'test',
    }),
  );

  // Prometheus metrics for the monitoring stack: counters and timings only, no request data. Public, like
  // /api/health; in Kubernetes only the monitoring stack's Prometheus can reach the pod (NetworkPolicy).
  app.use(metricsMiddleware);
  app.get('/metrics', metricsHandler);

  app.use('/webhooks/servicenow', webhooks); // before json parser (needs raw body)

  // compression buffers output, which breaks SSE — skip it for the event stream
  app.use(compression({ filter: (req, res) => req.path !== '/api/events' && compression.filter(req, res) }));
  app.use(express.json({ limit: '1mb' }));
  app.use(
    session({
      // Sessions live in Postgres so sign-ins survive restarts and work across several server instances
      store: config.NODE_ENV === 'test' ? undefined : new (connectPgSimple(session))({ pool, tableName: 'session', pruneSessionInterval: 15 * 60 }),
      secret: config.SESSION_SECRET,
      // Own name, not express-session's default connect.sid: cookies are per host, not port, so apps on
      // localhost:<port> with the same cookie name would replace each other's session.
      name: 'RPAAS_SESSION',
      resave: false,
      saveUninitialized: false,
      cookie: { httpOnly: true, sameSite: 'lax', secure: config.COOKIE_SECURE },
    }),
  );
  app.use('/api', rateLimit({ windowMs: 60_000, limit: 300 }));

  app.get('/api/health', (_req, res) => res.json({ ok: true }));
  app.get('/api/health/db', async (_req, res) => {
    try {
      res.json({ ok: true, latencyMs: await pingDb() });
    } catch (e: any) {
      res.status(503).json({ ok: false, error: e.code ?? e.message });
    }
  });
  app.get('/api/health/servicenow', async (_req, res) => {
    const started = Date.now();
    try {
      await sn.get('/now/table/change_request', { params: { sysparm_limit: 1, sysparm_fields: 'sys_id' } });
      res.json({ ok: true, latencyMs: Date.now() - started });
    } catch (e: any) {
      res.status(503).json({ ok: false, error: e.response?.status ?? e.code ?? 'unknown' });
    }
  });
  app.use('/api/auth', auth);
  app.use('/api/changes', requireAuth, changes);
  app.use('/api/users', requireAuth, usersRouter);
  app.use('/api/meta', requireAuth, meta);
  app.use('/api/applications', requireAuth, applications);
  app.use('/api/events', requireAuth, events);
  app.use('/api', (_req, res) => res.status(404).json({ error: 'NOT_FOUND' }));

  // Serve the React build (production)
  const dist = path.resolve(__dirname, '../../client/dist');
  if (fs.existsSync(dist)) {
    app.use(express.static(dist));
    app.get(/^(?!\/api|\/webhooks).*/, (_req, res) => res.sendFile(path.join(dist, 'index.html')));
  }

  app.use(errorHandler);
  return app;
}
