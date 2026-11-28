import { sn } from './client';

const DEFAULT_PARAMS = { sysparm_display_value: 'all', sysparm_exclude_reference_link: 'true' };

export type ListQuery = { query?: string; fields?: string; limit?: number; offset?: number };

/** Strip encoded-query operators from free text to prevent query injection. */
export const sanitizeQueryValue = (v: string) => v.replace(/\^(NQ|OR)?/g, ' ').replace(/[\r\n]/g, ' ').trim();

export const table = (name: string) => ({
  list: (q: ListQuery) =>
    sn
      .get(`/now/table/${name}`, {
        params: {
          ...DEFAULT_PARAMS,
          sysparm_query: q.query,
          sysparm_fields: q.fields,
          sysparm_limit: q.limit ?? 20,
          sysparm_offset: q.offset ?? 0,
        },
      })
      .then((r) => ({ items: r.data.result as Record<string, unknown>[], total: Number(r.headers['x-total-count'] ?? 0) })),

  get: (id: string) => sn.get(`/now/table/${name}/${id}`, { params: DEFAULT_PARAMS }).then((r) => r.data.result),
  create: (body: object) => sn.post(`/now/table/${name}`, body, { params: DEFAULT_PARAMS }).then((r) => r.data.result),
  update: (id: string, body: object) =>
    sn.patch(`/now/table/${name}/${id}`, body, { params: DEFAULT_PARAMS }).then((r) => r.data.result),
  remove: (id: string) => sn.delete(`/now/table/${name}/${id}`),
});
