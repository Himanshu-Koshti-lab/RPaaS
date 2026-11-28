import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useApplications } from '../hooks/useApplications';
import { WindowBadge } from '../components/ReleaseBadges';
import { Banner, EmptyState, ErrorState, Loading, PageHeader } from '../components/ui';
import { formatDate } from '../components/format';
import { nextStep } from '../components/releaseStatus';

export function Applications() {
  const { data, isLoading, error, refetch } = useApplications();
  const [q, setQ] = useState('');

  const register = <Link className="button" to="/applications/register">+ Register application</Link>;
  const header = <PageHeader title="Applications" subtitle="Registered applications and their releases." actions={register} />;

  if (isLoading) return <>{header}<Loading /></>;
  if (error) return <>{header}<ErrorState error={error} onRetry={() => refetch()} /></>;

  const term = q.trim().toLowerCase();
  const items = data!.items.filter((a) => !term || [a.name, a.id, a.owner, ...a.tags].some((s) => s.toLowerCase().includes(term)));

  return (
    <div className="stack">
      {header}
      {data!.errors.length > 0 && (
        <Banner tone="warn">
          <div>
            <strong>{data!.errors.length} application file(s) are invalid and were skipped</strong>
            <ul>{data!.errors.map((e) => <li key={e.file}><code>{e.file}</code>: {e.issues.join('; ')}</li>)}</ul>
          </div>
        </Banner>
      )}

      {data!.items.length === 0 ? (
        <EmptyState title="No applications yet" action={register}>
          Register an application to start creating release pages.
        </EmptyState>
      ) : (
        <>
          <div className="toolbar" style={{ margin: 0 }}>
            <input type="search" className="search" placeholder="Search name, ID, team or tag" value={q} onChange={(e) => setQ(e.target.value)} />
            <span className="muted small">{items.length} of {data!.items.length}</span>
          </div>
          <div className="app-grid">
            {items.map((a) => {
              const upcoming = a.releases.find((r) => r.releaseWindow.status !== 'completed');
              const step = upcoming && nextStep({ needsRfc: a.needsRfc, evidence: upcoming.evidence, requestForChange: upcoming.requestForChange, rfcState: upcoming.rfc?.state, rfcStateLabel: upcoming.rfc?.stateLabel, approvals: upcoming.rfc?.approvals, window: upcoming.releaseWindow.status });
              return (
                <Link key={a.id} className="card app-card" to={`/applications/${a.id}`}>
                  <div className="app-card-head">
                    <div>
                      <h3>{a.name}</h3>
                      <div className="muted small">{a.owner} · v{a.version}</div>
                    </div>
                    {a.status !== 'active' && <span className="badge badge-muted cap">{a.status}</span>}
                  </div>
                  {a.description && <p className="muted small">{a.description}</p>}
                  <div className="meta">
                    {a.environments.map((e) => <span key={e} className="tag">{e}</span>)}
                  </div>
                  <div className="next">
                    {upcoming ? (
                      <>
                        <span>
                          <strong>v{upcoming.version}</strong> <span className="muted">· {formatDate(upcoming.plannedDate)}</span>
                        </span>
                        <span className={`badge badge-${step!.tone}`}>{step!.label}</span>
                      </>
                    ) : a.releases.length ? (
                      <>
                        <span className="muted">Last: v{a.releases[0].version}</span>
                        <WindowBadge status={a.releases[0].releaseWindow.status} />
                      </>
                    ) : (
                      <span className="muted">No releases yet</span>
                    )}
                  </div>
                </Link>
              );
            })}
          </div>
          {items.length === 0 && <p className="muted">No applications match “{q}”.</p>}
        </>
      )}
    </div>
  );
}
