import { Router, raw } from 'express';
import crypto from 'crypto';
import { config } from '../config';
import { broadcast } from './events';

export const sign = (body: string) => crypto.createHash('sha256').update(config.SN_WEBHOOK_SECRET + body).digest('hex');

export default Router().post('/', raw({ type: '*/*', limit: '64kb' }), (req, res) => {
  const body = Buffer.isBuffer(req.body) ? req.body.toString('utf8') : '';
  const expected = sign(body);
  const got = String(req.headers['x-sn-signature'] ?? '');
  if (got.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(got), Buffer.from(expected))) {
    req.log.warn('webhook_bad_signature');
    return res.sendStatus(401);
  }
  let evt: unknown;
  try {
    evt = JSON.parse(body);
  } catch {
    return res.sendStatus(400);
  }
  broadcast(evt as object);
  res.sendStatus(202);
});
