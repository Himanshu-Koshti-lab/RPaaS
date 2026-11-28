import { Router } from 'express';
import { z } from 'zod';
import { sn } from '../servicenow/client';
import { table, sanitizeQueryValue } from '../servicenow/tables';
import { audit } from '../applications/repository';
import { approvalsForChange, setApproval, summarize } from '../servicenow/approvals';

/**
 * RFC (ServiceNow change_request) management: list, view, comment, assign, move through the lifecycle, approve.
 */
const r = Router();
const changes = table('change_request');
const journal = table('sys_journal_field');
const users = table('sys_user');

const sysId = z.string().regex(/^[0-9a-f]{32}$/, 'invalid sys_id');

// change_request.state values
export const STATE = { NEW: '-5', ASSESS: '-4', AUTHORIZE: '-3', SCHEDULED: '-2', IMPLEMENT: '-1', REVIEW: '0', CLOSED: '3', CANCELED: '4' } as const;
const OPEN_STATES: string[] = [STATE.NEW, STATE.ASSESS, STATE.AUTHORIZE, STATE.SCHEDULED, STATE.IMPLEMENT, STATE.REVIEW];

/** Next lifecycle state for each change type; approval decides the step out of Authorize. */
const NEXT: Record<string, Record<string, string>> = {
  normal: { [STATE.NEW]: STATE.ASSESS, [STATE.ASSESS]: STATE.AUTHORIZE, [STATE.SCHEDULED]: STATE.IMPLEMENT, [STATE.IMPLEMENT]: STATE.REVIEW, [STATE.REVIEW]: STATE.CLOSED },
  emergency: { [STATE.NEW]: STATE.AUTHORIZE, [STATE.SCHEDULED]: STATE.IMPLEMENT, [STATE.IMPLEMENT]: STATE.REVIEW, [STATE.REVIEW]: STATE.CLOSED },
  standard: { [STATE.NEW]: STATE.AUTHORIZE, [STATE.SCHEDULED]: STATE.IMPLEMENT, [STATE.IMPLEMENT]: STATE.REVIEW, [STATE.REVIEW]: STATE.CLOSED },
};
export const nextState = (type: string, state: string) => (NEXT[type] ?? NEXT.normal)[state];

/** Once implementation is done the RFC can be closed straight away; Review is optional. */
export const CLOSEABLE_STATES: string[] = [STATE.IMPLEMENT, STATE.REVIEW];
export const canClose = (state: string) => CLOSEABLE_STATES.includes(state);

const LIST_FIELDS = 'sys_id,number,short_description,state,approval,type,risk,assignment_group,assigned_to,start_date,end_date,correlation_id,sys_updated_on';
const v = (rec: any, f: string) => rec?.[f]?.value ?? '';
const actor = (req: any) => req.session.user as { email: string; name: string };
const releaseOf = (rec: any) => {
  const m = /^rpaas:([a-z0-9-]+):(.+)$/.exec(v(rec, 'correlation_id'));
  return m ? { applicationId: m[1], releaseVersion: m[2] } : {};
};

r.get('/', async (req, res, next) => {
  try {
    const { state, q, page, size, source } = z
      .object({
        state: z.enum(['open', 'all', ...Object.values(STATE)]).default('open'),
        q: z.string().max(100).optional(),
        page: z.coerce.number().int().min(0).default(0),
        size: z.coerce.number().int().min(1).max(100).default(20),
        source: z.enum(['rpaas', 'all']).default('rpaas'),
      })
      .parse(req.query);
    const parts = ['ORDERBYDESCsys_updated_on'];
    if (source === 'rpaas') parts.push('correlation_idSTARTSWITHrpaas:');
    if (state === 'open') parts.push(`stateIN${OPEN_STATES.join(',')}`);
    else if (state !== 'all') parts.push(`state=${state}`);
    const s = q ? sanitizeQueryValue(q) : '';
    if (s) parts.push(`numberLIKE${s}^ORshort_descriptionLIKE${s}`);
    res.json(await changes.list({ query: parts.join('^'), fields: LIST_FIELDS, limit: size, offset: page * size }));
  } catch (e) {
    next(e);
  }
});

r.get('/:id', async (req, res, next) => {
  try {
    const id = sysId.parse(req.params.id);
    const [rec, approvals] = await Promise.all([changes.get(id), approvalsForChange(id)]);
    res.json({ ...rec, next_state: nextState(v(rec, 'type'), v(rec, 'state')) ?? null, can_close: canClose(v(rec, 'state')), approvals, approval_summary: summarize(approvals) });
  } catch (e) {
    next(e);
  }
});

r.get('/:id/activity', async (req, res, next) => {
  try {
    const id = sysId.parse(req.params.id);
    const { items } = await journal.list({
      query: `element_id=${id}^elementINcomments,work_notes^ORDERBYDESCsys_created_on`,
      fields: 'sys_id,element,value,sys_created_on,sys_created_by',
      limit: 200,
    });
    res.json(items);
  } catch (e) {
    next(e);
  }
});

r.get('/:id/attachments', async (req, res, next) => {
  try {
    const id = sysId.parse(req.params.id);
    const { data } = await sn.get('/now/attachment', { params: { sysparm_query: `table_name=change_request^table_sys_id=${id}` } });
    res.json(
      (data.result as any[]).map((a) => ({
        sys_id: a.sys_id, file_name: a.file_name, content_type: a.content_type, size_bytes: Number(a.size_bytes), created_on: a.sys_created_on,
      })),
    );
  } catch (e) {
    next(e);
  }
});

/** Streams an attachment through the server, so the browser never needs ServiceNow credentials. */
r.get('/:id/attachments/:attId/file', async (req, res, next) => {
  try {
    const id = sysId.parse(req.params.id);
    const attId = sysId.parse(req.params.attId);
    const { data: meta } = await sn.get(`/now/attachment/${attId}`);
    if (meta.result.table_sys_id !== id) return res.status(404).json({ error: 'NOT_FOUND' });
    const file = await sn.get(`/now/attachment/${attId}/file`, { responseType: 'arraybuffer' });
    const type = String(meta.result.content_type);
    res.set({
      'Content-Type': /^image\/(png|jpeg|gif|webp)$/.test(type) ? type : 'application/octet-stream',
      'Content-Disposition': `inline; filename="${encodeURIComponent(meta.result.file_name)}"`,
      'Cache-Control': 'private, max-age=3600',
    });
    res.send(Buffer.from(file.data));
  } catch (e) {
    next(e);
  }
});


r.post('/:id/comments', async (req, res, next) => {
  try {
    const { text, internal } = z.object({ text: z.string().min(1).max(4000), internal: z.boolean().default(false) }).parse(req.body);
    const id = sysId.parse(req.params.id);
    // RPaaS writes to ServiceNow as its integration user, so record who actually wrote the note
    const signed = `${text}\n— ${actor(req).name}`;
    res.json(await changes.update(id, internal ? { work_notes: signed } : { comments: signed }));
  } catch (e) {
    next(e);
  }
});

r.post('/:id/assign', async (req, res, next) => {
  try {
    const { assigned_to } = z.object({ assigned_to: sysId.or(z.literal('')) }).parse(req.body);
    const id = sysId.parse(req.params.id);
    res.json(await changes.update(id, { assigned_to }));
  } catch (e) {
    next(e);
  }
});

const CLOSE_CODES = ['successful', 'successful_issues', 'unsuccessful'] as const;

/** Moves the RFC one step along its lifecycle, or cancels it. */
r.post('/:id/transition', async (req, res, next) => {
  try {
    const id = sysId.parse(req.params.id);
    const body = z
      .object({
        to: z.enum([STATE.ASSESS, STATE.AUTHORIZE, STATE.SCHEDULED, STATE.IMPLEMENT, STATE.REVIEW, STATE.CLOSED, STATE.CANCELED]),
        close_code: z.enum(CLOSE_CODES).optional(),
        close_notes: z.string().max(4000).optional(),
      })
      .parse(req.body);
    const rec = await changes.get(id);
    const state = v(rec, 'state');
    const type = v(rec, 'type');

    if (!OPEN_STATES.includes(state)) return res.status(409).json({ error: 'CONFLICT', message: 'The RFC is already closed or canceled' });
    if (body.to === STATE.CANCELED) {
      if (!body.close_notes?.trim()) return res.status(400).json({ error: 'VALIDATION', message: 'A reason is required to cancel' });
    } else if (body.to === STATE.CLOSED) {
      if (!canClose(state)) return res.status(409).json({ error: 'CONFLICT', message: `An RFC can be closed once it reaches Implement (it is in ${rec.state.display_value})` });
    } else if (nextState(type, state) !== body.to) {
      return res.status(409).json({ error: 'CONFLICT', message: `Can't move a ${type} change from ${rec.state.display_value} to that state` });
    }
    if (body.to === STATE.CLOSED && (!body.close_code || !body.close_notes?.trim())) {
      return res.status(400).json({ error: 'VALIDATION', message: 'A close code and close notes are required to close' });
    }

    const patch: Record<string, string> = { state: body.to };
    if (body.to === STATE.AUTHORIZE) patch.approval = 'requested';
    if (body.to === STATE.CLOSED) Object.assign(patch, { close_code: body.close_code!, close_notes: body.close_notes! });
    if (body.to === STATE.CANCELED) Object.assign(patch, { close_notes: body.close_notes!, work_notes: `Canceled: ${body.close_notes}` });

    let approvals = await approvalsForChange(id, false);
    if (body.to === STATE.AUTHORIZE && approvals.length) {
      // Asking for approval again: the same approvers decide again
      for (const a of approvals) await setApproval(a.sys_id, 'requested');
    }
    const updated = await changes.update(id, patch);
    approvals = await approvalsForChange(id);
    await audit({ actor: actor(req).email, action: body.to === STATE.CANCELED ? 'rfc.canceled' : 'rfc.transitioned', ...releaseOf(rec),
      details: { number: v(rec, 'number'), from: rec.state.display_value, to: updated.state.display_value } });
    res.json({ ...updated, next_state: nextState(type, body.to) ?? null, can_close: canClose(body.to), approvals, approval_summary: summarize(approvals) });
  } catch (e) {
    next(e);
  }
});

/**
 * Approve or reject an RFC waiting in Authorize, as the signed-in user.
 * - RFCs raised by RPaaS have approval records: only a listed approver can decide, once.
 *   Any rejection rejects the RFC (back to New; other approvals no longer required);
 *   when every approver has approved, the RFC is approved and moves to Scheduled.
 * - Change requests without approval records (created outside RPaaS) keep the single-step approval.
 */
r.post('/:id/approval', async (req, res, next) => {
  try {
    const id = sysId.parse(req.params.id);
    const { decision, comment } = z.object({ decision: z.enum(['approved', 'rejected']), comment: z.string().max(4000).default('') }).parse(req.body);
    const rec = await changes.get(id);
    if (v(rec, 'state') !== STATE.AUTHORIZE) return res.status(409).json({ error: 'CONFLICT', message: 'Only RFCs waiting for approval (Authorize) can be approved or rejected' });
    if (decision === 'rejected' && !comment.trim()) return res.status(400).json({ error: 'VALIDATION', message: 'Give a reason for rejecting' });

    const who = req.session.user!;
    const verb = decision === 'approved' ? 'Approved' : 'Rejected';
    let approvals = await approvalsForChange(id, false);
    let patch: Record<string, string>;

    if (approvals.length) {
      const mine = approvals.find((a) => a.approver.sys_id === who.snUserSysId);
      if (!mine) return res.status(403).json({ error: 'FORBIDDEN', message: 'You are not an approver for this RFC' });
      if (mine.state !== 'requested') return res.status(409).json({ error: 'CONFLICT', message: `You have already ${mine.state} this RFC` });

      await setApproval(mine.sys_id, decision, comment.trim() || undefined);
      approvals = approvals.map((a) => (a.sys_id === mine.sys_id ? { ...a, state: decision } : a));
      const summary = summarize(approvals);
      const note = `${verb} by ${who.name}${comment ? `: ${comment}` : ''}`;
      if (summary.status === 'rejected') {
        for (const a of approvals.filter((x) => x.state === 'requested')) await setApproval(a.sys_id, 'not_required');
        patch = { approval: 'rejected', state: STATE.NEW, work_notes: `${note}\nRFC rejected; back to New.` };
      } else if (summary.status === 'approved') {
        patch = { approval: 'approved', state: STATE.SCHEDULED, work_notes: `${note}\nAll ${summary.total} approvers approved; RFC scheduled.` };
      } else {
        patch = { work_notes: `${note} (${summary.approved} of ${summary.total} approvals)` };
      }
    } else {
      patch = {
        approval: decision,
        state: decision === 'approved' ? STATE.SCHEDULED : STATE.NEW,
        work_notes: `${verb} by ${who.name}${comment ? `: ${comment}` : ''}`,
      };
    }

    const updated = await changes.update(id, patch);
    approvals = await approvalsForChange(id);
    await audit({ actor: who.email, action: `rfc.${decision}`, ...releaseOf(rec), details: { number: v(rec, 'number'), comment, approvals: summarize(approvals) } });
    res.json({ ...updated, next_state: nextState(v(rec, 'type'), v(updated, 'state')) ?? null, can_close: canClose(v(updated, 'state')), approvals, approval_summary: summarize(approvals) });
  } catch (e) {
    next(e);
  }
});

/** Active users, for the "Assigned to" list. */
export const usersRouter = Router().get('/', async (_req, res, next) => {
  try {
    const { items } = await users.list({ query: 'active=true^web_service_access_only!=true^ORDERBYname', fields: 'sys_id,name,email', limit: 500 });
    res.json(items.map((u: any) => ({ value: u.sys_id.value, label: u.name.display_value, email: u.email.value })));
  } catch (e) {
    next(e);
  }
});

export default r;
