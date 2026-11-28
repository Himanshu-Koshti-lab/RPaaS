import { ErrorRequestHandler } from 'express';
import { AxiosError } from 'axios';
import { ZodError } from 'zod';

export const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
  if (err instanceof ZodError) return res.status(400).json({ error: 'VALIDATION', details: err.issues });
  if (err instanceof AxiosError) {
    if (err.response) {
      const status = err.response.status;
      const msg = (err.response.data as any)?.error?.message ?? 'ServiceNow error';
      req.log.warn({ status, msg }, 'servicenow_error');
      // A 401 from ServiceNow is our credential problem, not the user's: surface as bad gateway
      return res.status(status === 401 ? 502 : status).json({ error: 'SERVICENOW', message: msg });
    }
    req.log.error({ code: err.code }, 'servicenow_unreachable');
    return res.status(502).json({ error: 'SERVICENOW_UNREACHABLE', message: 'ServiceNow is unreachable' });
  }
  req.log.error(err);
  res.status(500).json({ error: 'INTERNAL' });
};
