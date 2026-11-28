import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import dummy from '../../application/dummyapplication.json';
import { pool } from '../src/db/pool';
import { migrate } from '../src/db/migrate';
import { applicationSchema } from '../src/applications/store';
import { audit, findApplication, listAudit, loadApplications, saveApplication, withAppLock } from '../src/applications/repository';

// Runs against a real Postgres: TEST_DATABASE_URL=postgres://rpaas:rpaas-dev-password@localhost:5432/rpaas npm test
describe.skipIf(!process.env.TEST_DATABASE_URL)('Postgres repository', () => {
  const base = applicationSchema.parse(dummy);

  beforeAll(async () => {
    await pool.query('DROP SCHEMA IF EXISTS rpaas_test CASCADE');
    await migrate(() => undefined);
  });
  afterAll(async () => {
    await pool.query('DROP SCHEMA IF EXISTS rpaas_test CASCADE');
    await pool.end();
  });

  it('round-trips an application with releases and evidence', async () => {
    const app = structuredClone(base);
    app.releases[0].evidence.dev.push({
      id: '0123456789abcdef', fileName: 'build.png', contentType: 'image/png', size: 1234,
      uploadedBy: 'Tester', uploadedAt: '2026-11-28T10:00:00.000Z',
    });
    await saveApplication(app);
    const loaded = await findApplication(app.id);
    expect(loaded).toEqual(app);
  });

  it('derives requiresChangeRequest in the database (prod only)', async () => {
    const { rows } = await pool.query('SELECT name, requires_rfc FROM rpaas_test.environments WHERE application_id = $1 ORDER BY position', [base.id]);
    expect(rows).toEqual([{ name: 'dev', requires_rfc: false }, { name: 'test', requires_rfc: false }, { name: 'prod', requires_rfc: true }]);
  });

  it('stores the release window as instants in its timezone', async () => {
    const { rows } = await pool.query('SELECT window_start, window_end FROM rpaas_test.releases WHERE application_id = $1', [base.id]);
    expect(rows[0].window_start.toISOString()).toBe('2026-12-15T16:30:00.000Z'); // 22:00 Asia/Kolkata
    expect(rows[0].window_end.toISOString()).toBe('2026-12-15T20:30:00.000Z');
  });

  it('updates, adds and removes releases and evidence', async () => {
    const app = (await findApplication(base.id))!;
    app.name = 'Renamed';
    app.environments = app.environments.filter((e) => e.name !== 'test');
    app.releases[0].evidence.dev = [];
    app.releases[0].requestForChange = 'CHG0099999';
    app.releases.push({ ...structuredClone(app.releases[0]), version: '1.0.2', requestForChange: '', evidence: { dev: [], qa: [] } });
    await saveApplication(app);
    const loaded = (await findApplication(base.id))!;
    expect(loaded.name).toBe('Renamed');
    expect(loaded.environments.map((e) => e.name)).toEqual(['dev', 'prod']);
    expect(loaded.releases.map((r) => [r.version, r.requestForChange, r.evidence.dev.length])).toEqual([['1.0.1', 'CHG0099999', 0], ['1.0.2', '', 0]]);
  });

  it('rejects data the schema forbids', async () => {
    await expect(
      pool.query(`UPDATE rpaas_test.releases SET rollback_version = version WHERE application_id = $1`, [base.id]),
    ).rejects.toThrow(/check constraint/);
  });

  it('serialises concurrent read-modify-write cycles', async () => {
    const addTag = (tag: string) =>
      withAppLock(async () => {
        const app = (await findApplication(base.id))!;
        await new Promise((r) => setTimeout(r, 20));
        await saveApplication({ ...app, tags: [...app.tags, tag] });
      });
    await Promise.all(['a', 'b', 'c', 'd'].map(addTag));
    expect((await findApplication(base.id))!.tags.slice(-4).sort()).toEqual(['a', 'b', 'c', 'd']);
  });

  it('records and lists the audit trail', async () => {
    await audit({ actor: 'tester', action: 'release.created', applicationId: base.id, releaseVersion: '1.0.2', details: { x: 1 } });
    const [entry] = await listAudit(base.id);
    expect(entry).toMatchObject({ actor: 'tester', action: 'release.created', releaseVersion: '1.0.2', details: { x: 1 } });
    expect((await loadApplications()).apps).toHaveLength(1);
  });
});
