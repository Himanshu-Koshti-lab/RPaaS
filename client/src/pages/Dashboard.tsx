import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useReleaseRows } from '../hooks/useApplications';
import { RfcBadge, WindowBadge } from '../components/ReleaseBadges';
import { ApprovalBadge } from '../components/Approvals';
import { Banner, EmptyState, ErrorState, Loading, PageHeader } from '../components/ui';
import { formatInZone, formatRelative } from '../components/format';
import { nextStep } from '../components/releaseStatus';
import type { ReleaseRow } from '../api/types';

type Filter = 'active' | 'attention' | 'upcoming' | 'in_progress' | 'completed' | 'all';

const stepOf = (r: ReleaseRow) =>
  nextStep({ needsRfc: r.needsRfc, evidence: r.evidence, requestForChange: r.requestForChange, rfcState: r.rfc?.state, rfcStateLabel: r.rfc?.stateLabel, approvals: r.rfc?.approvals, window: r.releaseWindow.status });

export function Dashboard() {
  const { data, isLoading, error, refetch } = useReleaseRows();
  const nav = useNavigate();
  const [filter, setFilter] = useState<Filter>('active');
  const [q, setQ] = useState('');

  const header = (
    <PageHeader title="Releases" subtitle="Every release, its window and what it needs next." docTitle="Dashboard"
      actions={<Link className="button secondary" to="/applications">Applications</Link>} />
  );
  if (isLoading) return <>{header}<Loading /></>;
  if (error) return <>{header}<ErrorState error={error} onRetry={() => refetch()} /></>;

  const rows = data!.items;
  const needsAttention = (r: ReleaseRow) => r.releaseWindow.status !== 'completed' && stepOf(r).tone === 'warn';
  const counts: Record<Filter, number> = {
    active: rows.filter((r) => r.releaseWindow.status !== 'completed').length,
    attention: rows.filter(needsAttention).length,
    upcoming: rows.filter((r) => r.releaseWindow.status === 'upcoming').length,
    in_progress: rows.filter((r) => r.releaseWindow.status === 'in_progress').length,
    completed: rows.filter((r) => r.releaseWindow.status === 'completed').length,
    all: rows.length,
  };
  const match = (r: ReleaseRow) =>
    filter === 'all' ? true : filter === 'active' ? r.releaseWindow.status !== 'completed' : filter === 'attention' ? needsAttention(r) : r.releaseWindow.status === filter;
  const term = q.trim().toLowerCase();
  const shown = rows.filter(match).filter((r) => !term || `${r.appName} ${r.appId} ${r.version} ${r.requestForChange} ${r.owner}`.toLowerCase().includes(term));
  if (filter === 'completed' || filter === 'all') shown.reverse(); // most recent first

  const tabs: [Filter, string][] = [['active', 'Active'], ['attention', 'Needs action'], ['upcoming', 'Upcoming'], ['in_progress', 'In progress'], ['completed', 'Completed'], ['all', 'All']];

  return (
    <div className="stack">
      {header}
      <div className="tiles" style={{ margin: 0 }}>
        <button className="tile secondary" onClick={() => setFilter('upcoming')}><span className="tile-n">{counts.upcoming}</span><span className="tile-l">Upcoming</span></button>
        <button className="tile secondary" onClick={() => setFilter('in_progress')}><span className="tile-n">{counts.in_progress}</span><span className="tile-l">In progress</span></button>
        <button className={`tile secondary ${counts.attention ? 'attention' : ''}`} onClick={() => setFilter('attention')}>
          <span className="tile-n">{counts.attention}</span><span className="tile-l">Need evidence or RFC</span>
        </button>
        <button className="tile secondary" onClick={() => setFilter('completed')}><span className="tile-n">{counts.completed}</span><span className="tile-l">Completed</span></button>
      </div>

      {data!.servicenowError && <Banner tone="warn">{data!.servicenowError}. RFC states may be out of date.</Banner>}

      {rows.length === 0 ? (
        <EmptyState title="No releases yet" action={<Link className="button" to="/applications">Go to applications</Link>}>
          Register an application, then create a release from its page.
        </EmptyState>
      ) : (
        <div>
          <div className="toolbar">
            <div className="segmented" role="tablist">
              {tabs.map(([k, label]) => (
                <button key={k} role="tab" aria-selected={filter === k} className={filter === k ? 'on' : ''} onClick={() => setFilter(k)}>
                  {label}<span className="count">{counts[k]}</span>
                </button>
              ))}
            </div>
            <span className="spacer" />
            <input type="search" className="search" placeholder="Search app, version or RFC" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr><th>Application</th><th>Release</th><th>Release window</th><th>Evidence</th><th>RFC</th><th>Raised by</th><th>Approval</th><th>Next step</th></tr>
              </thead>
              <tbody>
                {shown.map((r) => {
                  const to = `/${r.appId}/release/v${r.version}`;
                  const step = stepOf(r);
                  const w = r.releaseWindow;
                  return (
                    <tr key={`${r.appId}@${r.version}`} className="clickable" onClick={() => nav(to)}>
                      <td><strong>{r.appName}</strong><div className="muted small">{r.owner}</div></td>
                      <td>
                        <Link to={to} onClick={(e) => e.stopPropagation()}><strong>v{r.version}</strong></Link>
                        <div className="muted small">from v{r.currentVersion}</div>
                      </td>
                      <td>
                        <div className="nowrap">{formatInZone(w.startUtc, w.timezone)}</div>
                        <div className="small" style={{ display: 'flex', gap: '.4rem', alignItems: 'center', marginTop: '.15rem' }}>
                          <WindowBadge status={w.status} />
                          <span className="muted">{w.status === 'upcoming' ? `starts ${formatRelative(w.startUtc)}` : w.status === 'in_progress' ? `ends ${formatRelative(w.endUtc)}` : `ended ${formatRelative(w.endUtc)}`}</span>
                        </div>
                      </td>
                      <td className="small nowrap">
                        <span className={r.evidence.dev ? 'ok-text' : 'muted'}>{r.evidence.dev ? '✓' : '○'} DEV</span>{'  '}
                        <span className={r.evidence.qa ? 'ok-text' : 'muted'}>{r.evidence.qa ? '✓' : '○'} QA</span>
                      </td>
                      <td>
                        {!r.needsRfc ? <span className="muted small">Not required</span>
                          : r.requestForChange ? <><div>{r.rfc ? <Link to={`/rfcs/${r.rfc.sys_id}`} onClick={(e) => e.stopPropagation()}>{r.requestForChange}</Link> : r.requestForChange}</div><RfcBadge state={r.rfc?.state} label={r.rfc?.stateLabel} /></>
                          : <span className="muted">—</span>}
                      </td>
                      <td className="small">{r.rfc?.raisedBy || <span className="muted">—</span>}</td>
                      <td>{r.needsRfc ? <ApprovalBadge summary={r.rfc?.approvals} /> : <span className="muted small">—</span>}</td>
                      <td><span className={`badge badge-${step.tone}`}>{step.label}</span></td>
                    </tr>
                  );
                })}
                {shown.length === 0 && (
                  <tr><td colSpan={8}><div className="state" style={{ padding: '1.5rem' }}>No releases in this view.</div></td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
