import { Router } from 'express';
import { z } from 'zod';
import { sn } from '../servicenow/client';
import { table } from '../servicenow/tables';

// Choice lists + dashboard stats
const r = Router();
const choices = table('sys_choice');
const cache = new Map<string, { at: number; data: unknown }>();
const TTL = 10 * 60_000;

r.get('/choices/:table/:field', async (req, res, next) => {
  try {
    const { table: t, field } = z
      .object({ table: z.enum(['incident', 'change_request', 'sc_req_item']), field: z.string().regex(/^[a-z_]+$/) })
      .parse(req.params);
    const key = `${t}.${field}`;
    const hit = cache.get(key);
    if (hit && Date.now() - hit.at < TTL) return res.json(hit.data);
    const { items } = await choices.list({
      query: `name=${t}^element=${field}^inactive=false^ORDERBYsequence`,
      fields: 'value,label',
      limit: 200,
    });
    const data = items.map((c: any) => ({ value: c.value.value, label: c.label.value }));
    cache.set(key, { at: Date.now(), data });
    res.json(data);
  } catch (e) {
    next(e);
  }
});

r.get('/stats/incidents', async (req, res, next) => {
  try {
    const { data } = await sn.get('/now/stats/incident', {
      params: { sysparm_count: 'true', sysparm_group_by: 'state', sysparm_display_value: 'true' },
    });
    res.json(
      (data.result as any[]).map((g) => ({
        state: g.groupby_fields[0].value,
        label: g.groupby_fields[0].display_value ?? g.groupby_fields[0].value,
        count: Number(g.stats.count),
      })),
    );
  } catch (e) {
    next(e);
  }
});


r.get('/groups', async (_req, res, next) => {
  try {
    const hit = cache.get('groups');
    if (hit && Date.now() - hit.at < TTL) return res.json(hit.data);
    const { items } = await table('sys_user_group').list({ query: 'active=true^ORDERBYname', fields: 'sys_id,name', limit: 500 });
    const data = items.map((g: any) => ({ value: g.name.value, label: g.name.display_value }));
    cache.set('groups', { at: Date.now(), data });
    res.json(data);
  } catch (e) {
    next(e);
  }
});
export default r;
