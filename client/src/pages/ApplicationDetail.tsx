import { Link, useNavigate, useParams } from 'react-router-dom';
import { useApplication } from '../hooks/useApplications';
import { EmptyState, ErrorState, Loading, PageHeader } from '../components/ui';
import { WindowBadge } from '../components/ReleaseBadges';
import { formatDate, formatInZone } from '../components/format';
import { deployStatus, nextStep } from '../components/releaseStatus';

export function ApplicationDetail() {
  const { appId = '' } = useParams();
  const nav = useNavigate();
  const { data: app, isLoading, error, refetch } = useApplication(appId);

  if (isLoading) return <Loading />;
  if (error || !app) return <ErrorState title="Application not found" error={error ?? 'Not found'} onRetry={() => refetch()} />;

  const newRelease = <Link className="button" to={`/applications/${app.id}/releases/new`}>+ New release</Link>;

  return (
    <div className="stack">
      <PageHeader
        title={app.name}
        subtitle={app.description}
        crumbs={[{ label: 'Applications', to: '/applications' }, { label: app.name }]}
        actions={<><Link className="button secondary" to={`/applications/${app.id}/edit`}>Edit</Link>{newRelease}</>}
      />

      <section>
        <div className="section-head" style={{ marginBottom: '.75rem' }}>
          <h2>Releases</h2>
        </div>
        {app.releases.length === 0 ? (
          <EmptyState title="No releases yet" action={newRelease}>
            Create the first release to get a release page, upload evidence and raise the RFC.
          </EmptyState>
        ) : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Release</th><th>Planned</th><th>Window</th><th>RFC</th><th>Deployment</th><th>Next step</th></tr></thead>
              <tbody>
                {app.releases.map((r) => {
                  const step = nextStep({ needsRfc: app.needsRfc, evidence: r.evidence, requestForChange: r.requestForChange, rfcState: r.rfc?.state, rfcStateLabel: r.rfc?.stateLabel, approvals: r.rfc?.approvals, window: r.releaseWindow.status });
                  const to = `/${app.id}/release/v${r.version}`;
                  const dep = deployStatus({ needsRfc: app.needsRfc, requestForChange: r.requestForChange, rfc: r.rfc, window: r.releaseWindow.status });
                  return (
                    <tr key={r.version} className="clickable" onClick={() => nav(to)}>
                      <td><Link to={to} onClick={(e) => e.stopPropagation()}><strong>v{r.version}</strong></Link>
                        <div className="muted small">rollback v{r.rollbackVersion}</div></td>
                      <td>{formatDate(r.plannedDate)}
                        <div className="muted small">{formatInZone(r.releaseWindow.startUtc, r.releaseWindow.timezone)}</div></td>
                      <td><WindowBadge status={r.releaseWindow.status} /></td>
                      <td>
                        {r.requestForChange
                          ? r.rfc ? <Link to={`/rfcs/${r.rfc.sys_id}`} onClick={(e) => e.stopPropagation()}>{r.requestForChange}</Link> : r.requestForChange
                          : <span className="muted">{app.needsRfc ? '—' : 'Not required'}</span>}
                        {r.rfc && <div className="muted small">{r.rfc.stateLabel}</div>}
                      </td>
                      <td title={dep.hint}><span className={`badge badge-${dep.tone}`}>{dep.tone === 'ok' ? '✓ ' : ''}{dep.label}</span></td>
                      <td><span className={`badge badge-${step.tone}`}>{step.label}</span></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <div className="two-col">
        <section className="card">
          <h3>Details</h3>
          <dl className="grid">
            <dt>ID</dt><dd><code>{app.id}</code></dd>
            <dt>Current version</dt><dd>v{app.version}</dd>
            <dt>Status</dt><dd className="cap">{app.status}</dd>
            <dt>Owner</dt><dd>{app.owner.team} · <a href={`mailto:${app.owner.email}`}>{app.owner.email}</a></dd>
            <dt>Repository</dt><dd><a href={app.repository.url} target="_blank" rel="noreferrer">{app.repository.url}</a> ({app.repository.defaultBranch})</dd>
            {app.tags.length > 0 && (<><dt>Tags</dt><dd>{app.tags.map((t) => <span key={t} className="tag">{t}</span>)}</dd></>)}
          </dl>
        </section>
        <section className="card">
          <h3>ServiceNow</h3>
          <dl className="grid">
            <dt>Configuration item</dt><dd>{app.servicenow.configurationItem}</dd>
            <dt>Assignment group</dt><dd>{app.servicenow.assignmentGroup}</dd>
            <dt>Change type</dt><dd className="cap">{app.servicenow.changeType}</dd>
            <dt>Category</dt><dd className="cap">{app.servicenow.incidentCategory}</dd>
            <dt>Environments</dt>
            <dd>{app.environments.map((e) => (
              <span key={e.name} className={`tag`} title={e.url}>{e.name}{e.requiresChangeRequest ? ' · RFC' : ''}</span>
            ))}</dd>
          </dl>
        </section>
      </div>
    </div>
  );
}
