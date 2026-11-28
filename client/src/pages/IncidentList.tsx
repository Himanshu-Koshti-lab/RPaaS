import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useChoices, useIncidents } from '../hooks/useIncidents';
import { PriorityBadge, StateBadge } from '../components/StateBadge';
import { ErrorState, Loading, PageHeader } from '../components/ui';
import { formatSnDate } from '../components/format';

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
      <PageHeader title="Incidents" subtitle="ServiceNow incidents, live." actions={<Link className="button" to="/incidents/new">+ New incident</Link>} />
      <div className="toolbar">
        <form onSubmit={(e) => (e.preventDefault(), set('q', search.trim()))} style={{ flex: 1, maxWidth: 320 }}>
          <input type="search" placeholder="Search number or description" value={search} onChange={(e) => setSearch(e.target.value)} />
        </form>
        <select value={state} onChange={(e) => set('state', e.target.value)}>
          <option value="">All states</option>
          {states.data?.map((c) => (
            <option key={c.value} value={c.value}>{c.label}</option>
          ))}
        </select>
        {isFetching && !isLoading && <span className="spinner" style={{ width: 16, height: 16 }} />}
      </div>
      {error ? (
        <ErrorState error={error} />
      ) : isLoading ? (
        <Loading />
      ) : (
        <div className="table-wrap"><table>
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
                <td className="muted small nowrap">{formatSnDate(i.sys_updated_on.value)}</td>
              </tr>
            ))}
            {data?.items.length === 0 && (
              <tr><td colSpan={7}><div className="state" style={{ padding: '1.5rem' }}>No incidents match.</div></td></tr>
            )}
          </tbody>
        </table></div>
      )}
      {data && data.total > PAGE && (
        <div className="pager">
          <button className="secondary" disabled={page === 0} onClick={() => set('page', String(page - 1))}>Prev</button>
          <span className="muted">Page {page + 1} of {Math.ceil(data.total / PAGE)}</span>
          <button className="secondary" disabled={(page + 1) * PAGE >= data.total} onClick={() => set('page', String(page + 1))}>Next</button>
        </div>
      )}
    </>
  );
}
