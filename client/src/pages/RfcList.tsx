import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useRfcs } from '../hooks/useChanges';
import { RfcBadge } from '../components/ReleaseBadges';
import { EmptyState, ErrorState, Loading, PageHeader } from '../components/ui';
import { formatSnDate } from '../components/format';
import { APPROVAL_TONE, RFC_STATES, releaseLink } from '../components/rfc';

const PAGE = 20;

export function RfcList() {
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const state = params.get('state') ?? 'open';
  const source = (params.get('source') as 'rpaas' | 'all') ?? 'rpaas';
  const q = params.get('q') ?? '';
  const page = Number(params.get('page') ?? 0);
  const [search, setSearch] = useState(q);
  const { data, isLoading, error, isFetching, refetch } = useRfcs({ state, source, q, page });

  const set = (k: string, v: string) => {
    const next = new URLSearchParams(params);
    v ? next.set(k, v) : next.delete(k);
    if (k !== 'page') next.delete('page');
    setParams(next);
  };

  return (
    <div className="stack">
      <PageHeader title="RFCs" subtitle="ServiceNow change requests: review, approve and move them through to closure." docTitle="RFCs" />

      <div className="toolbar" style={{ margin: 0 }}>
        <div className="segmented" role="tablist" aria-label="Source">
          <button role="tab" aria-selected={source === 'rpaas'} className={source === 'rpaas' ? 'on' : ''} onClick={() => set('source', '')}>Raised by RPaaS</button>
          <button role="tab" aria-selected={source === 'all'} className={source === 'all' ? 'on' : ''} onClick={() => set('source', 'all')}>All change requests</button>
        </div>
        <select aria-label="State" value={state} onChange={(e) => set('state', e.target.value === 'open' ? '' : e.target.value)}>
          <option value="open">Open</option>
          <option value="all">All states</option>
          {RFC_STATES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
        </select>
        <span className="spacer" />
        {isFetching && !isLoading && <span className="spinner" style={{ width: 16, height: 16 }} />}
        <form onSubmit={(e) => (e.preventDefault(), set('q', search.trim()))}>
          <input type="search" className="search" placeholder="Search number or summary" value={search} onChange={(e) => setSearch(e.target.value)} />
        </form>
      </div>

      {error ? (
        <ErrorState error={error} onRetry={() => refetch()} />
      ) : isLoading ? (
        <Loading />
      ) : data!.items.length === 0 ? (
        <EmptyState
          title={q || state !== 'open' ? 'No RFCs match' : source === 'rpaas' ? 'No open RFCs' : 'No open change requests'}
          action={source === 'rpaas' && !q ? <Link className="button secondary" to="/">Go to releases</Link> : undefined}
        >
          {source === 'rpaas' && !q && state === 'open' ? 'RFCs appear here once they are raised from a release page.' : 'Try a different filter or search.'}
        </EmptyState>
      ) : (
        <>
          <div className="table-wrap">
            <table>
              <thead>
                <tr><th>Number</th><th>Summary</th><th>Release</th><th>State</th><th>Approval</th><th>Planned start</th><th>Assigned to</th><th>Updated</th></tr>
              </thead>
              <tbody>
                {data!.items.map((c) => {
                  const rel = releaseLink(c.correlation_id?.value);
                  const to = `/rfcs/${c.sys_id.value}`;
                  return (
                    <tr key={c.sys_id.value} className="clickable" onClick={() => nav(to)}>
                      <td><Link to={to} onClick={(e) => e.stopPropagation()}><strong>{c.number.display_value}</strong></Link>
                        <div className="muted small cap">{c.type.display_value}</div></td>
                      <td>{c.short_description.display_value}</td>
                      <td>{rel ? <Link to={rel.to} onClick={(e) => e.stopPropagation()}>{rel.appId} v{rel.version}</Link> : <span className="muted">—</span>}</td>
                      <td><RfcBadge state={c.state.value} label={c.state.display_value} /></td>
                      <td><span className={`badge badge-${APPROVAL_TONE[c.approval.value] ?? 'muted'} cap`}>{c.approval.display_value || '—'}</span></td>
                      <td className="small nowrap">{formatSnDate(c.start_date.value) || '—'}</td>
                      <td>{c.assigned_to.display_value || <span className="muted">Unassigned</span>}</td>
                      <td className="muted small nowrap">{formatSnDate(c.sys_updated_on.value)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {data!.total > PAGE && (
            <div className="pager">
              <button className="secondary" disabled={page === 0} onClick={() => set('page', String(page - 1))}>Previous</button>
              <span className="muted">Page {page + 1} of {Math.ceil(data!.total / PAGE)}</span>
              <button className="secondary" disabled={(page + 1) * PAGE >= data!.total} onClick={() => set('page', String(page + 1))}>Next</button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
