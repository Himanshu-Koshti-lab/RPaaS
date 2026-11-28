import type pg from 'pg';
import { db, inTransaction, withTransaction } from '../db/pool';

const sequential = async (ps: (() => Promise<any>)[]) => {
  const out = [];
  for (const p of ps) out.push(await p());
  return out;
};
import { Application, EvidenceItem, Release, applicationSchema } from './store';

/**
 * Postgres persistence for applications and their releases.
 * The aggregate (application + environments + releases + evidence metadata) is read and written as a whole,
 * so routes work with plain Application objects.
 */

type AppRow = {
  id: string; name: string; description: string; current_version: string; status: Application['status'];
  owner_team: string; owner_email: string; repository_url: string; repository_branch: string;
  sn_configuration_item: string; sn_assignment_group: string; sn_change_type: Application['servicenow']['changeType'];
  sn_category: string; tags: string[];
};
type EnvRow = { application_id: string; name: string; url: string; requires_rfc: boolean };
type ReleaseRow = {
  application_id: string; version: string; planned_date: string; rollback_version: string;
  start_local: string; end_local: string; window_timezone: string; notes: string[]; request_for_change: string;
};
type EvidenceRow = {
  id: string; application_id: string; release_version: string; kind: 'dev' | 'qa'; file_name: string;
  content_type: EvidenceItem['contentType']; size_bytes: number; uploaded_by: string; uploaded_at: Date;
};

/** Kept for API compatibility with the former file store, which could report unreadable files. */
export type LoadErrors = { file: string; issues: string[] }[];

export async function loadApplications(onlyId?: string): Promise<{ apps: Application[]; errors: LoadErrors }> {
  const where = onlyId ? 'WHERE id = $1' : '';
  const whereApp = onlyId ? 'WHERE application_id = $1' : '';
  const args = onlyId ? [onlyId] : [];
  const q = db();
  // A transaction has one connection, which can't run queries in parallel; the pool can
  const all = inTransaction() ? sequential : (ps: (() => Promise<any>)[]) => Promise.all(ps.map((p) => p()));
  const [apps, envs, releases, evidence] = (await all([
    () => q.query<AppRow>(`SELECT * FROM applications ${where} ORDER BY lower(name)`, args),
    () => q.query<EnvRow>(`SELECT application_id, name, url, requires_rfc FROM environments ${whereApp} ORDER BY application_id, position`, args),
    () => q.query<ReleaseRow>(
      `SELECT application_id, version, planned_date, rollback_version,
              to_char(window_start_local, 'YYYY-MM-DD"T"HH24:MI') AS start_local,
              to_char(window_end_local, 'YYYY-MM-DD"T"HH24:MI') AS end_local,
              window_timezone, notes, request_for_change
         FROM releases ${whereApp} ORDER BY application_id, created_at`,
      args,
    ),
    () => q.query<EvidenceRow>(`SELECT * FROM evidence ${whereApp} ORDER BY uploaded_at, id`, args),
  ])) as [pg.QueryResult<AppRow>, pg.QueryResult<EnvRow>, pg.QueryResult<ReleaseRow>, pg.QueryResult<EvidenceRow>];

  const evidenceFor = (appId: string, version: string) => {
    const out: Release['evidence'] = { dev: [], qa: [] };
    for (const e of evidence.rows) {
      if (e.application_id !== appId || e.release_version !== version) continue;
      out[e.kind].push({
        id: e.id, fileName: e.file_name, contentType: e.content_type, size: e.size_bytes,
        uploadedBy: e.uploaded_by, uploadedAt: e.uploaded_at.toISOString(),
      });
    }
    return out;
  };

  return {
    apps: apps.rows.map((a) => ({
      id: a.id, name: a.name, description: a.description, version: a.current_version, status: a.status,
      owner: { team: a.owner_team, email: a.owner_email },
      repository: { url: a.repository_url, defaultBranch: a.repository_branch },
      servicenow: {
        configurationItem: a.sn_configuration_item, assignmentGroup: a.sn_assignment_group,
        changeType: a.sn_change_type, incidentCategory: a.sn_category,
      },
      environments: envs.rows.filter((e) => e.application_id === a.id).map((e) => ({ name: e.name, url: e.url, requiresChangeRequest: e.requires_rfc })),
      tags: a.tags,
      releases: releases.rows.filter((r) => r.application_id === a.id).map((r) => ({
        version: r.version, plannedDate: r.planned_date, rollbackVersion: r.rollback_version,
        releaseWindow: { start: r.start_local, end: r.end_local, timezone: r.window_timezone },
        notes: r.notes, requestForChange: r.request_for_change, evidence: evidenceFor(a.id, r.version),
      })),
    })),
    errors: [],
  };
}

export async function findApplication(id: string): Promise<Application | undefined> {
  return (await loadApplications(id)).apps[0];
}

/** Inserts or updates the whole application aggregate in one transaction. */
export async function saveApplication(input: Application): Promise<Application> {
  const app = applicationSchema.parse(input);
  return withTransaction(async () => {
    const q = db();
    await q.query(
      `INSERT INTO applications (id, name, description, current_version, status, owner_team, owner_email,
                                 repository_url, repository_branch, sn_configuration_item, sn_assignment_group,
                                 sn_change_type, sn_category, tags)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
       ON CONFLICT (id) DO UPDATE SET
         name = EXCLUDED.name, description = EXCLUDED.description, current_version = EXCLUDED.current_version,
         status = EXCLUDED.status, owner_team = EXCLUDED.owner_team, owner_email = EXCLUDED.owner_email,
         repository_url = EXCLUDED.repository_url, repository_branch = EXCLUDED.repository_branch,
         sn_configuration_item = EXCLUDED.sn_configuration_item, sn_assignment_group = EXCLUDED.sn_assignment_group,
         sn_change_type = EXCLUDED.sn_change_type, sn_category = EXCLUDED.sn_category, tags = EXCLUDED.tags,
         updated_at = now()
       WHERE (applications.name, applications.description, applications.current_version, applications.status,
              applications.owner_team, applications.owner_email, applications.repository_url, applications.repository_branch,
              applications.sn_configuration_item, applications.sn_assignment_group, applications.sn_change_type,
              applications.sn_category, applications.tags)
         IS DISTINCT FROM
             (EXCLUDED.name, EXCLUDED.description, EXCLUDED.current_version, EXCLUDED.status,
              EXCLUDED.owner_team, EXCLUDED.owner_email, EXCLUDED.repository_url, EXCLUDED.repository_branch,
              EXCLUDED.sn_configuration_item, EXCLUDED.sn_assignment_group, EXCLUDED.sn_change_type,
              EXCLUDED.sn_category, EXCLUDED.tags)`,
      [app.id, app.name, app.description, app.version, app.status, app.owner.team, app.owner.email,
        app.repository.url, app.repository.defaultBranch, app.servicenow.configurationItem, app.servicenow.assignmentGroup,
        app.servicenow.changeType, app.servicenow.incidentCategory, app.tags],
    );

    await q.query('DELETE FROM environments WHERE application_id = $1', [app.id]);
    for (const [i, e] of app.environments.entries()) {
      await q.query('INSERT INTO environments (application_id, name, url, position) VALUES ($1, $2, $3, $4)', [app.id, e.name, e.url, i]);
    }

    for (const r of app.releases) {
      const w = r.releaseWindow;
      await q.query(
        `INSERT INTO releases (application_id, version, planned_date, rollback_version,
                               window_start_local, window_end_local, window_timezone, window_start, window_end,
                               notes, request_for_change)
         VALUES ($1, $2, $3, $4, $5::timestamp, $6::timestamp, $7,
                 $5::timestamp AT TIME ZONE $7, $6::timestamp AT TIME ZONE $7, $8, $9)
         ON CONFLICT (application_id, version) DO UPDATE SET
           planned_date = EXCLUDED.planned_date, rollback_version = EXCLUDED.rollback_version,
           window_start_local = EXCLUDED.window_start_local, window_end_local = EXCLUDED.window_end_local,
           window_timezone = EXCLUDED.window_timezone, window_start = EXCLUDED.window_start, window_end = EXCLUDED.window_end,
           notes = EXCLUDED.notes, request_for_change = EXCLUDED.request_for_change, updated_at = now()
         WHERE (releases.planned_date, releases.rollback_version, releases.window_start_local, releases.window_end_local,
                releases.window_timezone, releases.notes, releases.request_for_change)
           IS DISTINCT FROM
               (EXCLUDED.planned_date, EXCLUDED.rollback_version, EXCLUDED.window_start_local, EXCLUDED.window_end_local,
                EXCLUDED.window_timezone, EXCLUDED.notes, EXCLUDED.request_for_change)`,
        [app.id, r.version, r.plannedDate, r.rollbackVersion, w.start, w.end, w.timezone, r.notes, r.requestForChange],
      );
    }
    await q.query('DELETE FROM releases WHERE application_id = $1 AND NOT (version = ANY($2::text[]))', [app.id, app.releases.map((r) => r.version)]);

    const items = app.releases.flatMap((r) => (['dev', 'qa'] as const).flatMap((kind) => r.evidence[kind].map((e) => ({ r, kind, e }))));
    await q.query('DELETE FROM evidence WHERE application_id = $1 AND NOT (id = ANY($2::text[]))', [app.id, items.map((x) => x.e.id)]);
    for (const { r, kind, e } of items) {
      await q.query(
        `INSERT INTO evidence (id, application_id, release_version, kind, file_name, content_type, size_bytes, uploaded_by, uploaded_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) ON CONFLICT (id) DO NOTHING`,
        [e.id, app.id, r.version, kind, e.fileName, e.contentType, e.size, e.uploadedBy, e.uploadedAt],
      );
    }
    return app;
  });
}

/**
 * Runs a read-modify-write cycle in one transaction while holding a database-wide advisory lock,
 * so concurrent requests (from any number of server processes) cannot overwrite each other.
 */
export function withAppLock<T>(fn: () => Promise<T>): Promise<T> {
  return withTransaction(async () => {
    await db().query('SELECT pg_advisory_xact_lock(hashtext($1))', ['rpaas:applications']);
    return fn();
  });
}

// ---------- audit log ----------

export type AuditEntry = { actor: string; action: string; applicationId?: string; releaseVersion?: string; details?: object };

export async function audit(e: AuditEntry) {
  await db().query(
    'INSERT INTO audit_log (actor, action, application_id, release_version, details) VALUES ($1, $2, $3, $4, $5)',
    [e.actor, e.action, e.applicationId ?? null, e.releaseVersion ?? null, JSON.stringify(e.details ?? {})],
  );
}

export async function listAudit(applicationId: string, limit = 50) {
  const { rows } = await db().query<{ at: Date; actor: string; action: string; release_version: string | null; details: object }>(
    'SELECT at, actor, action, release_version, details FROM audit_log WHERE application_id = $1 ORDER BY at DESC, id DESC LIMIT $2',
    [applicationId, limit],
  );
  return rows.map((r) => ({ at: r.at.toISOString(), actor: r.actor, action: r.action, releaseVersion: r.release_version, details: r.details }));
}

export async function pingDb() {
  const started = Date.now();
  await db().query('SELECT 1');
  return Date.now() - started;
}
