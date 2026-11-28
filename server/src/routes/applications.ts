import { Router } from 'express';
import crypto from 'crypto';
import multer from 'multer';
import { z } from 'zod';
import { sn } from '../servicenow/client';
import { ApprovalSummary, approvalsFor, approvalsForChange, createApprovals, summarize } from '../servicenow/approvals';
import { config } from '../config';
import { table, sanitizeQueryValue } from '../servicenow/tables';
import {
  Application,
  EVIDENCE_KINDS,
  EvidenceItem,
  Release,
  deleteEvidence,
  needsRfc,
  readEvidence,
  sniffImage,
  writeEvidence,
  appId,
  applicationInfoSchema,
  compareVersions,
  releaseCorrelationId,
  releaseSchema,
  releaseView,
  semver,
  toSnDateTime,
  windowStartsInFuture,
} from '../applications/store';
import { audit, findApplication, listAudit, loadApplications, saveApplication, withAppLock } from '../applications/repository';

const r = Router();
const changes = table('change_request');
const groups = table('sys_user_group');
const users = table('sys_user');

const params = z.object({ appId, version: semver });
const evidenceParams = params.extend({ kind: z.enum(EVIDENCE_KINDS) });
const evidenceFileParams = evidenceParams.extend({ id: z.string().regex(/^[0-9a-f]{16}$/) });

const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const MAX_IMAGES_PER_SECTION = 20;
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_IMAGE_BYTES, files: 10 } });
const KIND_LABEL = { dev: 'DEV', qa: 'QA' } as const;

const evidenceCounts = (x: Release) => ({ dev: x.evidence.dev.length, qa: x.evidence.qa.length });
const RFC_FIELDS = 'sys_id,number,short_description,state,approval,type,risk,impact,assignment_group,requested_by,start_date,end_date,sys_created_on,close_code,close_notes';

const notFound = (message: string, extra: object = {}) => ({ status: 404, body: { error: 'NOT_FOUND', message, ...extra } });

/** Resolve an application + release from URL params. */
async function resolve(raw: unknown): Promise<{ app: Application; release: Release } | { error: ReturnType<typeof notFound> }> {
  const { appId: id, version } = params.parse(raw);
  const app = await findApplication(id);
  if (!app) return { error: notFound(`Application "${id}" not found`) };
  const release = app.releases.find((x) => x.version === version);
  if (!release) {
    const available = app.releases.map((x) => x.version).sort(compareVersions).reverse();
    return { error: notFound(`Release v${version} not found for ${app.name}`, { availableReleases: available }) };
  }
  return { app, release };
}

const sortedReleases = (app: Application) => [...app.releases].sort((a, b) => compareVersions(b.version, a.version));

/** Look up the ServiceNow state of a set of RFC numbers in one call. */
type RfcState = {
  sys_id: string; state: string; stateLabel: string; approval: string; raisedBy: string; approvals: ApprovalSummary;
  /** Outcome once closed: successful | successful_issues | unsuccessful */
  closeCode: string;
  /** Who is asked to approve and where each stands (for "waiting for your approval") */
  approvers: { sys_id: string; name: string; state: string }[];
};

/** State, raiser and approval progress of a set of RFC numbers, in two ServiceNow calls. */
async function rfcStates(numbers: string[]) {
  const map = new Map<string, RfcState>();
  const clean = numbers.filter((n) => /^[A-Z]+\d+$/.test(n));
  if (!clean.length) return map;
  const { items } = await changes.list({ query: `numberIN${clean.join(',')}`, fields: 'sys_id,number,state,approval,requested_by,close_code', limit: clean.length });
  const approvals = await approvalsFor((items as any[]).map((c) => c.sys_id.value));
  for (const c of items as any[]) {
    map.set(c.number.value, {
      sys_id: c.sys_id.value, state: c.state.value, stateLabel: c.state.display_value, approval: c.approval.display_value,
      raisedBy: c.requested_by.display_value || '', closeCode: c.close_code?.value || '', approvals: summarize(approvals.get(c.sys_id.value) ?? []),
      approvers: (approvals.get(c.sys_id.value) ?? []).map((a) => ({ sys_id: a.approver.sys_id, name: a.approver.name, state: a.state })),
    });
  }
  return map;
}

// ---------- applications ----------

/** RFC states for every release in these applications; empty if ServiceNow can't be reached. */
async function rfcMapFor(apps: Application[]) {
  try {
    return await rfcStates(apps.flatMap((a) => a.releases.map((x) => x.requestForChange)).filter(Boolean));
  } catch {
    return new Map() as Awaited<ReturnType<typeof rfcStates>>;
  }
}

r.get('/', async (_req, res, next) => {
  try {
    const { apps, errors } = await loadApplications();
    const rfcs = await rfcMapFor(apps);
    res.json({
      items: apps.map((a) => ({
        id: a.id, name: a.name, description: a.description, status: a.status, version: a.version, owner: a.owner.team,
        environments: a.environments.map((e) => e.name), tags: a.tags, needsRfc: needsRfc(a),
        releases: sortedReleases(a).map((x) => ({
          version: x.version, plannedDate: x.plannedDate, requestForChange: x.requestForChange,
          releaseWindow: releaseView(x).releaseWindow, evidence: evidenceCounts(x),
          rfc: x.requestForChange ? rfcs.get(x.requestForChange) ?? null : null,
        })),
      })),
      errors,
    });
  } catch (e) {
    next(e);
  }
});

/** Flat list of every release with its window status and RFC state (dashboard). */
r.get('/releases', async (_req, res, next) => {
  try {
    const { apps, errors } = await loadApplications();
    const rows = apps.flatMap((a) => a.releases.map((x) => ({ app: a, release: releaseView(x) })));
    let rfcs: Awaited<ReturnType<typeof rfcStates>> = new Map();
    let servicenowError: string | undefined;
    try {
      rfcs = await rfcStates(rows.map((x) => x.release.requestForChange).filter(Boolean));
    } catch {
      servicenowError = 'Could not load RFC states from ServiceNow';
    }
    res.json({
      items: rows
        .sort((x, y) => x.release.releaseWindow.startUtc.localeCompare(y.release.releaseWindow.startUtc))
        .map(({ app, release }) => ({
          appId: app.id, appName: app.name, owner: app.owner.team, currentVersion: app.version,
          version: release.version, rollbackVersion: release.rollbackVersion, plannedDate: release.plannedDate,
          releaseWindow: release.releaseWindow, requestForChange: release.requestForChange,
          needsRfc: needsRfc(app), evidence: evidenceCounts(release),
          rfc: release.requestForChange ? rfcs.get(release.requestForChange) ?? null : null,
        })),
      errors,
      servicenowError,
    });
  } catch (e) {
    next(e);
  }
});

/** IDs that would clash with app routes (/api, /applications/register, /incidents/…). */
const RESERVED_IDS = new Set(['api', 'webhooks', 'applications', 'rfcs', 'incidents', 'register', 'releases', 'login', 'new', 'edit']);

/** Register a new application (no releases yet). */
r.post('/', async (req, res, next) => {
  try {
    const info = applicationInfoSchema.parse(req.body);
    if (RESERVED_IDS.has(info.id)) {
      return res.status(400).json({ error: 'VALIDATION', message: `"${info.id}" is reserved; choose a different application ID` });
    }
    const result = await withAppLock(async () => {
      if (await findApplication(info.id)) {
        return { status: 409, body: { error: 'CONFLICT', message: `An application with ID "${info.id}" is already registered` } };
      }
      const saved = await saveApplication({ ...info, releases: [] });
      await audit({ actor: req.session.user!.email, action: 'application.registered', applicationId: saved.id, details: { name: saved.name } });
      return { status: 201, body: { id: saved.id } };
    });
    res.status(result.status).json(result.body);
  } catch (e) {
    next(e);
  }
});

const appView = (app: Application, rfcs?: Awaited<ReturnType<typeof rfcStates>>) => ({
  ...app,
  needsRfc: needsRfc(app),
  releases: sortedReleases(app).map((x) => ({
    ...releaseView(x), evidence: evidenceCounts(x),
    rfc: x.requestForChange ? rfcs?.get(x.requestForChange) ?? null : null,
  })),
});

r.get('/:appId', async (req, res, next) => {
  try {
    const app = await findApplication(appId.parse(req.params.appId));
    if (!app) return res.status(404).json({ error: 'NOT_FOUND', message: 'Application not found' });
    res.json(appView(app, await rfcMapFor([app])));
  } catch (e) {
    next(e);
  }
});

/** Audit trail for an application and its releases, newest first. */
r.get('/:appId/activity', async (req, res, next) => {
  try {
    const id = appId.parse(req.params.appId);
    if (!(await findApplication(id))) return res.status(404).json({ error: 'NOT_FOUND', message: 'Application not found' });
    res.json(await listAudit(id));
  } catch (e) {
    next(e);
  }
});

/** Update an application's details; its releases are kept. The ID cannot change. */
r.put('/:appId', async (req, res, next) => {
  try {
    const id = appId.parse(req.params.appId);
    const info = applicationInfoSchema.parse({ ...req.body, id });
    const result = await withAppLock(async () => {
      const existing = await findApplication(id);
      if (!existing) return { status: 404, body: { error: 'NOT_FOUND', message: 'Application not found' } };
      const saved = await saveApplication({ ...info, releases: existing.releases });
      await audit({ actor: req.session.user!.email, action: 'application.updated', applicationId: id });
      return { status: 200, body: appView(saved) };
    });
    res.status(result.status).json(result.body);
  } catch (e) {
    next(e);
  }
});

const releaseInputSchema = releaseSchema
  .omit({ requestForChange: true, evidence: true })
  .refine((x) => x.rollbackVersion !== x.version, { message: 'rollback version must differ from the release version', path: ['rollbackVersion'] })
  .refine((x) => windowStartsInFuture(x.releaseWindow), {
    message: 'the release window has already started; choose a later start time or date',
    path: ['releaseWindow', 'start'],
  });

/** Create a release for a registered application. */
r.post('/:appId/releases', async (req, res, next) => {
  try {
    const id = appId.parse(req.params.appId);
    const input = releaseInputSchema.parse(req.body);
    const result = await withAppLock(async () => {
      const app = await findApplication(id);
      if (!app) return { status: 404, body: { error: 'NOT_FOUND', message: 'Application not found' } };
      if (app.releases.some((x) => x.version === input.version)) {
        return { status: 409, body: { error: 'CONFLICT', message: `${app.name} already has a release v${input.version}` } };
      }
      const release: Release = { ...input, requestForChange: '', evidence: { dev: [], qa: [] } };
      await saveApplication({ ...app, releases: [...app.releases, release] });
      await audit({ actor: req.session.user!.email, action: 'release.created', applicationId: app.id, releaseVersion: release.version,
        details: { plannedDate: release.plannedDate, window: release.releaseWindow } });
      return { status: 201, body: { appId: app.id, version: release.version } };
    });
    res.status(result.status).json(result.body);
  } catch (e) {
    next(e);
  }
});

// ---------- release ----------

r.get('/:appId/releases/:version', async (req, res, next) => {
  try {
    const found = await resolve(req.params);
    if ('error' in found) return res.status(found.error.status).json(found.error.body);
    const { app, release } = found;
    res.json({ ...app, needsRfc: needsRfc(app), releases: sortedReleases(app).map((x) => x.version), release: releaseView(release) });
  } catch (e) {
    next(e);
  }
});

r.get('/:appId/releases/:version/rfc', async (req, res, next) => {
  try {
    const found = await resolve(req.params);
    if ('error' in found) return res.status(found.error.status).json(found.error.body);
    const number = found.release.requestForChange;
    if (!number) return res.json(null);
    const { items } = await changes.list({ query: `number=${sanitizeQueryValue(number)}`, fields: RFC_FIELDS, limit: 1 });
    const rec: any = items[0];
    if (!rec) return res.json(null);
    const approvals = await approvalsForChange(rec.sys_id.value);
    res.json({ ...rec, approvals, approval_summary: summarize(approvals) });
  } catch (e) {
    next(e);
  }
});

const level = z.enum(['1', '2', '3']);
const rfcSchema = z.object({
  justification: z.string().min(5).max(4000),
  implementation_plan: z.string().min(5).max(4000),
  test_plan: z.string().max(4000).optional(),
  backout_plan: z.string().max(4000).optional(),
  risk: z.enum(['1', '2', '3', '4']).default('3'),
  impact: level.default('2'),
  /** The two people who must approve the RFC (ServiceNow sys_user sys_ids) */
  approvers: z.array(z.string().regex(/^[0-9a-f]{32}$/, 'invalid user')).length(2, 'choose two approvers').refine((a) => a[0] !== a[1], 'choose two different approvers'),
});

/** Raise a ServiceNow Request for Change (change_request) for the release and record its number in the JSON. */
r.post('/:appId/releases/:version/rfc', async (req, res, next) => {
  try {
    const body = rfcSchema.parse(req.body);
    const result = await withAppLock(async () => {
      const found = await resolve(req.params);
      if ('error' in found) return found.error;
      const { app, release } = found;
      if (release.requestForChange) {
        return { status: 409, body: { error: 'CONFLICT', message: `RFC ${release.requestForChange} already raised for this release` } };
      }
      if (!needsRfc(app)) {
        return { status: 400, body: { error: 'RFC_NOT_REQUIRED', message: 'An RFC is only needed for releases that deploy to prod' } };
      }
      const missing = EVIDENCE_KINDS.filter((k) => release.evidence[k].length === 0).map((k) => KIND_LABEL[k]);
      if (missing.length) {
        return { status: 400, body: { error: 'EVIDENCE_REQUIRED', message: `Upload ${missing.join(' and ')} evidence before raising the RFC` } };
      }

      const raiser = req.session.user!;
      if (body.approvers.includes(raiser.snUserSysId)) {
        return { status: 400, body: { error: 'VALIDATION', message: "You can't approve an RFC you raise; choose two other people" } };
      }
      const { items: approverUsers } = await users.list({
        query: `sys_idIN${body.approvers.join(',')}^active=true^web_service_access_only!=true`, fields: 'sys_id,name', limit: 2,
      });
      if (approverUsers.length !== 2) return { status: 400, body: { error: 'VALIDATION', message: 'Both approvers must be active ServiceNow users' } };
      const approverNames = (approverUsers as any[]).map((u) => u.name.display_value);

      const rel = releaseView(release);
      const w = rel.releaseWindow;
      const { items } = await groups.list({ query: `name=${sanitizeQueryValue(app.servicenow.assignmentGroup)}`, fields: 'sys_id', limit: 1 });
      const groupId = (items[0] as any)?.sys_id?.value ?? '';
      const user = req.session.user!;
      const pageUrl = `${config.APP_BASE_URL}/${app.id}/release/v${rel.version}`;

      const description = [
        `Release of ${app.name} (${app.id}) from v${app.version} to v${rel.version}.`,
        '',
        'Release notes:',
        ...rel.notes.map((n) => `- ${n}`),
        '',
        `Release window: ${w.start} – ${w.end} ${w.timezone}`,
        `Environments: ${app.environments.map((e) => e.name + (e.requiresChangeRequest ? ' (RFC required)' : '')).join(', ')}`,
        `Configuration item: ${app.servicenow.configurationItem}`,
        `Repository: ${app.repository.url} (${app.repository.defaultBranch})`,
        `Owner: ${app.owner.team} <${app.owner.email}>`,
        `Evidence: ${release.evidence.dev.length} DEV and ${release.evidence.qa.length} QA image(s) attached`,
        `Release page: ${pageUrl}`,
      ].join('\n');

      const created = await changes.create({
        short_description: `[${app.name}] Release v${rel.version}`,
        description,
        type: app.servicenow.changeType,
        category: app.servicenow.incidentCategory,
        risk: body.risk,
        impact: body.impact,
        assignment_group: groupId,
        requested_by: user.snUserSysId,
        start_date: toSnDateTime(w.startUtc),
        end_date: toSnDateTime(w.endUtc),
        justification: body.justification,
        implementation_plan: body.implementation_plan,
        test_plan: body.test_plan ?? '',
        backout_plan: body.backout_plan || `Roll back ${app.name} from v${rel.version} to v${rel.rollbackVersion}.`,
        correlation_id: releaseCorrelationId(app.id, rel.version),
        correlation_display: 'RPaaS',
        // Raised straight into approval by the two chosen approvers
        state: '-3',
        approval: 'requested',
      });

      const number = created.number?.value ?? created.number;
      const changeSysId = created.sys_id?.value ?? created.sys_id;
      await createApprovals(changeSysId, body.approvers);
      await changes.update(changeSysId, { work_notes: `Raised by ${raiser.name}. Approval requested from ${approverNames.join(' and ')}.` });

      // Attach the evidence images to the change request
      const attachmentErrors: string[] = [];
      for (const kind of EVIDENCE_KINDS) {
        for (const item of release.evidence[kind]) {
          try {
            const data = await readEvidence(app.id, release.version, kind, item.id);
            await sn.post('/now/attachment/file', data, {
              params: { table_name: 'change_request', table_sys_id: changeSysId, file_name: `${KIND_LABEL[kind]}-evidence-${item.fileName}` },
              headers: { 'Content-Type': item.contentType },
              maxBodyLength: MAX_IMAGE_BYTES + 1024,
            });
          } catch (err) {
            req.log.warn({ err, file: item.fileName }, 'evidence_attach_failed');
            attachmentErrors.push(`${KIND_LABEL[kind]}: ${item.fileName}`);
          }
        }
      }
      await saveApplication({
        ...app,
        releases: app.releases.map((x) => (x.version === release.version ? { ...x, requestForChange: number } : x)),
      });
      await audit({ actor: req.session.user!.email, action: 'rfc.raised', applicationId: app.id, releaseVersion: release.version,
        details: { number, approvers: approverNames, attachments: release.evidence.dev.length + release.evidence.qa.length - attachmentErrors.length, attachmentErrors } });
      return { status: 201, body: { ...created, attachmentErrors } };
    });
    res.status(result.status).json(result.body);
  } catch (e) {
    next(e);
  }
});

// ---------- evidence ----------

r.post('/:appId/releases/:version/evidence/:kind', upload.array('files', 10), async (req, res, next) => {
  try {
    const { kind } = evidenceParams.parse(req.params);
    const files = (req.files as Express.Multer.File[] | undefined) ?? [];
    if (!files.length) return res.status(400).json({ error: 'VALIDATION', message: 'No files uploaded' });

    const items: (EvidenceItem & { data: Buffer })[] = [];
    for (const f of files) {
      const contentType = sniffImage(f.buffer);
      if (!contentType) return res.status(400).json({ error: 'VALIDATION', message: `${f.originalname} is not a PNG, JPEG, GIF or WebP image` });
      items.push({
        id: crypto.randomBytes(8).toString('hex'),
        fileName: f.originalname.replace(/[^\w.\- ()]/g, '_').slice(-200) || 'image',
        contentType, size: f.size, uploadedBy: req.session.user!.name, uploadedAt: new Date().toISOString(), data: f.buffer,
      });
    }

    const result = await withAppLock(async () => {
      const found = await resolve(req.params);
      if ('error' in found) return found.error;
      const { app, release } = found;
      if (release.requestForChange) {
        return { status: 409, body: { error: 'LOCKED', message: `Evidence is locked: RFC ${release.requestForChange} has been raised` } };
      }
      if (release.evidence[kind].length + items.length > MAX_IMAGES_PER_SECTION) {
        return { status: 400, body: { error: 'VALIDATION', message: `At most ${MAX_IMAGES_PER_SECTION} images per section` } };
      }
      for (const it of items) await writeEvidence(app.id, release.version, kind, it.id, it.data);
      const added = items.map(({ data: _data, ...meta }) => meta);
      const evidence = { ...release.evidence, [kind]: [...release.evidence[kind], ...added] };
      await saveApplication({ ...app, releases: app.releases.map((x) => (x.version === release.version ? { ...x, evidence } : x)) });
      await audit({ actor: req.session.user!.email, action: 'evidence.uploaded', applicationId: app.id, releaseVersion: release.version,
        details: { kind, files: added.map((a) => a.fileName) } });
      return { status: 201, body: evidence };
    });
    res.status(result.status).json(result.body);
  } catch (e) {
    if (e instanceof multer.MulterError) {
      return res.status(400).json({ error: 'VALIDATION', message: e.code === 'LIMIT_FILE_SIZE' ? 'Each image must be 10 MB or smaller' : e.message });
    }
    next(e);
  }
});

r.get('/:appId/releases/:version/evidence/:kind/:id', async (req, res, next) => {
  try {
    const { kind, id } = evidenceFileParams.parse(req.params);
    const found = await resolve(req.params);
    if ('error' in found) return res.status(found.error.status).json(found.error.body);
    const item = found.release.evidence[kind].find((x) => x.id === id);
    if (!item) return res.status(404).json({ error: 'NOT_FOUND' });
    const data = await readEvidence(found.app.id, found.release.version, kind, id);
    res.set({
      'Content-Type': item.contentType,
      'Content-Disposition': `inline; filename="${encodeURIComponent(item.fileName)}"`,
      'Cache-Control': 'private, max-age=3600',
    });
    res.send(data);
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return res.status(404).json({ error: 'NOT_FOUND', message: 'Image file is missing' });
    next(e);
  }
});

r.delete('/:appId/releases/:version/evidence/:kind/:id', async (req, res, next) => {
  try {
    const { kind, id } = evidenceFileParams.parse(req.params);
    const result = await withAppLock(async () => {
      const found = await resolve(req.params);
      if ('error' in found) return found.error;
      const { app, release } = found;
      if (release.requestForChange) {
        return { status: 409, body: { error: 'LOCKED', message: `Evidence is locked: RFC ${release.requestForChange} has been raised` } };
      }
      if (!release.evidence[kind].some((x) => x.id === id)) return { status: 404, body: { error: 'NOT_FOUND' } };
      const evidence = { ...release.evidence, [kind]: release.evidence[kind].filter((x) => x.id !== id) };
      await saveApplication({ ...app, releases: app.releases.map((x) => (x.version === release.version ? { ...x, evidence } : x)) });
      await deleteEvidence(app.id, release.version, kind, id);
      await audit({ actor: req.session.user!.email, action: 'evidence.removed', applicationId: app.id, releaseVersion: release.version,
        details: { kind, file: release.evidence[kind].find((x) => x.id === id)?.fileName } });
      return { status: 200, body: evidence };
    });
    res.status(result.status).json(result.body);
  } catch (e) {
    next(e);
  }
});

export default r;
