'use strict';
// Minimal ServiceNow encoded-query engine.
// Supports: ^ (AND), ^OR, ^NQ, ORDERBY/ORDERBYDESC and the common operators.

const OPS = ['ISNOTEMPTY', 'ISEMPTY', 'NOTLIKE', 'LIKE', 'STARTSWITH', 'ENDSWITH', 'NOT IN', 'IN', '!=', '>=', '<=', '=', '>', '<'];
const TERM_RE = new RegExp(`^([a-z0-9_.]+?)(${OPS.map((o) => o.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})(.*)$`, 's');

function parse(encoded) {
  const orderBy = [];
  const groups = []; // groups are OR'ed together (^NQ); each group is a list of AND clauses; each clause is a list of OR terms
  if (!encoded) return { groups, orderBy };

  for (const groupStr of String(encoded).split('^NQ')) {
    const clauses = [];
    for (const raw of groupStr.split('^')) {
      const tok = raw.trim();
      if (!tok || tok === 'EQ') continue;
      if (tok.startsWith('ORDERBYDESC')) { orderBy.push({ field: tok.slice(11), desc: true }); continue; }
      if (tok.startsWith('ORDERBY')) { orderBy.push({ field: tok.slice(7), desc: false }); continue; }
      const isOr = tok.startsWith('OR') && clauses.length > 0;
      const term = parseTerm(isOr ? tok.slice(2) : tok);
      if (!term) continue;
      if (isOr) clauses[clauses.length - 1].push(term);
      else clauses.push([term]);
    }
    groups.push(clauses);
  }
  return { groups, orderBy };
}

function parseTerm(s) {
  const m = TERM_RE.exec(s);
  if (!m) return null;
  return { field: m[1], op: m[2], value: m[3] };
}

function evalTerm(rec, { field, op, value }) {
  const raw = rec[field];
  const v = raw == null ? '' : String(raw);
  const lv = v.toLowerCase();
  const lval = value.toLowerCase();
  switch (op) {
    case '=': return v === value;
    case '!=': return v !== value;
    case 'LIKE': return lv.includes(lval);
    case 'NOTLIKE': return !lv.includes(lval);
    case 'STARTSWITH': return lv.startsWith(lval);
    case 'ENDSWITH': return lv.endsWith(lval);
    case 'IN': return value.split(',').includes(v);
    case 'NOT IN': return !value.split(',').includes(v);
    case 'ISEMPTY': return v === '';
    case 'ISNOTEMPTY': return v !== '';
    case '>': return cmp(v, value) > 0;
    case '<': return cmp(v, value) < 0;
    case '>=': return cmp(v, value) >= 0;
    case '<=': return cmp(v, value) <= 0;
    default: return false;
  }
}

function cmp(a, b) {
  const na = Number(a), nb = Number(b);
  if (a !== '' && b !== '' && !Number.isNaN(na) && !Number.isNaN(nb)) return na - nb;
  return a < b ? -1 : a > b ? 1 : 0;
}

function matches(rec, parsed) {
  if (!parsed.groups.length) return true;
  return parsed.groups.some((clauses) => clauses.every((terms) => terms.some((t) => evalTerm(rec, t))));
}

function sort(records, orderBy) {
  if (!orderBy.length) return records;
  return [...records].sort((a, b) => {
    for (const { field, desc } of orderBy) {
      const c = cmp(String(a[field] ?? ''), String(b[field] ?? ''));
      if (c !== 0) return desc ? -c : c;
    }
    return 0;
  });
}

module.exports = { parse, matches, sort };
