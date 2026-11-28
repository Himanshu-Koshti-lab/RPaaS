import { Router } from 'express';
import { z } from 'zod';
import { table, sanitizeQueryValue } from '../servicenow/tables';

const r = Router();
const incidents = table('incident');
const journal = table('sys_journal_field');

const sysId = z.string().regex(/^[0-9a-f]{32}$/, 'invalid sys_id');
const level = z.enum(['1', '2', '3']);

const createSchema = z.object({
  short_description: z.string().min(5).max(160),
  description: z.string().max(4000).optional(),
  urgency: level.default('3'),
  impact: level.default('3'),
  category: z.string().max(40).optional(),
});

// Field allow-list: nothing else is passed through to ServiceNow
const updateSchema = z
  .object({
    short_description: z.string().min(5).max(160),
    description: z.string().max(4000),
    urgency: level,
    impact: level,
    category: z.string().max(40),
    state: z.enum(['1', '2', '3']),
    assigned_to: sysId.or(z.literal('')),
  })
  .partial()
  .strict();

const LIST_FIELDS = 'sys_id,number,short_description,state,priority,assigned_to,caller_id,sys_updated_on';

r.get('/', async (req, res, next) => {
  try {
    const { state, q, page, size } = z
      .object({
        state: z.string().regex(/^\d+(,\d+)*$/).optional(),
        q: z.string().max(100).optional(),
        page: z.coerce.number().int().min(0).default(0),
        size: z.coerce.number().int().min(1).max(100).default(20),
      })
      .parse(req.query);
    const parts = ['ORDERBYDESCsys_updated_on'];
    if (state) parts.push(state.includes(',') ? `stateIN${state}` : `state=${state}`);
    if (q) {
      const s = sanitizeQueryValue(q);
      if (s) parts.push(`short_descriptionLIKE${s}^ORnumberLIKE${s}`);
    }
    res.json(await incidents.list({ query: parts.join('^'), fields: LIST_FIELDS, limit: size, offset: page * size }));
  } catch (e) {
    next(e);
  }
});

r.get('/:id', async (req, res, next) => {
  try {
    res.json(await incidents.get(sysId.parse(req.params.id)));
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
      limit: 100,
    });
    res.json(items);
  } catch (e) {
    next(e);
  }
});

r.post('/', async (req, res, next) => {
  try {
    const body = createSchema.parse(req.body);
    const user = req.session.user!;
    res.status(201).json(await incidents.create({ ...body, caller_id: user.snUserSysId, opened_by: user.snUserSysId }));
  } catch (e) {
    next(e);
  }
});

r.patch('/:id', async (req, res, next) => {
  try {
    res.json(await incidents.update(sysId.parse(req.params.id), updateSchema.parse(req.body)));
  } catch (e) {
    next(e);
  }
});

r.post('/:id/comments', async (req, res, next) => {
  try {
    const { text, internal } = z
      .object({ text: z.string().min(1).max(4000), internal: z.boolean().default(false) })
      .parse(req.body);
    const id = sysId.parse(req.params.id);
    res.json(await incidents.update(id, internal ? { work_notes: text } : { comments: text }));
  } catch (e) {
    next(e);
  }
});

r.post('/:id/resolve', async (req, res, next) => {
  try {
    const { close_code, close_notes } = z
      .object({ close_code: z.string().min(1).max(80), close_notes: z.string().min(1).max(4000) })
      .parse(req.body);
    res.json(await incidents.update(sysId.parse(req.params.id), { state: '6', close_code, close_notes }));
  } catch (e) {
    next(e);
  }
});

r.post('/:id/close', async (req, res, next) => {
  try {
    res.json(await incidents.update(sysId.parse(req.params.id), { state: '7' }));
  } catch (e) {
    next(e);
  }
});

r.post('/:id/reopen', async (req, res, next) => {
  try {
    res.json(await incidents.update(sysId.parse(req.params.id), { state: '2' }));
  } catch (e) {
    next(e);
  }
});

export default r;
