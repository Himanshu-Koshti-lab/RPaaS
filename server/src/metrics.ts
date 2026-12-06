import client from 'prom-client';
import type { NextFunction, Request, Response } from 'express';

/**
 * Prometheus metrics, served on GET /metrics and read by the monitoring stack (monitoring-infrastructure).
 * Names follow its Node.js guide (docs/node-application.md): http_requests_total and
 * http_request_duration_seconds by method, route and status, plus the default Node.js process metrics.
 * One registry per process: createApp() may run more than once (tests).
 */
export const registry = new client.Registry();
registry.setDefaultLabels({ application: 'rpaas' });
client.collectDefaultMetrics({ register: registry });

const httpRequests = new client.Counter({
  name: 'http_requests_total',
  help: 'HTTP requests handled',
  labelNames: ['method', 'route', 'status'] as const,
  registers: [registry],
});

const httpDuration = new client.Histogram({
  name: 'http_request_duration_seconds',
  help: 'HTTP request duration in seconds',
  labelNames: ['method', 'route', 'status'] as const,
  buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10],
  registers: [registry],
});

/** Times every request. The route is the pattern (/api/changes/:id), never the real URL, to keep labels few. */
export function metricsMiddleware(req: Request, res: Response, next: NextFunction) {
  if (req.path === '/metrics') return next();
  const stop = httpDuration.startTimer();
  res.on('finish', () => {
    const route = req.route ? req.baseUrl + req.route.path : req.baseUrl || 'unmatched';
    const labels = { method: req.method, route, status: String(res.statusCode) };
    httpRequests.inc(labels);
    stop(labels);
  });
  next();
}

export async function metricsHandler(_req: Request, res: Response) {
  res.set('Content-Type', registry.contentType);
  res.end(await registry.metrics());
}
