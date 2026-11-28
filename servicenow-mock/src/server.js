'use strict';
// Local ServiceNow mock: a dependency-free stand-in for a ServiceNow instance.
// Emulates OAuth (oauth_token.do), Table API, Stats API, Attachment API,
// Service Catalog order_now, and Business-Rule style outbound webhooks.

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { parse, matches, sort } = require('./query');
const { seed, priorityOf } = require('./seed');
const { sysId, now } = require('./util');

const cfg = {
  port: Number(process.env.PORT || 8080),
  dataDir: process.env.DATA_DIR || path.join(__dirname, '..', 'data'),
  clientId: process.env.SN_CLIENT_ID || 'mock-client-id',
  clientSecret: process.env.SN_CLIENT_SECRET || 'mock-client-secret',
  adminUser: process.env.SN_ADMIN_USER || 'admin',
  adminPassword: process.env.SN_ADMIN_PASSWORD || 'admin',
  tokenTtl: Number(process.env.SN_TOKEN_TTL || 1800),
  webhookUrl: process.env.WEBHOOK_URL || '',
  webhookSecret: process.env.WEBHOOK_SECRET || 'shared-secret-for-hmac',
  webhookTables: (process.env.WEBHOOK_TABLES || 'incident,change_request,sc_req_item').split(','),
  latencyMs: Number(process.env.MOCK_LATENCY_MS || 0),
};

// ---------- storage ----------
const dbFile = path.join(cfg.dataDir, 'db.json');
const filesDir = path.join(cfg.dataDir, 'attachments');
fs.mkdirSync(filesDir, { recursive: true });
let db = fs.existsSync(dbFile) ? JSON.parse(fs.readFileSync(dbFile, 'utf8')) : seed();
let saveTimer = null;
const persist = () => {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => fs.writeFile(dbFile, JSON.stringify(db, null, 1), () => {}), 200);
};
persist();

const tokens = new Map(); // access_token -> { user, expiresAt }

// ---------- metadata ----------
const NUMBER_PREFIX = { incident: 'INC', change_request: 'CHG', sc_request: 'REQ', sc_req_item: 'RITM' };
const REFERENCES = {
  caller_id: 'sys_user', opened_by: 'sys_user', assigned_to: 'sys_user', requested_by: 'sys_user',
  requested_for: 'sys_user', resolved_by: 'sys_user', closed_by: 'sys_user',
  assignment_group: 'sys_user_group', cat_item: 'sc_cat_item', request: 'sc_request',
  approver: 'sys_user', sysapproval: 'change_request', document_id: 'change_request',
};
const JOURNAL_FIELDS = ['comments', 'work_notes'];
const READ_ONLY = ['sys_id', 'number', 'sys_created_on', 'sys_created_by', 'sys_mod_count'];

const displayOf = (table, rec) => rec.number || rec.name || rec.user_name || rec.label || rec.sys_id;

function choiceLabel(table, field, value) {
  const c = db.sys_choice.find((x) => x.name === table && x.element === field && x.value === value);
  return c ? c.label : value;
}

function fieldDisplay(table, rec, field) {
  const value = rec[field] ?? '';
  if (JOURNAL_FIELDS.includes(field) || field === 'comments_and_work_notes') {
    const kinds = field === 'comments_and_work_notes' ? JOURNAL_FIELDS : [field];
    return db.sys_journal_field
      .filter((j) => j.element_id === rec.sys_id && kinds.includes(j.element))
      .sort((a, b) => (a.sys_created_on < b.sys_created_on ? 1 : -1))
      .map((j) => `${j.sys_created_on} - ${j.sys_created_by} (${j.element === 'comments' ? 'Additional comments' : 'Work notes'})\n${j.value}`)
      .join('\n\n');
  }
  if (REFERENCES[field] && value) {
    const ref = (db[REFERENCES[field]] || []).find((r) => r.sys_id === value);
    return ref ? displayOf(REFERENCES[field], ref) : value;
  }
  return choiceLabel(table, field, value);
}

function render(table, rec, q) {
  const dv = String(q.sysparm_display_value || 'false');
  const excludeLink = String(q.sysparm_exclude_reference_link || 'false') === 'true';
  const fields = q.sysparm_fields ? String(q.sysparm_fields).split(',').map((f) => f.trim()).filter(Boolean) : Object.keys(rec);
  const out = {};
  for (const f of fields) {
    if (f === 'variables' && table === 'sc_cat_item') continue;
    const value = JOURNAL_FIELDS.includes(f) ? '' : rec[f] ?? '';
    const display = dv === 'false' ? value : fieldDisplay(table, rec, f);
    const isRef = REFERENCES[f] && value;
    const link = `${baseUrl}/api/now/table/${REFERENCES[f]}/${value}`;
    if (dv === 'all') out[f] = { value, display_value: display, ...(isRef && !excludeLink ? { link } : {}) };
    else if (isRef && !excludeLink) out[f] = { value: dv === 'true' ? display : value, link };
    else out[f] = dv === 'true' ? display : value;
  }
  return out;
}

// ---------- mutations ----------
const stringify = (body) => Object.fromEntries(Object.entries(body).map(([k, v]) => [k, v == null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v)]));

function applyJournal(table, rec, body, actor) {
  for (const f of JOURNAL_FIELDS) {
    if (body[f]) db.sys_journal_field.push({ sys_id: sysId(), name: table, element: f, element_id: rec.sys_id, value: body[f], sys_created_on: now(), sys_created_by: actor });
    delete body[f];
  }
}

function derive(table, rec) {
  if ((table === 'incident' || table === 'change_request') && (rec.impact || rec.urgency)) {
    rec.priority = priorityOf(rec.impact || '3', rec.urgency || '3');
  }
  if (table === 'incident') rec.active = ['6', '7', '8'].includes(rec.state) ? 'false' : 'true';
}

function insert(table, body, actor) {
  db[table] = db[table] || [];
  body = stringify(body);
  const t = now();
  const rec = { sys_id: sysId(), sys_created_on: t, sys_updated_on: t, sys_created_by: actor, sys_updated_by: actor, sys_mod_count: '0' };
  if (NUMBER_PREFIX[table]) {
    db._counters[table] = (db._counters[table] || 1000) + 1;
    rec.number = `${NUMBER_PREFIX[table]}${String(db._counters[table]).padStart(7, '0')}`;
  }
  if (table === 'incident') Object.assign(rec, { state: '1', impact: '3', urgency: '3', active: 'true', opened_by: (db.sys_user.find((u) => u.user_name === actor) || {}).sys_id || '' });
  if (table === 'change_request') Object.assign(rec, { state: '-5', type: 'normal', risk: '3', approval: 'not requested', active: 'true' });
  applyJournal(table, rec, body, actor);
  for (const k of READ_ONLY) delete body[k];
  Object.assign(rec, body);
  derive(table, rec);
  db[table].push(rec);
  persist();
  fireWebhook(table, rec, 'insert');
  return rec;
}

function update(table, rec, body, actor) {
  body = stringify(body);
  applyJournal(table, rec, body, actor);
  for (const k of READ_ONLY) delete body[k];
  Object.assign(rec, body, { sys_updated_on: now(), sys_updated_by: actor, sys_mod_count: String(Number(rec.sys_mod_count || 0) + 1) });
  derive(table, rec);
  persist();
  fireWebhook(table, rec, 'update');
  return rec;
}

function remove(table, rec) {
  db[table] = db[table].filter((r) => r.sys_id !== rec.sys_id);
  persist();
  fireWebhook(table, rec, 'delete');
}

// ---------- webhooks (emulates the Business Rule + Outbound REST Message) ----------
function fireWebhook(table, rec, operation) {
  if (!cfg.webhookUrl || !cfg.webhookTables.includes(table)) return;
  const payload = JSON.stringify({ table, sys_id: rec.sys_id, number: rec.number || '', state: rec.state || '', operation, updated_on: rec.sys_updated_on });
  const sig = crypto.createHash('sha256').update(cfg.webhookSecret + payload).digest('hex');
  fetch(cfg.webhookUrl, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-SN-Signature': sig }, body: payload })
    .then((r) => log(`webhook ${operation} ${table} ${rec.number || rec.sys_id} -> ${r.status}`))
    .catch((e) => log(`webhook ${operation} ${table} failed: ${e.cause?.code || e.message}`));
}

// ---------- http helpers ----------
let baseUrl = `http://localhost:${cfg.port}`;
const log = (...a) => console.log(new Date().toISOString(), ...a);

function send(res, status, body, headers = {}) {
  const data = body === undefined ? '' : JSON.stringify(body);
  res.writeHead(status, { 'Content-Type': 'application/json;charset=UTF-8', ...headers });
  res.end(data);
}
const fail = (res, status, message, detail = '') => send(res, status, { error: { message, detail }, status: 'failure' });

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

async function jsonBody(req) {
  const buf = await readBody(req);
  if (!buf.length) return {};
  const ct = req.headers['content-type'] || '';
  if (ct.includes('application/x-www-form-urlencoded')) return Object.fromEntries(new URLSearchParams(buf.toString()));
  return JSON.parse(buf.toString());
}

function authenticate(req) {
  const h = req.headers.authorization || '';
  if (h.startsWith('Bearer ')) {
    const t = tokens.get(h.slice(7));
    if (t && t.expiresAt > Date.now()) return t.user;
    return null;
  }
  if (h.startsWith('Basic ')) {
    const [u, p] = Buffer.from(h.slice(6), 'base64').toString().split(':');
    if (u === cfg.adminUser && p === cfg.adminPassword) return u;
  }
  return null;
}

function issueToken(user) {
  const access_token = crypto.randomBytes(32).toString('base64url');
  const refresh_token = crypto.randomBytes(32).toString('base64url');
  tokens.set(access_token, { user, expiresAt: Date.now() + cfg.tokenTtl * 1000 });
  return { access_token, refresh_token, scope: 'useraccount', token_type: 'Bearer', expires_in: cfg.tokenTtl };
}

// ---------- routes ----------
async function handle(req, res) {
  const url = new URL(req.url, baseUrl);
  const q = Object.fromEntries(url.searchParams);
  const parts = url.pathname.split('/').filter(Boolean);
  const method = req.method;

  if (cfg.latencyMs) await new Promise((r) => setTimeout(r, cfg.latencyMs));

  // --- public endpoints ---
  if (url.pathname === '/' || url.pathname === '/mock/health') {
    return send(res, 200, {
      mock: 'servicenow', ok: true,
      tables: Object.keys(db).filter((k) => !k.startsWith('_')).map((k) => `${k} (${db[k].length})`),
      oauth: { token_url: `${baseUrl}/oauth_token.do`, client_id: cfg.clientId, grants: ['client_credentials', 'password', 'refresh_token'] },
      webhook: cfg.webhookUrl || '(disabled: set WEBHOOK_URL)',
    });
  }
  if (url.pathname === '/mock/reset' && method === 'POST') {
    db = seed(); persist();
    for (const f of fs.readdirSync(filesDir)) fs.unlinkSync(path.join(filesDir, f));
    return send(res, 200, { reset: true });
  }
  if (url.pathname === '/oauth_token.do' && method === 'POST') {
    const b = await jsonBody(req);
    if (b.client_id !== cfg.clientId || b.client_secret !== cfg.clientSecret) {
      return send(res, 401, { error_description: 'access_denied', error: 'server_error' });
    }
    if (b.grant_type === 'client_credentials' || b.grant_type === 'refresh_token') return send(res, 200, issueToken('svc_react_integration'));
    if (b.grant_type === 'password') {
      if (b.username === cfg.adminUser && b.password === cfg.adminPassword) return send(res, 200, issueToken(b.username));
      return send(res, 401, { error_description: 'access_denied', error: 'server_error' });
    }
    return send(res, 400, { error_description: 'unsupported grant type', error: 'unsupported_grant_type' });
  }

  // --- authenticated API ---
  if (parts[0] !== 'api') return fail(res, 404, 'Requested URI does not represent any resource');
  const actor = authenticate(req);
  if (!actor) return fail(res, 401, 'User Not Authenticated', 'Required to provide Auth information');

  // Table API: /api/now/table/{table}[/{sys_id}]   (also /api/now/v2/table/...)
  const tIdx = parts[1] === 'now' && (parts[2] === 'table' ? 3 : parts[2] === 'v2' && parts[3] === 'table' ? 4 : -1);
  if (tIdx > 0) {
    const table = parts[tIdx];
    const id = parts[tIdx + 1];
    if (!db[table] || table.startsWith('_')) {
      if (method === 'POST') db[table] = []; // allow ad-hoc custom tables on insert, like u_ / x_ tables
      else return fail(res, 400, 'Invalid table', table);
    }
    if (!id) {
      if (method === 'GET') {
        const parsed = parse(q.sysparm_query);
        const all = sort(db[table].filter((r) => matches(r, parsed)), parsed.orderBy);
        const offset = Number(q.sysparm_offset || 0);
        const limit = Number(q.sysparm_limit || 10000);
        const page = all.slice(offset, offset + limit).map((r) => render(table, r, q));
        return send(res, 200, { result: page }, { 'X-Total-Count': String(all.length) });
      }
      if (method === 'POST') return send(res, 201, { result: render(table, insert(table, await jsonBody(req), actor), q) });
      return fail(res, 405, 'Method not supported');
    }
    const rec = db[table].find((r) => r.sys_id === id);
    if (!rec) return fail(res, 404, 'No Record found', 'Record doesn\'t exist or ACL restricts the record retrieval');
    if (method === 'GET') return send(res, 200, { result: render(table, rec, q) });
    if (method === 'PATCH' || method === 'PUT') return send(res, 200, { result: render(table, update(table, rec, await jsonBody(req), actor), q) });
    if (method === 'DELETE') { remove(table, rec); res.writeHead(204); return res.end(); }
    return fail(res, 405, 'Method not supported');
  }

  // Stats API: /api/now/stats/{table}
  if (parts[1] === 'now' && parts[2] === 'stats' && parts[3] && method === 'GET') {
    const table = parts[3];
    if (!db[table]) return fail(res, 400, 'Invalid table', table);
    const rows = db[table].filter((r) => matches(r, parse(q.sysparm_query)));
    if (!q.sysparm_group_by) return send(res, 200, { result: { stats: { count: String(rows.length) } } });
    const fields = q.sysparm_group_by.split(',');
    const buckets = new Map();
    for (const r of rows) {
      const key = JSON.stringify(fields.map((f) => r[f] ?? ''));
      buckets.set(key, (buckets.get(key) || 0) + 1);
    }
    return send(res, 200, {
      result: [...buckets].map(([key, count]) => ({
        stats: { count: String(count) },
        groupby_fields: JSON.parse(key).map((value, i) => ({ field: fields[i], value, display_value: choiceLabel(table, fields[i], value) })),
      })),
    });
  }

  // Attachment API
  if (parts[1] === 'now' && parts[2] === 'attachment') {
    const sub = parts[3];
    if (sub === 'file' && method === 'POST') {
      if (!q.table_name || !q.table_sys_id || !q.file_name) return fail(res, 400, 'Missing table_name, table_sys_id or file_name');
      const buf = await readBody(req);
      const rec = {
        sys_id: sysId(), table_name: q.table_name, table_sys_id: q.table_sys_id, file_name: q.file_name,
        content_type: req.headers['content-type'] || 'application/octet-stream', size_bytes: String(buf.length),
        hash: crypto.createHash('sha256').update(buf).digest('hex'), sys_created_on: now(), sys_created_by: actor,
      };
      fs.writeFileSync(path.join(filesDir, rec.sys_id), buf);
      rec.download_link = `${baseUrl}/api/now/attachment/${rec.sys_id}/file`;
      db.sys_attachment.push(rec); persist();
      return send(res, 201, { result: rec });
    }
    if (!sub && method === 'GET') {
      const rows = db.sys_attachment.filter((r) => matches(r, parse(q.sysparm_query)));
      return send(res, 200, { result: rows }, { 'X-Total-Count': String(rows.length) });
    }
    const att = db.sys_attachment.find((a) => a.sys_id === sub);
    if (!att) return fail(res, 404, 'Record doesn\'t exist');
    if (parts[4] === 'file' && method === 'GET') {
      res.writeHead(200, { 'Content-Type': att.content_type, 'Content-Disposition': `attachment; filename="${att.file_name}"` });
      return fs.createReadStream(path.join(filesDir, att.sys_id)).pipe(res);
    }
    if (method === 'GET') return send(res, 200, { result: att });
    if (method === 'DELETE') {
      db.sys_attachment = db.sys_attachment.filter((a) => a.sys_id !== att.sys_id);
      fs.rmSync(path.join(filesDir, att.sys_id), { force: true }); persist();
      res.writeHead(204); return res.end();
    }
  }

  // Service Catalog API: /api/sn_sc/servicecatalog/items[/{id}[/order_now]]
  if (parts[1] === 'sn_sc' && parts[2] === 'servicecatalog' && parts[3] === 'items') {
    const id = parts[4];
    const view = (c, withVars) => ({
      sys_id: c.sys_id, name: c.name, short_description: c.short_description, price: c.price, category: c.category,
      ...(withVars ? { variables: JSON.parse(c.variables || '[]') } : {}),
    });
    if (!id && method === 'GET') {
      const text = (q.sysparm_text || '').toLowerCase();
      const items = db.sc_cat_item.filter((c) => c.active === 'true' && (!text || c.name.toLowerCase().includes(text)));
      return send(res, 200, { result: items.map((c) => view(c, false)) });
    }
    const item = db.sc_cat_item.find((c) => c.sys_id === id);
    if (!item) return fail(res, 404, 'Catalog item not found');
    if (!parts[5] && method === 'GET') return send(res, 200, { result: view(item, true) });
    if (parts[5] === 'order_now' && method === 'POST') {
      const b = await jsonBody(req);
      const vars = b.variables || {};
      const missing = JSON.parse(item.variables || '[]').filter((v) => v.mandatory && !vars[v.name]).map((v) => v.name);
      if (missing.length) return fail(res, 400, 'Mandatory variables missing', missing.join(','));
      const requester = db.sys_user.find((u) => u.sys_id === b.sysparm_requested_for) ? b.sysparm_requested_for : '';
      const request = insert('sc_request', { short_description: item.name, requested_for: requester, request_state: 'requested', stage: 'requested' }, actor);
      insert('sc_req_item', {
        request: request.sys_id, cat_item: item.sys_id, short_description: item.name, quantity: String(b.sysparm_quantity || 1),
        requested_for: requester, state: '1', stage: 'request_approved', variables: vars,
      }, actor);
      return send(res, 200, { result: { sys_id: request.sys_id, number: request.number, request_number: request.number, request_id: request.sys_id, table: 'sc_request' } });
    }
  }

  return fail(res, 404, 'Requested URI does not represent any resource');
}

const server = http.createServer((req, res) => {
  const started = Date.now();
  res.on('finish', () => log(`${req.method} ${req.url} ${res.statusCode} ${Date.now() - started}ms`));
  handle(req, res).catch((e) => {
    log('error', e);
    if (!res.headersSent) fail(res, e instanceof SyntaxError ? 400 : 500, e instanceof SyntaxError ? 'Invalid JSON body' : 'Internal error', e.message);
  });
});

server.listen(cfg.port, () => {
  baseUrl = process.env.PUBLIC_URL || `http://localhost:${cfg.port}`;
  log(`ServiceNow mock on ${baseUrl}  (data: ${cfg.dataDir}, webhook: ${cfg.webhookUrl || 'off'})`);
});

const shutdown = () => { fs.writeFileSync(dbFile, JSON.stringify(db, null, 1)); process.exit(0); };
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
