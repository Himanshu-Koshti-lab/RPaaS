import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useChoices, useIncidents } from '../hooks/useIncidents';
import { PriorityBadge, StateBadge } from '../components/StateBadge';

const PAGE = 20;

export function IncidentList() {
  const [params, setParams] = useSearchParams();
  const state = params.get('state') ?? '';
  const q = params.get('q') ?? '';
  const page = Number(params.get('page') ?? 0);
  const [search, setSearch] = useState(q);
  const states = useChoices('incident', 'state');
  const { data, isLoading, error, isFetching } = useIncidents({ state, q, page });

  const set = (k: string, v: string) => {
    const next = new URLSearchParams(params);
    v ? next.set(k, v) : next.delete(k);
    if (k !== 'page') next.delete('page');
    setParams(next);
  };

  return (
    <>
      <div className="toolbar">
        <h2>Incidents {isFetching && <span className="muted small">↻</span>}</h2>
        <form onSubmit={(e) => (e.preventDefault(), set('q', search.trim()))}>
          <input placeholder="Search number or description" value={search} onChange={(e) => setSearch(e.target.value)} />
        </form>
        <select value={state} onChange={(e) => set('state', e.target.value)}>
          <option value="">All states</option>
          {states.data?.map((c) => (
            <option key={c.value} value={c.value}>{c.label}</option>
          ))}
        </select>
        <Link className="button" to="/incidents/new">New incident</Link>
      </div>
      {error && <p className="error">{error.message}</p>}
      {isLoading ? (
        <p className="muted">Loading…</p>
      ) : (
        <table>
          <thead>
            <tr><th>Number</th><th>Short description</th><th>State</th><th>Priority</th><th>Caller</th><th>Assigned to</th><th>Updated</th></tr>
          </thead>
          <tbody>
            {data?.items.map((i) => (
              <tr key={i.sys_id.value}>
                <td><Link to={`/incidents/${i.sys_id.value}`}>{i.number.display_value}</Link></td>
                <td>{i.short_description.display_value}</td>
                <td><StateBadge field={i.state} /></td>
                <td><PriorityBadge field={i.priority} /></td>
                <td>{i.caller_id?.display_value}</td>
                <td>{i.assigned_to?.display_value || <span className="muted">—</span>}</td>
                <td className="muted small">{i.sys_updated_on.display_value}</td>
              </tr>
            ))}
            {data?.items.length === 0 && (
              <tr><td colSpan={7} className="muted">No incidents match.</td></tr>
            )}
          </tbody>
        </table>
      )}
      {data && data.total > PAGE && (
        <div className="pager">
          <button disabled={page === 0} onClick={() => set('page', String(page - 1))}>Prev</button>
          <span className="muted">Page {page + 1} of {Math.ceil(data.total / PAGE)}</span>
          <button disabled={(page + 1) * PAGE >= data.total} onClick={() => set('page', String(page + 1))}>Next</button>
        </div>
      )}
    </>
  );
}
