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
    await request(app).get('/api/incidents').expect(401);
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
