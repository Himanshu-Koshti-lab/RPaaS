import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { applicationSchema, compareVersions, releaseView, toSnDateTime, zonedToUtc } from '../src/applications/store';
import dummy from './fixtures/dummyapplication.json';
import { createApp } from '../src/app';

describe('zonedToUtc', () => {
  it('converts wall-clock time in a zone to UTC', () => {
    expect(zonedToUtc('2026-12-15T22:00', 'Asia/Kolkata')).toBe('2026-12-15T16:30:00.000Z');
    expect(zonedToUtc('2026-07-01T09:00', 'America/New_York')).toBe('2026-07-01T13:00:00.000Z'); // EDT
    expect(zonedToUtc('2026-01-01T09:00', 'America/New_York')).toBe('2026-01-01T14:00:00.000Z'); // EST
    expect(zonedToUtc('2026-06-01T00:00', 'UTC')).toBe('2026-06-01T00:00:00.000Z');
  });
  it('formats for ServiceNow', () => {
    expect(toSnDateTime('2026-12-15T16:30:00.000Z')).toBe('2026-12-15 16:30:00');
  });
});

describe('application files', () => {
  it('the dummyapplication fixture is valid', () => {
    const parsed = applicationSchema.safeParse(dummy);
    expect(parsed.error?.issues).toBeUndefined();
  });

  it('rejects an invalid timezone and a window that ends before it starts', () => {
    const bad = structuredClone(dummy);
    bad.releases[0].releaseWindow = { start: '2026-12-15T22:00', end: '2026-12-15T21:00', timezone: 'Mars/Olympus' };
    const messages = applicationSchema.safeParse(bad).error!.issues.map((i) => i.message);
    expect(messages).toContain('unknown IANA timezone');
  });

  it('computes release window status', () => {
    const release = applicationSchema.parse(dummy).releases[0];
    const start = Date.parse('2026-12-15T16:30:00Z');
    const end = Date.parse('2026-12-15T20:30:00Z');
    expect(releaseView(release, start - 1).releaseWindow.status).toBe('upcoming');
    expect(releaseView(release, start + 60_000).releaseWindow.status).toBe('in_progress');
    expect(releaseView(release, end + 1).releaseWindow.status).toBe('completed');
  });

  it('orders versions numerically', () => {
    expect(['1.0.10', '1.0.2', '1.1.0'].sort(compareVersions)).toEqual(['1.0.2', '1.0.10', '1.1.0']);
  });
});

describe('applications API', () => {
  it('requires sign-in', async () => {
    const app = createApp();
    await request(app).get('/api/applications/releases').expect(401);
    await request(app).post('/api/applications').send({}).expect(401);
    await request(app).put('/api/applications/dummyapplication').send({}).expect(401);
    await request(app).post('/api/applications/dummyapplication/releases').send({}).expect(401);
    await request(app).post('/api/applications/dummyapplication/releases/1.0.1/rfc').send({}).expect(401);
  });
});

import { applicationInfoSchema, needsRfc, sniffImage } from '../src/applications/store';

describe('prod-only RFC', () => {
  it('derives requiresChangeRequest from the environment name, ignoring input', () => {
    const info = applicationInfoSchema.parse({
      ...dummy,
      environments: [
        { name: 'dev', url: 'https://d.example.com', requiresChangeRequest: true },
        { name: 'Prod', url: 'https://p.example.com', requiresChangeRequest: false },
      ],
    });
    expect(info.environments.map((e) => e.requiresChangeRequest)).toEqual([false, true]);
    expect(needsRfc(info)).toBe(true);
    expect(needsRfc({ environments: [{ name: 'dev' }, { name: 'qa' }] })).toBe(false);
  });
});

describe('sniffImage', () => {
  it('detects real image types from magic bytes', () => {
    expect(sniffImage(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]))).toBe('image/png');
    expect(sniffImage(Buffer.from([0xff, 0xd8, 0xff, 0xe0]))).toBe('image/jpeg');
    expect(sniffImage(Buffer.from('GIF89a....'))).toBe('image/gif');
    expect(sniffImage(Buffer.from('RIFF\0\0\0\0WEBPVP8 '))).toBe('image/webp');
  });
  it('rejects non-images, including SVG and HTML renamed to .png', () => {
    expect(sniffImage(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>'))).toBeNull();
    expect(sniffImage(Buffer.from('<html><script>alert(1)</script>'))).toBeNull();
    expect(sniffImage(Buffer.alloc(0))).toBeNull();
  });
});

import { windowStartsInFuture } from '../src/applications/store';

describe('release window must be in the future', () => {
  const now = Date.parse('2026-11-28T15:30:00Z'); // 21:00 in Asia/Kolkata
  it('rejects a window earlier today that has already started', () => {
    expect(windowStartsInFuture({ start: '2026-11-28T10:00', timezone: 'Asia/Kolkata' }, now)).toBe(false);
    expect(windowStartsInFuture({ start: '2026-11-28T21:00', timezone: 'Asia/Kolkata' }, now)).toBe(false);
  });
  it('accepts a later time today and future dates', () => {
    expect(windowStartsInFuture({ start: '2026-11-28T21:01', timezone: 'Asia/Kolkata' }, now)).toBe(true);
    expect(windowStartsInFuture({ start: '2026-11-29T10:00', timezone: 'Asia/Kolkata' }, now)).toBe(true);
  });
  it('judges "today" in the release timezone', () => {
    // 10:00 on 28 Nov in New York is 15:00 UTC: already passed at 15:30 UTC
    expect(windowStartsInFuture({ start: '2026-11-28T10:00', timezone: 'America/New_York' }, now)).toBe(false);
    // 11:00 on 28 Nov in New York is 16:00 UTC: still ahead
    expect(windowStartsInFuture({ start: '2026-11-28T11:00', timezone: 'America/New_York' }, now)).toBe(true);
  });
});
