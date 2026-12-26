import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import request from 'supertest';

vi.mock('../src/middleware/auth', () => ({ requireAuth: (_req: unknown, _res: unknown, next: () => void) => next() }));
import { createApp } from '../src/app';
import { sign } from '../src/routes/webhooks';

const server = http.createServer(createApp());
beforeAll(() => new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok)));
afterAll(() => {
  server.closeAllConnections();
  server.close();
});

// Browsers always offer gzip. Compressed events wait in a buffer, so an open page would not see an approval.
it('sends a ServiceNow change to an open page at once, uncompressed', async () => {
  const { port } = server.address() as AddressInfo;
  const stream = await new Promise<http.IncomingMessage>((ok, fail) => {
    http.get({ host: '127.0.0.1', port, path: '/api/events', headers: { 'Accept-Encoding': 'gzip, deflate, br' } }, ok).on('error', fail);
  });
  const first = new Promise<string>((ok, fail) => {
    stream.once('data', (d) => ok(String(d)));
    setTimeout(() => fail(new Error('no event within 1 s')), 1000);
  });

  const body = JSON.stringify({ table: 'change_request', sys_id: 'a'.repeat(32), number: 'CHG0030001', state: '-3', operation: 'update' });
  await request(server).post('/webhooks/servicenow').set('X-SN-Signature', sign(body)).send(body).expect(202);

  expect(await first).toBe(`data: ${body}\n\n`);
  expect(stream.headers['content-encoding']).toBeUndefined();
});
