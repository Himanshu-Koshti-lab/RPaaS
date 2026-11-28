import { ReactNode, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useReleaseRows } from '../hooks/useApplications';
import { useMe } from '../hooks/useAuth';
import { ApprovalBadge } from '../components/Approvals';
import { Pipeline, releaseStages } from '../components/Pipeline';
import { Banner, EmptyState, ErrorState, Loading, PageHeader } from '../components/ui';
import { formatRelative } from '../components/format';
import { nextStep } from '../components/releaseStatus';
import type { ReleaseRow } from '../api/types';

type View = 'active' | 'completed' | 'all';
type Focus = null | 'in_progress' | 'week' | 'approval' | 'action';

const DAY = 86_400_000;
const stepOf = (r: ReleaseRow) =>
  nextStep({
    needsRfc: r.needsRfc, evidence: r.evidence, requestForChange: r.requestForChange,
    rfcState: r.rfc?.state, rfcStateLabel: r.rfc?.stateLabel, approvals: r.rfc?.approvals, window: r.releaseWindow.status,
  });

/** "Thu, 3 Dec" and "10:00–14:00 GMT+5:30" in the release's own timezone */
function windowText(r: ReleaseRow) {
  const w = r.releaseWindow;
  const tz = w.timezone;
  const day = new Intl.DateTimeFormat(undefined, { timeZone: tz, weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(w.startUtc));
  const time = (iso: string, zone = false) =>
    new Intl.DateTimeFormat(undefined, { timeZone: tz, hour: '2-digit', minute: '2-digit', ...(zone ? { timeZoneName: 'short' } : {}) }).format(new Date(iso));
  return { day, range: `${time(w.startUtc)}–${time(w.endUtc, true)}` };
}

export function Dashboard() {
  const { data, isLoading, error, refetch } = useReleaseRows();
  const me = useMe();
  const nav = useNavigate();
  const [view, setView] = useState<View>('active');
  const [focus, setFocus] = useState<Focus>(null);
  const [q, setQ] = useState('');

  const rows = data?.items ?? [];
  const now = Date.now();
  // With an RFC, the RFC decides (open = active, even if its window has passed); otherwise the window does
  const isActive = (r: ReleaseRow) => (r.rfc ? !['3', '4'].includes(r.rfc.state) : r.releaseWindow.status !== 'completed');
  const groups = useMemo(() => ({
    in_progress: (r: ReleaseRow) => isActive(r) && (r.releaseWindow.status === 'in_progress' || r.rfc?.state === '-1'),
    week: (r: ReleaseRow) => isActive(r) && r.releaseWindow.status === 'upcoming' && Date.parse(r.releaseWindow.startUtc) - now <= 7 * DAY,
    approval: (r: ReleaseRow) => r.rfc?.state === '-3',
    action: (r: ReleaseRow) => isActive(r) && stepOf(r).tone === 'warn',
  }), [now]); // eslint-disable-line react-hooks/exhaustive-deps

  const header = (
    <PageHeader
      title="Releases"
      docTitle="Dashboard"
      subtitle={new Intl.DateTimeFormat(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date())}
      actions={<Link className="button secondary" to="/applications">Applications</Link>}
    />
  );
  if (isLoading) return <>{header}<Loading /></>;
  if (error) return <>{header}<ErrorState error={error} onRetry={() => refetch()} /></>;

const awaitsMe = (r: ReleaseRow) => r.rfc?.state === '-3' && r.rfc.approvers.some((a) => a.sys_id === me.data?.snUserSysId && a.state === 'requested');
  const mine = rows.filter(awaitsMe);
  const count = (k: Exclude<Focus, null>) => rows.filter(groups[k]).length;
  const nextUp = rows.filter((r) => isActive(r) && r.releaseWindow.status === 'upcoming').sort((a, b) => a.releaseWindow.startUtc.localeCompare(b.releaseWindow.startUtc))[0];

  const term = q.trim().toLowerCase();
  let shown = rows
    .filter((r) => (focus ? groups[focus](r) : view === 'active' ? isActive(r) : view === 'completed' ? !isActive(r) : true))
    .filter((r) => !term || `${r.appName} ${r.appId} ${r.version} ${r.requestForChange} ${r.owner} ${r.rfc?.raisedBy ?? ''}`.toLowerCase().includes(term));
  if (!focus && view !== 'active') shown = [...shown].reverse(); // most recent first

  // Active view is grouped by time; other views are one list
  const sections: { title: string; rows: ReleaseRow[] }[] =
    !focus && view === 'active'
      ? [
          { title: 'Window passed', rows: shown.filter((r) => r.releaseWindow.status === 'completed') },
          { title: 'In progress', rows: shown.filter((r) => r.releaseWindow.status !== 'completed' && groups.in_progress(r)) },
          { title: 'Next 7 days', rows: shown.filter((r) => !groups.in_progress(r) && groups.week(r)) },
          { title: 'Later', rows: shown.filter((r) => r.releaseWindow.status !== 'completed' && !groups.in_progress(r) && !groups.week(r)) },
        ].filter((s) => s.rows.length)
      : [{ title: '', rows: shown }];

  const tile = (k: Exclude<Focus, null>, label: string, sub: ReactNode, tone = '') => (
    <button className={`tile kpi ${tone} ${focus === k ? 'on' : ''}`} onClick={() => setFocus(focus === k ? null : k)} aria-pressed={focus === k}>
      <span className="tile-l">{label}</span>
      <span className="tile-n">{count(k)}</span>
      <span className="tile-s">{sub}</span>
    </button>
  );
  const focusLabel: Record<Exclude<Focus, null>, string> = { in_progress: 'In progress', week: 'Next 7 days', approval: 'Awaiting approval', action: 'Needs evidence or RFC' };

  return (
    <div className="stack">
      {header}

      {mine.length > 0 && (
        <section className="card attention">
          <div className="section-head">
            <h3>Waiting for your approval <span className="count-pill">{mine.length}</span></h3>
          </div>
          <ul className="attention-list">
            {mine.map((r) => {
              const w = windowText(r);
              return (
                <li key={`${r.appId}@${r.version}`}>
                  <div className="who">
                    <strong>{r.appName} <span className="version">v{r.version}</span></strong>
                    <span className="muted small">{r.requestForChange} · raised by {r.rfc?.raisedBy || '—'} · deploys {w.day}, {w.range}</span>
                  </div>
                  <ApprovalBadge summary={r.rfc?.approvals} />
                  <Link className="button small" to={`/${r.appId}/release/v${r.version}`}>Review →</Link>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {data!.servicenowError && <Banner tone="warn">{data!.servicenowError}. RFC and approval details may be out of date.</Banner>}

      {rows.length === 0 ? (
        <EmptyState title="No releases yet" action={<Link className="button" to="/applications">Go to applications</Link>}>
          Register an application, then create a release from its page.
        </EmptyState>
      ) : (
        <>
          <div className="tiles kpis">
            {tile('in_progress', 'In progress', count('in_progress') ? 'Deploying or window open' : 'Nothing deploying now')}
            {tile('week', 'Next 7 days', nextUp ? <>Next: {nextUp.appName} {formatRelative(nextUp.releaseWindow.startUtc)}</> : 'No upcoming releases')}
            {tile('approval', 'Awaiting approval', mine.length ? `${mine.length} waiting for you` : 'RFCs in Authorize', count('approval') ? 'info' : '')}
            {tile('action', 'Needs evidence or RFC', count('action') ? 'Upload evidence or raise the RFC' : 'All set', count('action') ? 'attention' : '')}
          </div>

          <div className="toolbar" style={{ margin: 0 }}>
            {focus ? (
              <span className="chip">
                {focusLabel[focus]}
                <button aria-label="Clear filter" onClick={() => setFocus(null)}>✕</button>
              </span>
            ) : (
              <div className="segmented" role="tablist">
                {(['active', 'completed', 'all'] as View[]).map((v) => (
                  <button key={v} role="tab" aria-selected={view === v} className={view === v ? 'on' : ''} onClick={() => setView(v)}>
                    {v === 'active' ? 'Active' : v === 'completed' ? 'Completed' : 'All'}
                    <span className="count">{v === 'active' ? rows.filter(isActive).length : v === 'completed' ? rows.filter((r) => !isActive(r)).length : rows.length}</span>
                  </button>
                ))}
              </div>
            )}
            <span className="spacer" />
            <input type="search" className="search" placeholder="Search app, version, RFC or person" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>

          {shown.length === 0 ? (
            <div className="card state" style={{ padding: '2rem' }}>
              <h3>No releases here</h3>
              <p>{term ? `Nothing matches “${q}”.` : focus ? 'Nothing in this view right now.' : view === 'active' ? 'Every release is completed.' : 'Nothing completed yet.'}</p>
            </div>
          ) : (
            sections.map((s) => (
              <section key={s.title || 'all'} className="release-group">
                {s.title && <h2 className="group-title">{s.title} <span className="muted">{s.rows.length}</span></h2>}
                <div className="table-wrap">
                  <table className="releases">
                    <thead>
                      <tr><th>Release</th><th>Window</th><th>Progress</th><th>Approval</th><th>Next step</th></tr>
                    </thead>
                    <tbody>
                      {s.rows.map((r) => {
                        const to = `/${r.appId}/release/v${r.version}`;
                        const step = awaitsMe(r) ? { label: 'Needs your approval', tone: 'warn' } : stepOf(r);
                        const w = windowText(r);
                        const ws = r.releaseWindow;
                        return (
                          <tr key={`${r.appId}@${r.version}`} className="clickable" onClick={() => nav(to)}>
                            <td data-label="Release">
                              <div className="rel-name">
                                <strong>{r.appName}</strong>
                                <Link className="version" to={to} onClick={(e) => e.stopPropagation()}>v{r.version}</Link>
                              </div>
                              <div className="muted small">{r.owner} · from v{r.currentVersion}</div>
                            </td>
                            <td className="nowrap" data-label="Window">
                              <div>{w.day}</div>
                              <div className="muted small">{w.range}</div>
                              <div className={`small ${ws.status === 'in_progress' ? 'warn-text' : 'muted'}`}>
                                {ws.status === 'upcoming' ? `starts ${formatRelative(ws.startUtc)}` : ws.status === 'in_progress' ? `open · ends ${formatRelative(ws.endUtc)}` : `ended ${formatRelative(ws.endUtc)}`}
                              </div>
                            </td>
                            <td data-label="Progress"><Pipeline stages={releaseStages(r)} /></td>
                            <td data-label="Approval">
                              {r.needsRfc && r.requestForChange ? (
                                <>
                                  <ApprovalBadge summary={r.rfc?.approvals} />
                                  <div className="muted small" style={{ marginTop: '.2rem' }}>
                                    {r.rfc ? <Link to={`/rfcs/${r.rfc.sys_id}`} onClick={(e) => e.stopPropagation()}>{r.requestForChange}</Link> : r.requestForChange}
                                    {r.rfc?.raisedBy && <> · by {r.rfc.raisedBy}</>}
                                  </div>
                                </>
                              ) : (
                                <span className="muted small">{r.needsRfc ? 'No RFC yet' : 'Not required'}</span>
                              )}
                            </td>
                            <td data-label="Next step"><span className={`badge badge-${step.tone}`}>{step.label}</span></td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </section>
            ))
          )}
        </>
      )}
    </div>
  );
}
