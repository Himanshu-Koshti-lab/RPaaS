import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app';
import { sign } from '../src/routes/webhooks';
import { sanitizeQueryValue } from '../src/servicenow/tables';

const app = createApp();

describe('health & auth guard', () => {
  it('reports health', async () => {
    await request(app).get('/api/health').expect(200, { ok: true });
  });
  it('rejects unauthenticated API calls', async () => {
    await request(app).get('/api/applications').expect(401);
  });
});

describe('metrics', () => {
  it('serves Prometheus metrics without a login, by route pattern', async () => {
    await request(app).get('/api/health').expect(200);
    await request(app).get('/api/applications').expect(401);
    const res = await request(app).get('/metrics').expect(200);
    expect(res.headers['content-type']).toContain('text/plain');
    expect(res.text).toContain('process_resident_memory_bytes');
    expect(res.text).toMatch(/http_requests_total\{[^}]*method="GET"[^}]*route="\/api\/health"[^}]*status="200"/);
    expect(res.text).toContain('http_request_duration_seconds_bucket');
    expect(res.text).not.toContain('route="/metrics"');
  });
});

describe('webhook receiver', () => {
  const body = JSON.stringify({ table: 'incident', sys_id: 'a'.repeat(32), operation: 'update' });
  it('accepts a correctly signed payload', async () => {
    await request(app).post('/webhooks/servicenow').set('X-SN-Signature', sign(body)).send(body).expect(202);
  });
  it('rejects a bad signature', async () => {
    await request(app).post('/webhooks/servicenow').set('X-SN-Signature', 'nope').send(body).expect(401);
  });
  it('rejects a tampered body', async () => {
    await request(app).post('/webhooks/servicenow').set('X-SN-Signature', sign(body)).send(body + ' ').expect(401);
  });
});

describe('sanitizeQueryValue', () => {
  it('strips encoded-query operators', () => {
    expect(sanitizeQueryValue('printer^ORactive=true')).not.toContain('^');
    expect(sanitizeQueryValue('a^NQb')).toBe('a b');
    expect(sanitizeQueryValue('plain text')).toBe('plain text');
  });
});

import { STATE, canClose, nextState } from '../src/routes/changes';

describe('RFC lifecycle', () => {
  it('follows the normal change path', () => {
    const path = [STATE.NEW];
    let s: string | undefined = STATE.NEW;
    while ((s = nextState('normal', s!))) path.push(s as any);
    // Authorize has no "next": leaving it needs an approval decision
    expect(path).toEqual([STATE.NEW, STATE.ASSESS, STATE.AUTHORIZE]);
    expect(nextState('normal', STATE.SCHEDULED)).toBe(STATE.IMPLEMENT);
    expect(nextState('normal', STATE.REVIEW)).toBe(STATE.CLOSED);
  });
  it('skips assessment for emergency and standard changes, but every type needs approval', () => {
    expect(nextState('emergency', STATE.NEW)).toBe(STATE.AUTHORIZE);
    expect(nextState('standard', STATE.NEW)).toBe(STATE.AUTHORIZE);
    expect(nextState('standard', STATE.AUTHORIZE)).toBeUndefined();
  });
  it('can be closed once implementation is done (Implement or Review)', () => {
    expect([STATE.NEW, STATE.ASSESS, STATE.AUTHORIZE, STATE.SCHEDULED].some(canClose)).toBe(false);
    expect(canClose(STATE.IMPLEMENT)).toBe(true);
    expect(canClose(STATE.REVIEW)).toBe(true);
    expect(canClose(STATE.CLOSED)).toBe(false);
  });
  it('has no next state once closed or canceled', () => {
    expect(nextState('normal', STATE.CLOSED)).toBeUndefined();
    expect(nextState('normal', STATE.CANCELED)).toBeUndefined();
  });
  it('requires sign-in for RFC endpoints', async () => {
    await request(app).get('/api/changes').expect(401);
    await request(app).post(`/api/changes/${'a'.repeat(32)}/approval`).send({ decision: 'approved' }).expect(401);
  });
});

import { summarize } from '../src/servicenow/approvals';

describe('RFC approvals', () => {
  const ap = (state: 'requested' | 'approved' | 'rejected' | 'not_required', name = 'A') => ({ state, approver: { sys_id: name, name } });
  it('waits until every approver approves', () => {
    expect(summarize([ap('requested', 'A'), ap('requested', 'B')])).toMatchObject({ status: 'requested', approved: 0, pending: 2, total: 2 });
    expect(summarize([ap('approved', 'A'), ap('requested', 'B')])).toMatchObject({ status: 'requested', approved: 1, pending: 1 });
    expect(summarize([ap('approved', 'A'), ap('approved', 'B')])).toMatchObject({ status: 'approved', approved: 2, pending: 0 });
  });
  it('is rejected by any single rejection', () => {
    expect(summarize([ap('approved', 'A'), ap('rejected', 'Beth')])).toMatchObject({ status: 'rejected', rejectedBy: 'Beth' });
    expect(summarize([ap('rejected', 'Abel'), ap('not_required', 'B')])).toMatchObject({ status: 'rejected', rejected: 1, pending: 0 });
  });
  it('reports none when there are no approval records', () => {
    expect(summarize([])).toMatchObject({ status: 'none', total: 0 });
  });
});
