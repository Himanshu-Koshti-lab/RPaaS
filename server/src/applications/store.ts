import fs from 'fs/promises';
import path from 'path';
import { z } from 'zod';


const localDateTime = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, 'expected YYYY-MM-DDTHH:mm');
export const semver = z.string().regex(/^\d+\.\d+\.\d+([-+][\w.]+)?$/, 'expected a version like 1.2.3');
export const appId = z.string().regex(/^[a-z0-9][a-z0-9-]{1,62}$/, 'lowercase letters, digits and dashes');

const timezone = z.string().refine((tz) => {
  try {
    new Intl.DateTimeFormat('en', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}, 'unknown IANA timezone');

export const EVIDENCE_KINDS = ['dev', 'qa'] as const;
export type EvidenceKind = (typeof EVIDENCE_KINDS)[number];

export const evidenceItemSchema = z.object({
  id: z.string().regex(/^[0-9a-f]{16}$/),
  fileName: z.string().min(1).max(200),
  contentType: z.enum(['image/png', 'image/jpeg', 'image/gif', 'image/webp']),
  size: z.number().int().nonnegative(),
  uploadedBy: z.string(),
  uploadedAt: z.string(),
});
export type EvidenceItem = z.infer<typeof evidenceItemSchema>;

export const releaseSchema = z.object({
  version: semver,
  plannedDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'expected YYYY-MM-DD'),
  rollbackVersion: semver,
  releaseWindow: z
    .object({ start: localDateTime, end: localDateTime, timezone })
    .refine((w) => w.end > w.start, { message: 'release window end must be after start', path: ['end'] }),
  notes: z.array(z.string().min(1)).min(1, 'add at least one release note'),
  /** ServiceNow RFC (change_request) number, filled in when the RFC is raised */
  requestForChange: z.string().default(''),
  /** Screenshots proving the release was tested; at least one of each is required before raising the RFC */
  evidence: z
    .object({ dev: z.array(evidenceItemSchema).default([]), qa: z.array(evidenceItemSchema).default([]) })
    .default({ dev: [], qa: [] }),
});

export const isProd = (envName: string) => envName.trim().toLowerCase() === 'prod';
export const needsRfc = (app: { environments: { name: string }[] }) => app.environments.some((e) => isProd(e.name));

export const applicationInfoSchema = z.object({
  id: appId,
  name: z.string().min(1).max(100),
  description: z.string().max(500).default(''),
  version: semver,
  status: z.enum(['active', 'deprecated', 'retired']),
  owner: z.object({ team: z.string().min(1), email: z.string().email() }),
  repository: z.object({ url: z.string().url(), defaultBranch: z.string().min(1) }),
  servicenow: z.object({
    configurationItem: z.string().min(1),
    assignmentGroup: z.string().min(1),
    changeType: z.enum(['standard', 'normal', 'emergency']),
    incidentCategory: z.string().min(1),
  }),
  environments: z
    .array(
      z
        .object({ name: z.string().min(1), url: z.string().url(), requiresChangeRequest: z.boolean().optional() })
        // An RFC is needed only for production; derived from the name, never taken from input
        .transform((e) => ({ ...e, requiresChangeRequest: isProd(e.name) })),
    )
    .min(1, 'add at least one environment'),
  tags: z.array(z.string()).default([]),
});

export const applicationSchema = applicationInfoSchema.extend({
  releases: z.array(releaseSchema).default([]),
});

export type Application = z.infer<typeof applicationSchema>;
export type Release = z.infer<typeof releaseSchema>;

/** Offset (ms) of `timeZone` from UTC at the given instant. */
function tzOffsetMs(instant: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
  }).formatToParts(new Date(instant));
  const n = (t: string) => Number(parts.find((p) => p.type === t)!.value);
  return Date.UTC(n('year'), n('month') - 1, n('day'), n('hour'), n('minute'), n('second')) - Math.floor(instant / 1000) * 1000;
}

/** Converts a wall-clock time ("2026-12-15T22:00") in `timeZone` to a UTC ISO string. */
export function zonedToUtc(local: string, timeZone: string): string {
  const [d, t] = local.split('T');
  const [y, mo, da] = d.split('-').map(Number);
  const [h, mi] = t.split(':').map(Number);
  const wall = Date.UTC(y, mo - 1, da, h, mi);
  let utc = wall - tzOffsetMs(wall, timeZone);
  utc = wall - tzOffsetMs(utc, timeZone); // second pass settles DST boundaries
  return new Date(utc).toISOString();
}

/** A release can only be planned for a window that hasn't started yet. */
export const windowStartsInFuture = (w: { start: string; timezone: string }, now = Date.now()) =>
  Date.parse(zonedToUtc(w.start, w.timezone)) > now;

/** ISO → ServiceNow glide_date_time ("YYYY-MM-DD HH:mm:ss", UTC). */
export const toSnDateTime = (iso: string) => iso.replace('T', ' ').slice(0, 19);

export type ReleaseWindowStatus = 'upcoming' | 'in_progress' | 'completed';

export function releaseView(release: Release, now = Date.now()) {
  const w = release.releaseWindow;
  const startUtc = zonedToUtc(w.start, w.timezone);
  const endUtc = zonedToUtc(w.end, w.timezone);
  const status: ReleaseWindowStatus = now < Date.parse(startUtc) ? 'upcoming' : now <= Date.parse(endUtc) ? 'in_progress' : 'completed';
  return { ...release, releaseWindow: { ...w, startUtc, endUtc, status } };
}

export const compareVersions = (a: string, b: string) => {
  const pa = a.split(/[-+]/)[0].split('.').map(Number);
  const pb = b.split(/[-+]/)[0].split('.').map(Number);
  for (let i = 0; i < 3; i++) if (pa[i] !== pb[i]) return pa[i] - pb[i];
  return a.localeCompare(b);
};

// ---------- evidence files ----------

const EVIDENCE_DIR = path.resolve(process.env.EVIDENCE_DIR ?? path.join(process.cwd(), 'evidence'));

/** All path parts are schema-validated (app id, semver, kind enum, hex id), so the path cannot escape EVIDENCE_DIR. */
export const evidencePath = (appId: string, version: string, kind: EvidenceKind, id: string) =>
  path.join(EVIDENCE_DIR, appId, version, kind, id);

export async function writeEvidence(appId: string, version: string, kind: EvidenceKind, id: string, data: Buffer) {
  const file = evidencePath(appId, version, kind, id);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, data);
}

export const readEvidence = (appId: string, version: string, kind: EvidenceKind, id: string) =>
  fs.readFile(evidencePath(appId, version, kind, id));

export const deleteEvidence = (appId: string, version: string, kind: EvidenceKind, id: string) =>
  fs.rm(evidencePath(appId, version, kind, id), { force: true });

/** Detects the real image type from the file's first bytes; the browser-supplied MIME type is not trusted. */
export function sniffImage(buf: Buffer): EvidenceItem['contentType'] | null {
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.length >= 6 && /^GIF8[79]a$/.test(buf.subarray(0, 6).toString('latin1'))) return 'image/gif';
  if (buf.length >= 12 && buf.subarray(0, 4).toString('latin1') === 'RIFF' && buf.subarray(8, 12).toString('latin1') === 'WEBP') return 'image/webp';
  return null;
}

/** Value stored in correlation_id to tie a ServiceNow record to a release. */
export const releaseCorrelationId = (id: string, version: string) => `rpaas:${id}:${version}`;
